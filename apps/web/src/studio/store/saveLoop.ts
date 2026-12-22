// Saving the open puzzle as it changes: the first change at once, then at most one save every
// moment while the changes keep coming. The store says what changed; the repository keeps it.
import type {
  PuzzleRepository,
  SaveState,
  StoredPuzzle,
  StudioDocument,
} from "../contracts";
import type { OwnedStudioStore } from "./studioStore";

/** The least time from one save to the next. A letter a tenth of a second is fast typing. */
export const SAVE_EVERY_MS = 300;

export interface SaveLoop {
  /** There are changes that are not saved. */
  dirty(): boolean;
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
}: {
  store: OwnedStudioStore;
  repository: Pick<PuzzleRepository, "save">;
  revision: number;
  /** Another tab saved first, so ours was refused. `ours` is the document that has no home. */
  changedElsewhere(current: StoredPuzzle, ours: StudioDocument): void;
}): SaveLoop {
  let revision = first;
  let saved = store.read().document;
  /** The last document offered. One that failed waits for the next change, or for `retry`. */
  let tried = saved;
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const dirty = (): boolean => !stopped && store.read().document !== saved;
  const report = (save: SaveState): void => {
    if (!stopped) store.setSave(save);
  };

  async function saveOnce(): Promise<boolean> {
    const { id, document } = store.read();
    tried = document;
    report({ status: "saving" });
    const result = await repository.save(
      id,
      document,
      revision,
      store.history(),
    );
    if (stopped) return false;
    switch (result.status) {
      case "saved":
        revision = result.revision;
        saved = document;
        if (!dirty()) report({ status: "saved", at: result.at });
        return true;
      case "changedElsewhere":
        changedElsewhere(result.current, store.read().document);
        return false;
      case "failed":
        report({ status: "failed", reason: result.reason });
        return false;
    }
  }
  function start(): Promise<void> {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    running ??= saveOnce().then((ok) => {
      running = null;
      if (stopped) return;
      timer = setTimeout(() => {
        timer = null;
        if (ok && dirty()) void start();
      }, SAVE_EVERY_MS);
    });
    return running;
  }

  const unsubscribe = store.subscribe(() => {
    const changed = store.read().document !== tried;
    if (changed && dirty() && running === null && timer === null) void start();
  });

  return {
    dirty,
    async flush() {
      while (dirty()) {
        const before = saved;
        await start();
        if (saved === before) return; // it failed, and said so
      }
      await running;
    },
    retry() {
      if (dirty()) void start();
    },
    adopt(puzzle) {
      revision = puzzle.revision;
      saved = puzzle.document;
      tried = saved;
      store.replace(puzzle.document, puzzle.history);
      report({ status: "saved", at: puzzle.savedAt });
    },
    stop() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      unsubscribe();
    },
  };
}
