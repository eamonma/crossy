// What clearing some squares takes out, worked out before it happens, so the grid can fade those
// letters and the bar can name the crossing entries that would lose one.
import { lockedSquares } from "../board";
import type { EntryView, PuzzleView } from "../contracts";

export interface Clearing {
  /** Squares whose letters go. */
  readonly losing: readonly number[];
  /** Those of them that are suggestions. */
  readonly suggested: readonly number[];
  /** Letters that stay because they are locked. */
  readonly locked: readonly number[];
  /** Filled entries that reach outside the squares and would lose a letter. */
  readonly crossing: readonly EntryView[];
  /** `losing`, without the letters those entries use. */
  readonly sparing: readonly number[];
}

export function clearing(
  { slices, entries }: Pick<PuzzleView, "slices" | "entries">,
  squares: readonly number[],
): Clearing {
  const { letters, suggested } = slices;
  const isLocked = lockedSquares(slices);
  const inside = new Set(squares);
  const lettered = squares.filter((square) => letters.has(square));
  const losing = lettered.filter((square) => !isLocked.has(square));
  const goes = new Set(losing);
  const crossing = entries.filter(
    (entry) =>
      entry.letters !== null &&
      entry.squares.some((square) => goes.has(square)) &&
      entry.squares.some((square) => !inside.has(square)),
  );
  const used = new Set(crossing.flatMap((entry) => entry.squares));
  return {
    losing,
    suggested: losing.filter((square) => suggested.has(square)),
    locked: lettered.filter((square) => isLocked.has(square)),
    crossing,
    sparing: losing.filter((square) => !used.has(square)),
  };
}
