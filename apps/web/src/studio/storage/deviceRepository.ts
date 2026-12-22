// Puzzles kept on this device, in IndexedDB. Three stores hold one puzzle: its summary (what the
// list reads, and the save counter), its document, and its undo steps. A save writes all three in
// one transaction, so a puzzle is never half saved, and only from the revision it names (INV-S6).
import { StorageFailed } from "../contracts";
import type {
  PuzzleRepository,
  PuzzleSummary,
  SaveResult,
  StoredPuzzle,
  StudioDocument,
} from "../contracts";
import { createListeners } from "../store/listeners";
import type { TabChannel } from "./changes";
import { summarize } from "./summary";

const DATABASE = "crossy-studio";
const VERSION = 1;
const SUMMARIES = "summaries";
const DOCUMENTS = "documents";
const HISTORIES = "histories";
const ALL = [SUMMARIES, DOCUMENTS, HISTORIES];
export const KEEP_DELETED_MS = 30 * 24 * 60 * 60 * 1000;

type SummaryRow = PuzzleSummary & { readonly revision: number };

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Why the storage said no. */
export function failureOf(error: unknown): StorageFailed {
  if (error instanceof StorageFailed) return error;
  const name = (error as { name?: unknown } | null)?.name;
  return new StorageFailed(
    name === "QuotaExceededError" ? "full" : "unavailable",
  );
}

export interface DeviceRepositoryDeps {
  /** Null in a browser that has none. */
  indexedDB: IDBFactory | null;
  now: () => number;
  newId: () => string;
  channel: TabChannel;
  /** Ask the browser not to throw the puzzles away when it needs room. */
  keepStorage?: () => Promise<unknown>;
}

