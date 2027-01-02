// The checks and the numbering both readers share.
import { numberGrid } from "@crossy/engine";
import type { Structure } from "@crossy/engine";
import { asciiUppercase } from "@crossy/protocol";
import { fromAnswer, refusal } from "./file";
import type { FileRefusal, FileSquare } from "./file";

export const checkSides = (
  rows: number,
  cols: number,
  maxSide: number,
): FileRefusal | null =>
  rows > maxSide || cols > maxSide
    ? refusal(
        "OVERSIZE_GRID",
        `grid ${rows}x${cols} exceeds the ${maxSide}x${maxSide} cap in some dimension`,
      )
    : null;

/**
 * Whether what stands where the answers belong is a filler: an X in every square, which is how a file is
 * sent round without its answers. A square or three of X could be a puzzle.
 */
export function holdsNoAnswers(squares: readonly FileSquare[]): boolean {
  const open = squares.filter((square) => square.kind === "open");
  return (
    open.length > 3 &&
    open.every(({ answers: [first] }) => {
      return first !== undefined && asciiUppercase(fromAnswer(first)) === "X";
    })
  );
}

/** Whether there are squares to fill and none has an answer. */
export function isUnanswered(squares: readonly FileSquare[]): boolean {
  const open = squares.filter((square) => square.kind === "open");
  return open.length > 0 && open.every(({ answers }) => answers.length === 0);
}

/** The entries of the grid and their numbers, from where its squares are open and its bars alone. */
export function entriesOf(
  rows: number,
  cols: number,
  squares: readonly FileSquare[],
): Structure {
  const blocks = new Set<number>();
  const voids = new Set<number>();
  const bars = new Map<number, 1 | 2 | 3>();
  squares.forEach((square, i) => {
    if (square.kind === "block") blocks.add(i);
    else if (square.kind === "void") voids.add(i);
    else if (square.barRight || square.barBelow)
      bars.set(
        i,
        ((square.barRight ? 1 : 0) + (square.barBelow ? 2 : 0)) as 1 | 2 | 3,
      );
  });
  return numberGrid({ rows, cols, blocks, voids, bars });
}
