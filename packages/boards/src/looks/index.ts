// Crossy's own looks, each a rule from a grid to a strip of boards. They are drawn once, where a puzzle is made,
// and nobody who plays one has any of this.
import type { Colors, Strip } from "@crossy/protocol/boards";
import { CURRENT_COLORS, current } from "./current";
import type { Grid } from "./geometry";
import { partAt, patchesOf } from "./under";
import type { Patch } from "./under";
import { SIDE, drawPattern, hasItsNumbers, isChanging } from "./pattern";
import type { PatternDrawn } from "./pattern";
import { WINDOW_BOX_COLORS, windowBox } from "./window-box";

export type { Grid } from "./geometry";
export type { Patch, PatternDrawn };
export {
  SIDE,
  current,
  drawPattern,
  hasItsNumbers,
  isChanging,
  partAt,
  patchesOf,
  windowBox,
};

export interface ReadyLook {
  /** What it puts on a grid: its things, and the board that is solved and the one it ends with. */
  readonly draw: (grid: Grid) => Strip;
  /** The colors each comes in, by name, the usual ones first. All its things count into one list. */
  readonly colors: Readonly<Record<string, Colors>>;
}
/** Every look there is, by the name a puzzle keeps. A name is for good: puzzles that are not published have it. */
export const LOOKS: Readonly<Record<string, ReadyLook>> = {
  "window-box": { draw: windowBox, colors: WINDOW_BOX_COLORS },
  current: { draw: current, colors: CURRENT_COLORS },
};
