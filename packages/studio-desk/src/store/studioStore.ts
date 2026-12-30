// The open puzzle, outside React: the document, what is worked out from it, undo and redo. It does
// no saving of its own. `saveLoop.ts` watches it and reports back through `setSave`.
import {
  NO_HISTORY,
  apply,
  derive,
  diff,
  patch,
  readHistory,
  record,
  stepBack,
  stepForward,
} from "@crossy/studio";
import type { History } from "@crossy/studio";
import type {
  SaveState,
  StudioDocument,
  StudioState,
  StudioStore,
} from "../contracts";
import { createListeners } from "./listeners";
import { createSessionStore } from "./sessionStore";

export interface OpenPuzzle {
  id: string;
  document: StudioDocument;
  savedAt: number;
  history?: unknown;
  editable?: boolean;
}

/** The store with the ends its owner holds. Panels are handed it as a plain `StudioStore`. */
export interface OwnedStudioStore extends StudioStore {
  history(): History;
  /** Hear of a change by the maker just before it is made, while the puzzle can still be edited. */
  before(listener: () => void): () => void;
  setSave(save: SaveState): void;
  setEditable(editable: boolean): void;
  /** Take a copy saved by another tab. Undo steps come with it, since they are for that copy. */
  replace(document: StudioDocument, history?: unknown): void;
}

export function createStudioStore(
  puzzle: OpenPuzzle,
  now: () => number,
): OwnedStudioStore {
  const listeners = createListeners();
  const before = createListeners();
  let history = readHistory(puzzle.history);
  const view = derive(puzzle.document);
  let state: StudioState = {
    id: puzzle.id,
    document: puzzle.document,
    view,
    editable: puzzle.editable ?? true,
    canUndo: history.undo.length > 0,
    canRedo: history.redo.length > 0,
    save: { status: "saved", at: puzzle.savedAt },
  };
  const firstOpen = puzzle.document.grid.squares.findIndex(
    (square) => square.kind === "open",
  );
  const session = createSessionStore({ cursor: Math.max(0, firstOpen) });

  function put(change: Partial<StudioState>): void {
    state = { ...state, ...change };
    listeners.tell();
  }
  function putDocument(document: StudioDocument, next: History): void {
    history = next;
    // A smaller grid can leave the cursor outside it.
    if (session.read().cursor >= document.grid.squares.length)
      session.set({ cursor: 0, area: null, trying: null });
    put({
      document,
      view: derive(document, state.view),
      canUndo: next.undo.length > 0,
      canRedo: next.redo.length > 0,
    });
  }
  function move(
    turn: typeof stepBack | typeof stepForward,
    back: boolean,
  ): void {
    if (!state.editable) return;
    before.tell();
    const taken = turn(history);
    if (taken === null) return;
    let document: StudioDocument;
    try {
      document = patch(state.document, taken.step.changes, back);
    } catch {
      // The steps are not for this document. Forgetting them loses less than guessing.
      putDocument(state.document, NO_HISTORY);
      return;
    }
    putDocument(document, taken.history);
  }

  return {
    read: () => state,
    subscribe: listeners.subscribe,
    session,
    run(command, options) {
      if (!state.editable) return;
      before.tell();
      const document = apply(state.document, command);
      const changes = diff(state.document, document);
      if (changes.length === 0) return;
      const join = options?.join;
      putDocument(
        document,
        record(history, {
          changes,
          at: now(),
          ...(join !== undefined && { join }),
        }),
      );
    },
    // Whoever works on it says what is said (../desk.ts).
    press: (run) => run(),
    refuse: () => {},
    undo: () => move(stepBack, true),
    redo: () => move(stepForward, false),
    history: () => history,
    before: before.subscribe,
    setSave: (save) => put({ save }),
    setEditable(editable) {
      if (editable === state.editable) return;
      if (!editable) before.tell();
      put({ editable });
    },
    replace: (document, stored) => putDocument(document, readHistory(stored)),
  };
}
