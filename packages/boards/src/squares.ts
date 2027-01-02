// When each square is reached, for everything that comes over the squares and for the letters in a list.
import type { Way } from "@crossy/protocol/boards";
import { clamp, gentle, settle } from "./numbers";

export interface GridSize {
  readonly cols: number;
  readonly rows: number;
}

/** How much of the time one square takes. */
export const EACH = 0.28;

/** Looks like chance and is a rule: whole numbers of 32 bits, so that every platform has the same. */
function scattered(column: number, row: number): number {
  let n = ((row + 128) * 256 + column + 128) >>> 0;
  for (let twice = 0; twice < 2; twice += 1)
    n = Math.imul(n ^ (n >>> 16), 73244475) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

/** How late the turn of one square comes, from 0 for the first to 1. */
export function lateAt(
  { cols, rows }: GridSize,
  column: number,
  row: number,
  way: Exclude<Way, "once">,
): number {
  const x = cols > 1 ? clamp(column / (cols - 1)) : 0.5;
  const y = rows > 1 ? clamp(row / (rows - 1)) : 0.5;
  switch (way) {
    case "top":
      return 0.86 * y + 0.14 * x;
    case "foot":
      return 0.86 * (1 - y) + 0.14 * x;
    case "left":
      return 0.86 * x + 0.14 * y;
    case "right":
      return 0.86 * (1 - x) + 0.14 * y;
    case "centre":
      return Math.hypot(x - 0.5, y - 0.5) / Math.SQRT1_2;
    case "scatter":
      return scattered(column, row);
  }
}

/** How much of one square has come when the whole is `p` of the way. */
export const squareAt = (
  grid: GridSize,
  column: number,
  row: number,
  way: Way,
  p: number,
): number =>
  way === "once"
    ? gentle(clamp(p))
    : settle(clamp((p - lateAt(grid, column, row, way) * (1 - EACH)) / EACH));

/** The same for a square in a list: in its turn, unless a way is said. */
export const listedAt = (
  grid: GridSize,
  cells: readonly number[],
  i: number,
  way: Way | undefined,
  p: number,
): number =>
  way === undefined
    ? settle(clamp(p * cells.length - i))
    : squareAt(
        grid,
        cells[i]! % grid.cols,
        Math.floor(cells[i]! / grid.cols),
        way,
        p,
      );
