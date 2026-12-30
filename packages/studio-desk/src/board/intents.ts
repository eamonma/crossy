// What the Studio's tools and keys ask for (design/studio/GRID.md section 14). The shared grid emits
// gestures and knows none of this; `input.ts` turns each of these into a session change or one
// command.
import type { Direction } from "@crossy/engine";
import type { GridCommand } from "../contracts";
import type { RebusEntry } from "@crossy/typing";

/** Why nothing can be typed or cleared there. */
export type Refused = "black" | "outside" | "readOnly" | "noLetters";

export type StudioIntent =
  // The session's: never saved, never undone.
  /** A tap on a square. On the cursor's own square it turns the cursor. */
  | { type: "placeCursor"; square: number }
  | { type: "move"; to: number; direction?: Direction }
  | { type: "selectArea"; anchor: number; focus: number }
  /** Select squares by tapping, from the cursor's. */
  | { type: "beginArea" }
  | { type: "clearArea" }
  | { type: "stopTrying" }
  /** Black squares being drawn, before the pointer lifts. Null: none. */
  | { type: "draw"; stroke: Stroke | null }
  /** The rebus being composed. Null: closed, writing nothing. */
  | { type: "rebus"; entry: RebusEntry | null; refused?: boolean }
  /** The menu for some squares, at a point on screen; null from a key, for the cursor's square. */
  | {
      type: "openMenu";
      squares: readonly number[];
      at: { readonly x: number; readonly y: number } | null;
      /** The pointer was on the square's number, which stands for its entry. */
      about?: "number";
      /** A finger was held. */
      touch?: true;
    }
  /** Nothing can be typed here, and why. */
  | { type: "refuse"; why: Refused }
  // The document's: one command, one undo step.
  | { type: "run"; command: GridCommand }
  | { type: "undo" | "redo" };

/** A line of black squares being added or taken out. */
export interface Stroke {
  readonly adding: boolean;
  readonly squares: readonly number[];
}
