// Whether there is a grid to speak of, asked by the Theme step and by Fill beside it.
import type { PuzzleNumbers } from "../contracts";

/** Nobody has made the grid yet: no letters, and fewer than one black square in twenty. */
export const noGridYet = ({
  blackSquares,
  openSquares,
  filledSquares,
}: PuzzleNumbers): boolean =>
  filledSquares === 0 && blackSquares * 20 < openSquares + blackSquares;
