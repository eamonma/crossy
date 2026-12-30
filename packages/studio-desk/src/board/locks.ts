// Which locks stop a change. The document's rules refuse it (packages/studio); this says where to
// look, for the grid and for the words that tell the maker why.
import type { GridSlices } from "../contracts";

/** Every locked square, whether its entry is locked or it stands alone. */
export const lockedSquares = ({
  lockedEntries,
  loneLocks,
}: Pick<GridSlices, "lockedEntries" | "loneLocks">): ReadonlySet<number> =>
  new Set([...loneLocks, ...lockedEntries.flatMap(({ squares }) => squares)]);

/** The locked squares that keep black squares out of these, their own or a partner's: a black square
 * and its partners go in together or not at all. */
export function locksInTheWay(
  slices: GridSlices,
  squares: readonly number[],
): ReadonlySet<number> {
  const locked = lockedSquares(slices);
  return new Set(
    squares
      .flatMap((square) => [square, ...slices.partnersOf(square)])
      .filter((square) => locked.has(square)),
  );
}
