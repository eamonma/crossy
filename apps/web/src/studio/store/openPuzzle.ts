// One puzzle, open in this tab: its store, its saving and its turn to edit, tied together. React
// mounts one of these for `/studio/<id>` and closes it on the way out.
import {
  DocumentUnreadable,
  SchemaTooNew,
  canonical,
  migrate,
} from "@crossy/studio";
import type { MakerPuzzles } from "../account/makerPuzzles";
import type { RunningSync, WorkingCopy } from "../account/runSync";
import { AccountUnreachable, StorageFailed } from "../contracts";
import type {
  PuzzleRepository,
  StoredPuzzle,
  StudioDocument,
  SyncNotice,
} from "../contracts";
import type { TabChannel } from "../storage/changes";
import { createEditLock } from "../storage/editLock";
import type { Locks } from "../storage/editLock";
import type { UnsavedStore } from "../storage/unsaved";
import { createListeners, createStudioStore } from "@crossy/studio-desk";
import type { OwnedStudioStore } from "@crossy/studio-desk";
import { createSaveLoop } from "./saveLoop";

/** What the page says about where the puzzle is being edited. */
export interface PuzzleNotice {
  /** Another tab is editing, so this one only shows it. */
  readonly elsewhere: boolean;
  /** Two tabs saved, or one saved what another had left unsaved. The version that lost was kept as a
   * puzzle of its own, by this id. */
  readonly copyId: string | null;
  /** Where it stands with the maker's account. Null: it is on this device only, or another tab is
   * editing it, or that is still being asked. */
  readonly account: SyncNotice | null;
  /** Whether an account keeps it is not known here yet, or is for the tab that is editing it to say. */
  readonly asking: boolean;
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
  /** See what the account has now. */
  look(): void;
  /** Something else is in the grid's place, an older version: nothing may be typed until it is not. */
  hold(on: boolean): void;
  /** The page may be about to go: write down what is not saved, at once, and try to save and send it. */
  leaving(): void;
  /** The puzzle was deleted in another tab or on another device: bring it back, with what is here. */
  restore(): Promise<void>;
  close(): void;
}

export type OpenResult =
  | { readonly status: "open"; readonly puzzle: OpenedPuzzle }
  | { readonly status: "notFound" }
  /** It is in the trash, and can be restored. */
  | { readonly status: "deleted" }
  | { readonly status: "madeByNewer" }
  /** It is there and cannot be read. It is left as it is, never deleted or written over. */
  | { readonly status: "damaged" }
  /** It is not on this device, and the account cannot be asked. */
  | { readonly status: "unreachable" }
  | { readonly status: "failed"; readonly reason: "full" | "unavailable" };

export interface OpenDeps {
  repository: PuzzleRepository;
  channel: TabChannel;
  locks: Locks | null;
  now: () => number;
  unsaved: UnsavedStore;
  /** Absent: puzzles stay on this device. */
  account?: Pick<MakerPuzzles, "follow" | "onSession">;
}

/** Not in the account. It is, once the maker saves it there. */
const isOutside = (sync: RunningSync): boolean => {
  const { status } = sync.read().status;
  return status === "here" || status === "gone";
};

