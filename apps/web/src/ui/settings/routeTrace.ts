// The Solving page's route trace, computed (design/settings/UX.md, "Solving"). The diagram is
// truth by construction: it runs the same engine typingAdvance the board runs, over a synthetic
// one-row grid, and the view draws whatever comes back. Nothing here knows what the prefs mean;
// if the navigation rules change, the diagram changes with them.
//
// The synthetic grid is one row: CROSS, a block, then a one-square second clue. The second
// across clue is the "Next clue" landing (the Tab cycle visits across clues in order before any
// down clue, so from CROSS it is the first clue with an empty square).
import { typingAdvance, type Grid } from "@crossy/engine";
import type { NavPrefs } from "../../input/prefs";

/** The word the diagram draws: its letters, the squares already filled, and where typing starts. */
export const ROUTE_WORD = {
  letters: "CROSS",
  prefilled: [1, 3] as readonly number[],
  start: 2,
} as const;

/** A square on the diagram: a word index (0 to 4), or the detached next-clue square. */
export type RouteSquare = number | "next";

/** One cursor move after a keystroke. `hop` stays in the word; `end` is the end-of-word move. */
export interface RouteStep {
  readonly from: number;
  readonly to: RouteSquare;
  readonly kind: "hop" | "end";
}

const WORD_LENGTH = ROUTE_WORD.letters.length;
/** CROSS (0 to 4), a block (5), the next clue's square (6). */
const NEXT_CLUE_CELL = WORD_LENGTH + 1;
const GRID: Grid = {
  cols: WORD_LENGTH + 2,
  rows: 1,
  blocks: new Set([WORD_LENGTH]),
};

/** A safety bound on keystrokes; the real route is at most one per square plus the end move. */
const MAX_KEYSTROKES = WORD_LENGTH + 1;

/**
 * Type from the start square until the cursor stops moving forward through the word, recording
 * each move. A forward move within the word is a hop; the first move that is not (back to a
 * blank, onto the last square again, or out to the next clue) is the end-of-word move, and the
 * trace stops there.
 */
export function routeTrace(prefs: NavPrefs): RouteStep[] {
  const filled = new Set<number>(ROUTE_WORD.prefilled);
  const steps: RouteStep[] = [];
  let cursor: number = ROUTE_WORD.start;
  for (let i = 0; i < MAX_KEYSTROKES; i += 1) {
    // Skip off steps onto the prefilled S, so that keystroke is an overwrite; pass it as one.
    const hadLetter = filled.has(cursor);
    filled.add(cursor);
    const { cell } = typingAdvance(
      GRID,
      "across",
      cursor,
      filled,
      hadLetter,
      prefs,
    );
    if (cell > cursor && cell < WORD_LENGTH) {
      steps.push({ from: cursor, to: cell, kind: "hop" });
      cursor = cell;
      continue;
    }
    steps.push({ from: cursor, to: squareOf(cell), kind: "end" });
    break;
  }
  return steps;
}

/** The diagram at a playback position: how many moves are drawn, where the cursor sits, and
 *  which word squares the person has typed so far (the prefilled R and S are not typed). */
export interface TraceFrame {
  readonly moves: number;
  readonly cursor: RouteSquare;
  readonly typed: readonly number[];
}

/**
 * The frame after `at` keystrokes, or the finished diagram when `at` is null (at rest). Each
 * keystroke types the square the cursor leaves and draws the move it makes.
 */
export function traceFrame(
  steps: readonly RouteStep[],
  at: number | null,
): TraceFrame {
  const moves = at === null ? steps.length : Math.min(at, steps.length);
  const drawn = steps.slice(0, moves);
  const last = drawn[drawn.length - 1];
  return {
    moves,
    cursor: last === undefined ? ROUTE_WORD.start : last.to,
    typed: drawn.map((s) => s.from),
  };
}

function squareOf(cell: number): RouteSquare {
  return cell === NEXT_CLUE_CELL ? "next" : cell;
}
