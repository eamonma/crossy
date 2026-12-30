// Puzzles kept on this device, in IndexedDB. Three stores hold one puzzle: its summary (what the
// list reads, and the save counter), its document, and its undo steps. A save writes all three in
// one transaction, so a puzzle is never half saved, and only from the revision it names (INV-S6). A
// fourth remembers what the maker's account has of a puzzle; a puzzle that is on this device only
// has nothing there.
import { StorageFailed } from "../contracts";
import type {
  AccountMark,
  DevicePuzzle,
  DeviceRepository,
  PuzzleSummary,
  SaveResult,
  StoredPuzzle,
  StudioDocument,
  SyncRecord,
} from "../contracts";
import { createListeners } from "@crossy/studio-desk";
import type { TabChannel } from "./changes";
import { summarize } from "./summary";

const DATABASE = "crossy-studio";
/** 2 added `ACCOUNTS`. A version only ever adds a store, so what is there stays as it is. */
const VERSION = 2;
const SUMMARIES = "summaries";
const DOCUMENTS = "documents";
const HISTORIES = "histories";
const ACCOUNTS = "accounts";
const ALL = [SUMMARIES, DOCUMENTS, HISTORIES, ACCOUNTS];
export const KEEP_DELETED_MS = 30 * 24 * 60 * 60 * 1000;

type SummaryRow = DevicePuzzle;
const NOTHING_YET: SyncRecord = { base: null, sent: null };
const unsent = (owner: string): AccountMark => ({
  owner,
  revision: null,
  saved: null,
  deleted: false,
});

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
}: DeviceRepositoryDeps): DeviceRepository {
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
        const there = request.result.objectStoreNames;
        for (const name of ALL)
          if (!there.contains(name))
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
    const summary: Partial<DevicePuzzle> = { ...row };
    delete (summary as { revision?: number }).revision;
    delete (summary as { account?: AccountMark }).account;
    return summary as PuzzleSummary;
  };
  const expired = (row: SummaryRow): boolean =>
    row.deletedAt !== undefined && now() - row.deletedAt > KEEP_DELETED_MS;

  /** Change a puzzle's summary alone, or with what is remembered of its account copy. `to` says
   * null to leave both as they are. */
  const change = (
    id: string,
    to: (row: SummaryRow) => SummaryRow | null,
    record?: SyncRecord,
  ): Promise<boolean> =>
    transact("readwrite", async (store) => {
      const row = (await done(store(SUMMARIES).get(id))) as
        SummaryRow | undefined;
      const next = row === undefined ? null : to(row);
      if (next === null) return false;
      await Promise.all([
        done(store(SUMMARIES).put(next)),
        ...(record === undefined
          ? []
          : [done(store(ACCOUNTS).put({ id, record }))]),
      ]);
      return true;
    });
  /** The row, deleted at this time, or not deleted. */
  const deletedAt = (row: SummaryRow, at: number | undefined): SummaryRow => {
    const next = { ...row };
    delete (next as { deletedAt?: number }).deletedAt;
    return at === undefined ? next : { ...next, deletedAt: at };
  };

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

  async function make(
    document: StudioDocument,
    owner?: string,
  ): Promise<string> {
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
          ...(owner !== undefined && { account: unsent(owner) }),
        },
        document,
        undefined,
        store,
      ),
    );
    void keepStorage?.().catch(() => {});
    tellAll(id);
    return id;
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
    isDeleted: (id) =>
      transact("readonly", async (store) => {
        const row = (await done(store(SUMMARIES).get(id))) as
          SummaryRow | undefined;
        return row?.deletedAt !== undefined && !expired(row);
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
              ...(row.account !== undefined && { account: row.account }),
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
    create: (document) => make(document),
    createFor: make,
    async remove(id) {
      await change(id, (row) => deletedAt(row, now()));
      tellAll(id);
    },
    async restore(id) {
      await change(id, (row) => deletedAt(row, undefined));
      tellAll(id);
    },
    subscribe: changed.subscribe,

    // ---- what the account has
    rows: readRows,
    record: (id) =>
      transact("readonly", async (store) => {
        const [row, remembered] = await Promise.all([
          done(store(SUMMARIES).get(id)) as Promise<SummaryRow | undefined>,
          done(store(ACCOUNTS).get(id)) as Promise<
            { record: SyncRecord } | undefined
          >,
        ]);
        return row?.account === undefined
          ? null
          : {
              owner: row.account.owner,
              gone: row.account.gone === true,
              record: remembered?.record ?? NOTHING_YET,
            };
      }),
    async give(id, owner) {
      const given = await change(
        id,
        (row) =>
          row.account !== undefined &&
          (row.account.owner !== owner || row.account.gone !== true)
            ? null
            : { ...row, account: unsent(owner) },
        NOTHING_YET,
      );
      if (given) tellAll(id);
    },
    keep: (id, at, record, allSaved) =>
      change(
        id,
        (row) =>
          row.account === undefined ||
          row.account.gone === true ||
          row.revision !== at
            ? null
            : {
                ...row,
                account: {
                  ...row.account,
                  revision: record.base?.revision ?? null,
                  saved: allSaved ? at : null,
                },
              },
        record,
      ),
    async put(id, owner, { revision, document }, times) {
      const isNew = await transact("readwrite", async (store) => {
        if ((await done(store(SUMMARIES).get(id))) !== undefined) return false;
        await write(
          {
            id,
            ...summarize(document),
            ...times,
            revision: 1,
            account: { owner, revision, saved: 1, deleted: false },
          },
          document,
          undefined,
          store,
        );
        const record: SyncRecord = { base: { revision, document }, sent: null };
        await done(store(ACCOUNTS).put({ id, record }));
        return true;
      });
      if (isNew) tellAll(id);
    },
    async accountDeleted(id, deleted, follow) {
      await change(id, (row) =>
        row.account === undefined
          ? null
          : {
              ...(follow === undefined
                ? row
                : deletedAt(row, follow.deletedAt)),
              account: { ...row.account, deleted },
            },
      );
      if (follow !== undefined) tellAll(id);
    },
    async accountPublished(id, published) {
      await change(id, (row) => {
        if ((row.account?.published === true) === published) return null;
        if (row.account === undefined || row.account.gone) return null;
        const account: AccountMark = { ...row.account, published: true };
        if (!published) delete (account as { published?: true }).published;
        return { ...row, account };
      });
    },
    async forgetAccount(id) {
      const forgotten = await change(
        id,
        (row) =>
          row.account === undefined
            ? null
            : { ...row, account: { ...unsent(row.account.owner), gone: true } },
        NOTHING_YET,
      );
      if (forgotten) tellAll(id);
    },
  };
}
