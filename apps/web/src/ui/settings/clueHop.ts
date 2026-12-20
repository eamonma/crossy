// The Solving page's clue hop, computed (design/settings/UX.md, "Solving"). Like the CROSS trace,
// the diagram is truth by construction: it runs the engine's tabTarget and backspaceTarget, the
// same functions the board runs, over a tiny grid, and the view draws whatever comes back.
// Nothing here knows what the prefs mean; if the rules change, the diagram changes with them.
//
// The grid is 4 by 3 with no blocks: three stacked across clues, the middle one the full word
// HOPS. The cursor starts on the first square. Next clue (Tab) runs until the cursor reaches the
// third clue, then Backspace runs once on its empty first square. Skip finished clues decides
// whether Next clue stops on HOPS; Backspace into previous word decides whether Backspace goes
// back to the end of HOPS (clearing the S) or stays put.
import { backspaceTarget, tabTarget, type Grid } from "@crossy/engine";
import type { NavPrefs } from "../../input/prefs";

/** The grid the diagram draws: its size, the full word, its squares, and where the cursor starts. */
export const HOP_GRID = {
  cols: 4,
  rows: 3,
  word: "HOPS",
  full: [4, 5, 6, 7] as readonly number[],
  start: 0,
} as const;

/** One cursor move. `tab` is Next clue; `backspace` is the one Backspace, which `clears` the
 *  square it lands on when that square held a letter. */
export type HopStep =
  | { readonly from: number; readonly to: number; readonly kind: "tab" }
  | {
      readonly from: number;
      readonly to: number;
      readonly kind: "backspace";
      readonly clears: number | null;
    };

const GRID: Grid = {
  cols: HOP_GRID.cols,
  rows: HOP_GRID.rows,
  blocks: new Set(),
};

/** The third clue's first square: Next clue runs until it lands there. */
const LAST_ROW_START = HOP_GRID.cols * (HOP_GRID.rows - 1);

/** A safety bound: one Next clue per clue in the cycle is more than the route ever takes. */
const MAX_TABS = HOP_GRID.rows + HOP_GRID.cols;

export function clueHop(prefs: NavPrefs): HopStep[] {
  const filled = new Set<number>(HOP_GRID.full);
  const steps: HopStep[] = [];
  let cursor: number = HOP_GRID.start;
  let direction: "across" | "down" = "across";
  for (let i = 0; i < MAX_TABS && cursor < LAST_ROW_START; i += 1) {
    const landing = tabTarget(
      GRID,
      direction,
      cursor,
      "forward",
      filled,
      prefs,
    );
    steps.push({ from: cursor, to: landing.cell, kind: "tab" });
    cursor = landing.cell;
    direction = landing.direction;
  }
  const back = backspaceTarget(GRID, direction, cursor, filled, prefs);
  steps.push({
    from: cursor,
    to: back.cell,
    kind: "backspace",
    clears: filled.has(back.cell) ? back.cell : null,
  });
  return steps;
}

/** The diagram at a playback position: how many moves are drawn, where the cursor sits, and
 *  which squares a drawn Backspace has cleared. */
export interface HopFrame {
  readonly moves: number;
  readonly cursor: number;
  readonly cleared: readonly number[];
}

/** The frame after `at` keystrokes, or the finished diagram when `at` is null (at rest). */
export function hopFrame(
  steps: readonly HopStep[],
  at: number | null,
): HopFrame {
  const moves = at === null ? steps.length : Math.min(at, steps.length);
  const drawn = steps.slice(0, moves);
  const last = drawn[drawn.length - 1];
  const cleared: number[] = [];
  for (const step of drawn)
    if (step.kind === "backspace" && step.clears !== null)
      cleared.push(step.clears);
  return {
    moves,
    cursor: last === undefined ? HOP_GRID.start : last.to,
    cleared,
  };
}
