// The comparator: does a filled value satisfy a cell's solution (DESIGN §5, PROTOCOL
// §10, D12)? A value passes if, comparing ASCII case-insensitively, it equals the full
// solution string or the solution's first character. First-char acceptance is the
// puzzle format's own rebus convention. Server-only in production (it needs the
// solution), but the code is pure and the vectors pin it here.

//
// A cell, or a group of cells, may be right in more than one way (PROTOCOL §10, "Either"). What is right
// of a whole Solution is asked of the functions below, and nowhere worked out again.

import { asciiUpper } from "./casing";
import type { EitherGroup, Solution } from "./types";

export function matches(solution: string, value: string): boolean {
  const s = asciiUpper(solution);
  const v = asciiUpper(value);
  // An empty value satisfies neither branch: a non-empty solution's first character is
  // non-empty, so this returns false without a special case.
  return v === s || v === s.charAt(0);
}

/**
 * Is the value the whole solution, ASCII case-insensitively? On a one-character solution this
 * is `matches`. On a rebus it leaves out the first letter alone, which `matches` accepts.
 * Credit reads it (first-correct.ts); acceptance never does.
 */
export function isWholeAnswer(solution: string, value: string): boolean {
  return asciiUpper(value) === asciiUpper(solution);
}

/** What stands in a cell, or null for nothing. */
export type ValueAt = (cell: number) => string | null;

const NO_GROUPS: readonly EitherGroup[] = [];
const passes = (expected: string, value: string | null): boolean =>
  value !== null && matches(expected, value);

/** One value in one cell, by itself. */
export interface Judge {
  /** Is the value right in some way? */
  readonly accepts: (cell: number, value: string) => boolean;
  /** Is it the whole answer of some way? */
  readonly isWhole: (cell: number, value: string) => boolean;
}

/**
 * Judge single values, as whoever reads the log of a game does. A cell of a group is judged by itself: a
 * value that is right there in some way is right, whatever stands in the rest of the group.
 */
export function judge(solution: Solution): Judge {
  const answers = new Map<number, readonly string[]>();
  for (const [cell, answer] of solution) answers.set(cell, [answer]);
  for (const { cells, ways } of solution.either ?? NO_GROUPS)
    cells.forEach((cell, i) =>
      answers.set(
        cell,
        ways.map((way) => way[i]!),
      ),
    );
  const some =
    (test: (answer: string, value: string) => boolean) =>
    (cell: number, value: string): boolean =>
      (answers.get(cell) ?? []).some((answer) => test(answer, value));
  return { accepts: some(matches), isWhole: some(isWholeAnswer) };
}

/** The cells of a group that keep it from its nearest way: the fewest, and the first way's on a tie. */
function wrongInGroup(
  { cells, ways }: EitherGroup,
  valueAt: ValueAt,
): readonly number[] {
  // The first way comes first, so only fewer still takes its place.
  let fewest = cells;
  for (const way of ways) {
    const wrong = cells.filter((cell, i) => !passes(way[i]!, valueAt(cell)));
    if (wrong.length === 0) return wrong;
    if (wrong.length < fewest.length) fewest = wrong;
  }
  return fewest;
}

/**
 * Every wrong cell of a board, ascending (PROTOCOL §6), an empty one among them. None is a board that is
 * right. In a group that is of no one way, the wrong cells are the fewest that would make some way right.
 */
export function wrongCells(solution: Solution, valueAt: ValueAt): number[] {
  const groups = solution.either ?? NO_GROUPS;
  const grouped = new Set(groups.flatMap((group) => group.cells));
  const wrong = groups.flatMap((group) => wrongInGroup(group, valueAt));
  for (const [cell, expected] of solution)
    if (!grouped.has(cell) && !passes(expected, valueAt(cell)))
      wrong.push(cell);
  return wrong.sort((a, b) => a - b);
}

/**
 * Are these cells right together? A group counts by those of its cells that are among them: some one way has
 * to have them all.
 */
export function fitsTogether(
  solution: Solution,
  cells: readonly number[],
  valueAt: ValueAt,
): boolean {
  const asked = new Set(cells);
  for (const { cells: grouped, ways } of solution.either ?? NO_GROUPS) {
    const here = grouped.flatMap((cell, i) => (asked.delete(cell) ? [i] : []));
    const fits = ways.some((way) =>
      here.every((i) => passes(way[i]!, valueAt(grouped[i]!))),
    );
    if (!fits) return false;
  }
  for (const cell of asked) {
    const expected = solution.get(cell);
    if (expected === undefined || !passes(expected, valueAt(cell)))
      return false;
  }
  return true;
}
