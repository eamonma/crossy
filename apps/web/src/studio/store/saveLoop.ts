// Saving the open puzzle as it changes: the first change at once, then at most one save every
// moment while the changes keep coming. The undo steps go with a save only after a pause, or on
// the way out, since they can be two hundred times the size of the puzzle. They are always written
// with the document they are for, so what is kept is never ahead of it; after a crash it can be a
// few steps behind, and undo then starts from there. The store says what changed; the repository
// keeps it.
import type {
  PuzzleRepository,
  SaveState,
  StoredPuzzle,
  StudioDocument,
} from "../contracts";
import type { OwnedStudioStore } from "@crossy/studio-desk";

/** The least time from one save to the next. A letter a tenth of a second is fast typing. */
export const SAVE_EVERY_MS = 300;
/** A pause this long is time to save the undo steps. */
export const PAUSE_MS = 1500;

export interface SaveLoop {
  /** There are changes to the puzzle that are not saved. */
  dirty(): boolean;
  /** The last save known of, and the one after it when that is on its way and may yet land. */
  revisions(): readonly number[];
  /** Save now, and resolve when nothing is left to save, or saving failed. */
  flush(): Promise<void>;
  /** Try again after a failure. */
  retry(): void;
  /** The store now holds this saved copy. */
  adopt(puzzle: StoredPuzzle): void;
  stop(): void;
}

export function createSaveLoop({
  store,
  repository,
  revision: first,
  changedElsewhere,
  allSaved,
}: {
  store: OwnedStudioStore;
  repository: Pick<PuzzleRepository, "save">;
  revision: number;
  /** Another tab saved first, so ours was refused. `ours` is the document that has no home. */
  changedElsewhere(current: StoredPuzzle, ours: StudioDocument): void;
  /** Nothing is left to save. */
  allSaved?(): void;
}): SaveLoop {
  let revision = first;
  let saved = store.read().document;
  let savedSteps = store.history();
  /** The last document offered. One that failed waits for the next change, or for `retry`. */
  let tried = saved;
  /** The undo steps the next pause will save. */
  let due = savedSteps;
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pause: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const dirty = (): boolean => !stopped && store.read().document !== saved;
  const stepsWaiting = (): boolean =>
    !stopped && store.history() !== savedSteps;
  const report = (save: SaveState): void => {
    if (!stopped) store.setSave(save);
  };

  async function saveOnce(withSteps: boolean): Promise<boolean> {
    const { id, document } = store.read();
    const steps = store.history();
    const changed = dirty();
    tried = document;
    if (changed) report({ status: "saving" });
    const result = await (withSteps
      ? repository.save(id, document, revision, steps)
      : repository.save(id, document, revision));
    if (stopped) return false;
    switch (result.status) {
      case "saved":
        revision = result.revision;
        saved = document;
        if (withSteps) savedSteps = steps;
        if (!dirty()) {
          if (changed) report({ status: "saved", at: result.at });
          allSaved?.();
        }
        return true;
      case "changedElsewhere":
        changedElsewhere(result.current, store.read().document);
        return false;
      case "failed":
        report({ status: "failed", reason: result.reason });
        return false;
    }
  }
  function start(withSteps: boolean): Promise<void> {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    running ??= saveOnce(withSteps).then((ok) => {
      running = null;
      if (stopped) return;
      timer = setTimeout(() => {
        timer = null;
        if (ok && dirty()) void start(false);
      }, SAVE_EVERY_MS);
    });
    return running;
  }
  async function flush(): Promise<void> {
    while (dirty() || stepsWaiting()) {
      await running;
      const before = revision;
      await start(true);
      if (revision === before) return; // it failed, and said so
    }
    await running;
  }

  const unsubscribe = store.subscribe(() => {
    const changed = store.read().document !== tried;
    if (changed && dirty() && running === null && timer === null)
      void start(false);
    if (!stepsWaiting() || store.history() === due) return;
    due = store.history();
    if (pause !== null) clearTimeout(pause);
    pause = setTimeout(() => void flush(), PAUSE_MS);
  });

  return {
    dirty,
    revisions: () => (running === null ? [revision] : [revision, revision + 1]),
    flush,
    retry() {
      if (dirty()) void start(false);
    },
    adopt(puzzle) {
      revision = puzzle.revision;
      saved = puzzle.document;
      tried = saved;
      store.replace(puzzle.document, puzzle.history);
      savedSteps = store.history();
      due = savedSteps;
      report({ status: "saved", at: puzzle.savedAt });
    },
    stop() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      if (pause !== null) clearTimeout(pause);
      unsubscribe();
    },
  };
}
