// One puzzle, open in this tab: its store, its saving and its turn to edit, tied together. React
// mounts one of these for `/studio/<id>` and closes it on the way out.
import { DocumentUnreadable, SchemaTooNew, migrate } from "@crossy/studio";
import { StorageFailed } from "../contracts";
import type { PuzzleRepository, StoredPuzzle } from "../contracts";
import type { TabChannel } from "../storage/changes";
import { createEditLock } from "../storage/editLock";
import type { Locks } from "../storage/editLock";
import type { UnsavedStore } from "../storage/unsaved";
import { createListeners } from "./listeners";
import { createSaveLoop } from "./saveLoop";
import { createStudioStore } from "./studioStore";
import type { OwnedStudioStore } from "./studioStore";

/** What the page says about where the puzzle is being edited. */
export interface PuzzleNotice {
  /** Another tab is editing, so this one only shows it. */
  readonly elsewhere: boolean;
  /** Two tabs saved. This tab's version was kept as a puzzle of its own, by this id. */
  readonly copyId: string | null;
}

export interface OpenedPuzzle {
  readonly store: OwnedStudioStore;
  readonly notice: {
    read(): PuzzleNotice;
    subscribe(listener: () => void): () => void;
  };
  /** Edit in this tab. */
  editHere(): void;
  /** Save now, after a failure or before leaving. */
  save(): Promise<void>;
  /** The page may be about to go: write down what is not saved, at once, and try to save it. */
  leaving(): void;
  /** The puzzle was deleted in another tab: bring it back, with what is here. */
  restore(): Promise<void>;
  close(): void;
}

export type OpenResult =
  | { readonly status: "open"; readonly puzzle: OpenedPuzzle }
  | { readonly status: "notFound" }
  | { readonly status: "madeByNewer" }
  /** It is there and cannot be read. It is left as it is, never deleted or written over. */
  | { readonly status: "damaged" }
  | { readonly status: "failed"; readonly reason: "full" | "unavailable" };

export interface OpenDeps {
  repository: PuzzleRepository;
  channel: TabChannel;
  locks: Locks | null;
  now: () => number;
  unsaved: UnsavedStore;
}

export async function openPuzzle(
  id: string,
  deps: OpenDeps,
): Promise<OpenResult> {
  const { repository, channel, locks, now, unsaved } = deps;
  /** A saved copy in today's shape. */
  const current = (stored: StoredPuzzle): StoredPuzzle => ({
    ...stored,
    document: migrate(stored.document),
  });

  let stored: StoredPuzzle;
  try {
    const found = await repository.open(id);
    if (found === null) return { status: "notFound" };
    stored = current(found);
  } catch (error) {
    if (error instanceof SchemaTooNew) return { status: "madeByNewer" };
    if (error instanceof DocumentUnreadable) return { status: "damaged" };
    if (error instanceof StorageFailed)
      return { status: "failed", reason: error.reason };
    throw error;
  }

  const store = createStudioStore({ ...stored, editable: false }, now);
  const told = createListeners();
  let notice: PuzzleNotice = { elsewhere: false, copyId: null };
  let shown = stored.revision;
  let closed = false;
  const say = (change: Partial<PuzzleNotice>): void => {
    notice = { ...notice, ...change };
    told.tell();
  };

  const loop = createSaveLoop({
    store,
    repository,
    revision: stored.revision,
    allSaved: () => unsaved.forget(id),
    changedElsewhere(theirs, ours) {
      // INV-S6: the saved copy stands, and the one that lost is kept as a puzzle of its own.
      store.setEditable(false);
      void repository.create(ours).then(
        (copyId) => {
          if (closed) return;
          say({ copyId });
          adopt(theirs);
          if (lock.state() === "here") store.setEditable(true);
        },
        (error: unknown) => {
          // No room for the copy either. Keep it on screen and say why it is not saved.
          store.setSave({
            status: "failed",
            reason:
              error instanceof StorageFailed ? error.reason : "unavailable",
          });
        },
      );
    },
  });
  /** Take up what was typed as this puzzle's page last closed, if nothing was saved since. */
  function takeUp(): void {
    const left = unsaved.read(id);
    if (left === null) return;
    // This tab has just read the puzzle, so nothing is on its way and there is one revision.
    if (left.after.includes(loop.revisions()[0]!))
      try {
        store.replace(migrate(left.document), store.history());
        return; // Kept until it is saved.
      } catch {
        // It cannot be read; the saved copy stands.
      }
    unsaved.forget(id);
  }
  function adopt(theirs: StoredPuzzle): void {
    shown = theirs.revision;
    loop.adopt(current(theirs));
  }
  /** Show what is saved now, if it is newer than what is here. */
  async function refresh(): Promise<void> {
    const latest = await repository.open(id).catch(() => null);
    if (closed || latest === null || latest.revision === shown) return;
    // Changes that could not be saved are worth more on screen than the newer copy.
    if (!store.read().editable && !loop.dirty()) adopt(latest);
  }

  const lock = createEditLock({
    id,
    locks,
    channel,
    letGo: () => loop.flush(),
    changed(state) {
      if (state !== "here") {
        store.setEditable(false);
        say({ elsewhere: true });
        // What this tab saved is what it now shows.
        void refresh();
        return;
      }
      // Whoever had it may have saved since this tab read it.
      void refresh().then(() => {
        if (closed || lock.state() !== "here") return;
        store.setEditable(true);
        say({ elsewhere: false });
        takeUp();
      });
    },
  });
  const stopListening = repository.subscribe(() => {
    if (!store.read().editable) void refresh();
  });

  return {
    status: "open",
    puzzle: {
      store,
      notice: { read: () => notice, subscribe: told.subscribe },
      editHere: () => lock.take(),
      save: () => {
        loop.retry();
        return loop.flush();
      },
      leaving() {
        if (loop.dirty()) {
          const { document } = store.read();
          unsaved.keep(id, { after: loop.revisions(), document });
        }
        void loop.flush();
      },
      async restore() {
        await repository.restore(id);
        loop.retry();
      },
      close() {
        if (closed) return;
        closed = true;
        stopListening();
        // The last change may be a moment old. Keep the lock until it is saved.
        void loop.flush().finally(() => {
          loop.stop();
          lock.close();
        });
      },
    },
  };
}
