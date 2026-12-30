// The open puzzle. One store per open puzzle, outside React, so a letter wakes only the panels
// that read letters. Read it in a component with `useStudio` and `useSession` (./hooks).
import type { Direction } from "@crossy/engine";
import type { Message } from "../says";
import type { StudioDocument } from "./document";
import type { Command, PuzzleView } from "./views";

/** Where the last change is. `failed` says why it is not on the device. */
export type SaveState =
  | { readonly status: "saved"; readonly at: number }
  | { readonly status: "saving" }
  | { readonly status: "failed"; readonly reason: SaveFailure };
/** `full`: no room on the device. `unavailable`: this browser keeps nothing. `gone`: the puzzle was
 * deleted elsewhere. */
export type SaveFailure = "full" | "unavailable" | "gone";

export interface StudioState {
  readonly id: string;
  readonly document: StudioDocument;
  /** Worked out from the document. Entries and slices come from here, never from the squares. */
  readonly view: PuzzleView;
  /** False while another tab is editing this puzzle: `run`, `undo` and `redo` then do nothing. */
  readonly editable: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly save: SaveState;
}

/** Joins this command to the undo step before it when that one had the same key and was moments
 * ago: typing in one clue is one step. */
export interface RunOptions {
  readonly join?: string;
}

export interface StudioStore {
  read(): StudioState;
  subscribe(listener: () => void): () => void;
  /** One undo step. A command that changes nothing is not a step. */
  run(command: Command, options?: RunOptions): void;
  undo(): void;
  redo(): void;
  /** Everything done in it is one press: what is said of it stays until the next one. */
  press<T>(run: () => T): T;
  /** Say why a press did nothing. */
  refuse(message: Message): void;
  readonly session: SessionStore;
}

export type Tool = "select" | "blackSquares";

/** Where the maker is. Never saved, never undone, never in the document (INV-S13). */
export interface SessionState {
  readonly cursor: number;
  readonly direction: Direction;
  /** A selected area: two corners and the squares between them. */
  readonly area: SelectedArea | null;
  /** A tap stretches the area instead of moving the cursor: the way to select with no Shift key
   * and no drag. It ends with the area. */
  readonly selecting: boolean;
  readonly tool: Tool;
  /** A word shown in an entry but not in the grid. */
  readonly trying: TriedWord | null;
}
export interface SelectedArea {
  readonly anchor: number;
  readonly focus: number;
  readonly squares: readonly number[];
}
export interface TriedWord {
  readonly squares: readonly number[];
  /** One value a square. */
  readonly values: readonly string[];
}

export interface SessionStore {
  read(): SessionState;
  subscribe(listener: () => void): () => void;
  /** Change some of it. Moving the cursor to another entry ends a word being tried unless the
   * same change names one. */
  set(change: Partial<SessionState>): void;
}