export async function openPuzzle(
  id: string,
  deps: OpenDeps,
): Promise<OpenResult> {
  const { repository, channel, locks, now, unsaved, account } = deps;
  /** A saved copy in today's shape. */
  const current = (stored: StoredPuzzle): StoredPuzzle => ({
    ...stored,
    document: migrate(stored.document),
  });

  let stored: StoredPuzzle;
  try {
    const found = await repository.open(id);
    if (found === null)
      return {
        status: (await repository.isDeleted(id)) ? "deleted" : "notFound",
      };
    stored = current(found);
  } catch (error) {
    if (error instanceof SchemaTooNew) return { status: "madeByNewer" };
    if (error instanceof DocumentUnreadable) return { status: "damaged" };
    if (error instanceof AccountUnreachable) return { status: "unreachable" };
    if (error instanceof StorageFailed)
      return { status: "failed", reason: error.reason };
    throw error;
  }

  const store = createStudioStore({ ...stored, editable: false }, now);
  const told = createListeners();
  let notice: PuzzleNotice = {
    elsewhere: false,
    copyId: null,
    account: null,
    asking: account !== undefined,
  };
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
      void repository.create(ours, id).then(
        (copyId) => {
          if (closed) return;
          say({ copyId });
          adopt(theirs);
          if (lock.state() !== "here") return;
          store.setEditable(!held);
          refollow();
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
  /** Take up what was typed as this puzzle's page last closed. If the puzzle was saved since, that
   * stands, and what was typed is kept as a puzzle of its own (INV-S6). */
  function takeUp(): void {
    const left = unsaved.read(id);
    if (left === null) return;
    let ours: StudioDocument;
    try {
      ours = migrate(left.document);
    } catch (error) {
      // A newer Crossy left it, and this page will be that one once it is loaded again (INV-S9).
      if (error instanceof SchemaTooNew) return;
      return unsaved.forget(id); // It cannot be read; the saved copy stands.
    }
    // This tab has just read the puzzle, so nothing is on its way and there is one revision.
    if (left.after.includes(loop.revisions()[0]!))
      return store.replace(ours, store.history()); // Kept until it is saved.
    // Its save landed after all, though the page never heard.
    if (canonical(ours) === canonical(store.read().document))
      return unsaved.forget(id);
    void repository.create(ours, id).then(
      (copyId) => {
        // Something typed since may be there by now.
        if (canonical(unsaved.read(id)) === canonical(left)) unsaved.forget(id);
        if (!closed) say({ copyId });
      },
      () => {}, // No room for a copy. It is still kept for the next time.
    );
  }
  /** Write down what is not saved, in storage that does not wait. */
  function putBy(): void {
    if (!loop.dirty()) return;
    const { document } = store.read();
    unsaved.keep(id, { after: loop.revisions(), document });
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
  /** Another tab changed the puzzle this one is editing, as the list does with a new title. Taken
   * here, unless something was typed since, the next letter goes on from it. */
  async function takeIn(): Promise<void> {
    const latest = await repository.open(id).catch(() => null);
    if (closed || latest === null || loop.dirty()) return;
    if (
      lock.state() === "here" &&
      loop.revisions().every((r) => r < latest.revision)
    )
      adopt(latest);
  }

  // ---- the account's copy, while this tab is the one that edits
  const copy: WorkingCopy = {
    read: () => store.read().document,
    subscribe: store.subscribe,
    show: (document) => store.replace(document),
    async store() {
      await loop.flush();
      return loop.dirty() ? null : loop.revisions()[0]!;
    },
  };
  let sync: RunningSync | null = null;
  /** Counts the times syncing started or stopped, so that a late start knows it is late. */
  let turn = 0;
  let starting = false;
  /** Something changed while `follow` was asking, so what it hears may be old. */
  let askAgain = false;
  let held = false;
  function unfollow(): void {
    turn += 1;
    sync?.stop();
    sync = null;
    const asking = account !== undefined;
    if (notice.account !== null || notice.asking !== asking)
      say({ account: null, asking });
  }
  /** Start from what the device remembers now, whatever this page knew before. */
  function refollow(): void {
    unfollow();
    starting = false;
    void follow();
  }
  async function follow(): Promise<void> {
    if (account === undefined || closed || lock.state() !== "here") return;
    const mine = turn;
    starting = true;
    const started = await account.follow(id, copy).catch(() => undefined);
    if (mine !== turn) return started?.stop();
    starting = false;
    if (askAgain && (!started || isOutside(started))) {
      askAgain = false;
      return follow();
    }
    askAgain = false;
    // The device could not say. It is asked again with the next change.
    if (started === undefined) return;
    if (started === null) {
      if (notice.asking) say({ asking: false });
      return;
    }
    const is = started.read().status.status;
    if (isOutside(started) && sync?.read().status.status === is) return;
    sync?.stop();
    sync = started;
    const tell = (): void => say({ account: started.read(), asking: false });
    started.subscribe(tell);
    tell();
  }

  const lock = createEditLock({
    id,
    locks,
    channel,
    letGo: () => loop.flush(),
    changed(state) {
      if (state !== "here") {
        store.setEditable(false);
        unfollow();
        say({ elsewhere: true });
        // What this tab saved is what it now shows.
        void refresh();
        return;
      }
      // Whoever had it may have saved since this tab read it.
      void refresh().then(() => {
        if (closed || lock.state() !== "here") return;
        store.setEditable(!held);
        say({ elsewhere: false });
        takeUp();
        refollow();
      });
    },
  });
  const stopListening = repository.subscribe(() => {
    if (lock.state() !== "here") void refresh();
    // It may have been given to the account just now, for the first time or again.
    else if (starting) askAgain = true;
    else if (sync === null || isOutside(sync)) void follow();
  });
  const stopHearing = channel.listen((message) => {
    if (message.type === "changed" && message.id === id) void takeIn();
  });
  const stopSession = account?.onSession(refollow);

  return {
    status: "open",
    puzzle: {
      store,
      notice: { read: () => notice, subscribe: told.subscribe },
      editHere: () => lock.take(),
      save: () => {
        loop.retry();
        sync?.now();
        return loop.flush();
      },
      look: () => sync?.look(),
      hold(on) {
        held = on;
        if (lock.state() === "here") store.setEditable(!on);
      },
      leaving() {
        putBy();
        void loop.flush();
        // A phone may stop a hidden page before the quiet that sending waits for.
        sync?.now();
      },
      async restore() {
        await repository.restore(id);
        loop.retry();
        sync?.restore();
      },
      close() {
        if (closed) return;
        closed = true;
        stopListening();
        stopHearing();
        stopSession?.();
        // What is not sent yet goes from the list of puzzles, once the lock is free.
        unfollow();
        // The last change may be a moment old. Keep the lock until it is saved, and what cannot be
        // saved for the next time the puzzle opens.
        putBy();
        void loop.flush().finally(() => {
          loop.stop();
          lock.close();
        });
      },
    },
  };
}