export function createDeviceRepository({
  indexedDB,
  now,
  newId,
  channel,
  keepStorage,
}: DeviceRepositoryDeps): PuzzleRepository {
  const changed = createListeners();
  channel.listen((message) => {
    if (message.type === "changed") changed.tell();
  });
  const tellAll = (id: string): void => {
    changed.tell();
    channel.send({ type: "changed", id });
  };

  let opening: Promise<IDBDatabase> | null = null;
  function database(): Promise<IDBDatabase> {
    if (indexedDB === null) throw new StorageFailed("unavailable");
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, VERSION);
      request.onupgradeneeded = () => {
        for (const name of ALL)
          request.result.createObjectStore(name, { keyPath: "id" });
      };
      request.onsuccess = () => {
        const db = request.result;
        // A newer tab changing the format, or the browser closing it: open afresh next time.
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        db.onclose = () => {
          opening = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch((error: unknown) => {
      opening = null;
      throw error;
    });
    return opening;
  }

  /** Run `work` in one transaction. It resolves once everything is on the disk. */
  async function transact<T>(
    mode: IDBTransactionMode,
    work: (store: (name: string) => IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    try {
      const transaction = (await database()).transaction(ALL, mode);
      const finished = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
      });
      // Heard below; if `work` fails first, its own error is the one to report.
      finished.catch(() => {});
      const result = await work((name) => transaction.objectStore(name));
      await finished;
      return result;
    } catch (error) {
      throw failureOf(error);
    }
  }

  const readRows = (): Promise<SummaryRow[]> =>
    transact("readonly", (store) =>
      done(store(SUMMARIES).getAll() as IDBRequest<SummaryRow[]>),
    );
  const summaryOf = (row: SummaryRow): PuzzleSummary => {
    const summary = { ...row };
    delete (summary as { revision?: number }).revision;
    return summary;
  };
  const expired = (row: SummaryRow): boolean =>
    row.deletedAt !== undefined && now() - row.deletedAt > KEEP_DELETED_MS;

  /** Change a puzzle's summary alone: deleting it, or bringing it back. */
  async function change(
    id: string,
    to: (row: SummaryRow) => SummaryRow,
  ): Promise<void> {
    await transact("readwrite", async (store) => {
      const row = (await done(store(SUMMARIES).get(id))) as
        SummaryRow | undefined;
      if (row !== undefined) await done(store(SUMMARIES).put(to(row)));
    });
    tellAll(id);
  }

  async function write(
    row: SummaryRow,
    document: StudioDocument,
    history: unknown,
    store: (name: string) => IDBObjectStore,
  ): Promise<void> {
    await Promise.all([
      done(store(SUMMARIES).put(row)),
      done(store(DOCUMENTS).put({ id: row.id, document })),
      ...(history === undefined
        ? []
        : [done(store(HISTORIES).put({ id: row.id, history }))]),
    ]);
  }

  async function read(
    row: SummaryRow,
    store: (name: string) => IDBObjectStore,
  ): Promise<StoredPuzzle> {
    const [saved, steps] = await Promise.all([
      done(store(DOCUMENTS).get(row.id)) as Promise<{
        document: StudioDocument;
      }>,
      done(store(HISTORIES).get(row.id)) as Promise<
        { history: unknown } | undefined
      >,
    ]);
    return {
      id: row.id,
      document: saved.document,
      revision: row.revision,
      savedAt: row.savedAt,
      history: steps?.history,
    };
  }

  /** Puzzles deleted more than 30 days ago go for good, the next time anyone looks. */
  async function clearOut(rows: readonly SummaryRow[]): Promise<void> {
    const old = rows.filter(expired);
    if (old.length === 0) return;
    await transact("readwrite", async (store) => {
      await Promise.all(
        old.flatMap(({ id }) =>
          ALL.map((name) => done(store(name).delete(id))),
        ),
      );
    }).catch(() => {
      // They are already out of sight; the next look tries again.
    });
  }

  return {
    async list() {
      const rows = await readRows();
      void clearOut(rows);
      return rows
        .filter((row) => row.deletedAt === undefined)
        .sort((a, b) => b.savedAt - a.savedAt)
        .map(summaryOf);
    },
    async listDeleted() {
      const rows = await readRows();
      return rows
        .filter((row) => row.deletedAt !== undefined && !expired(row))
        .sort((a, b) => b.deletedAt! - a.deletedAt!)
        .map(summaryOf);
    },
    open: (id) =>
      transact("readonly", async (store) => {
        const row = (await done(store(SUMMARIES).get(id))) as
          SummaryRow | undefined;
        return row === undefined || row.deletedAt !== undefined
          ? null
          : read(row, store);
      }),
    async save(id, document, baseRevision, history): Promise<SaveResult> {
      let result: SaveResult;
      try {
        result = await transact<SaveResult>("readwrite", async (store) => {
          const row = (await done(store(SUMMARIES).get(id))) as
            SummaryRow | undefined;
          if (row === undefined || row.deletedAt !== undefined)
            return { status: "failed", reason: "gone" };
          if (row.revision !== baseRevision)
            return {
              status: "changedElsewhere",
              current: await read(row, store),
            };
          const at = now();
          const revision = row.revision + 1;
          await write(
            {
              id,
              ...summarize(document),
              createdAt: row.createdAt,
              savedAt: at,
              revision,
            },
            document,
            history,
            store,
          );
          return { status: "saved", revision, at };
        });
      } catch (error) {
        return { status: "failed", reason: failureOf(error).reason };
      }
      if (result.status === "saved") tellAll(id);
      return result;
    },
    async create(document) {
      const id = newId();
      const at = now();
      await transact("readwrite", (store) =>
        write(
          {
            id,
            ...summarize(document),
            createdAt: at,
            savedAt: at,
            revision: 1,
          },
          document,
          undefined,
          store,
        ),
      );
      void keepStorage?.().catch(() => {});
      tellAll(id);
      return id;
    },
    remove: (id) => change(id, (row) => ({ ...row, deletedAt: now() })),
    restore: (id) =>
      change(id, (row) => {
        const back = { ...row };
        delete (back as { deletedAt?: number }).deletedAt;
        return back;
      }),
    subscribe: changed.subscribe,
  };
}
