// SVG path data for marks that take many squares at once (design/studio/GRID.md section 6): one
// path for a wash, for the hairlines, for an area's edge, whatever the grid's size. Pure: strings
// out, no DOM and no React.
import { colOf, rowOf, UNIT, xOf, yOf } from "./units";
import type { Shape } from "./units";

/** A straight run of squares along one axis: an entry, for drawing. */
export interface Run {
  readonly direction: "across" | "down";
  readonly squares: readonly number[];
}

const NONE: ReadonlySet<number> = new Set();

/** One closed square each: the fill of any set of squares. */
export function squaresPath(shape: Shape, squares: Iterable<number>): string {
  let d = "";
  for (const square of squares)
    d += `M${xOf(shape, square)} ${yOf(shape, square)}h${UNIT}v${UNIT}h${-UNIT}Z`;
  return d;
}

/** The edge of a set of squares taken together: a side is drawn only where the square across it is
 * outside the set. */
export function outlinePath(shape: Shape, squares: Iterable<number>): string {
  const set = new Set(squares);
  let d = "";
  for (const square of set) {
    const col = colOf(shape, square);
    const row = rowOf(shape, square);
    const x = col * UNIT;
    const y = row * UNIT;
    if (row === 0 || !set.has(square - shape.cols)) d += `M${x} ${y}h${UNIT}`;
    if (row === shape.rows - 1 || !set.has(square + shape.cols))
      d += `M${x} ${y + UNIT}h${UNIT}`;
    if (col === 0 || !set.has(square - 1)) d += `M${x} ${y}v${UNIT}`;
    if (col === shape.cols - 1 || !set.has(square + 1))
      d += `M${x + UNIT} ${y}v${UNIT}`;
  }
  return d;
}

/** The hairlines that have an open square on both sides. */
export function linesBetween({
  cols,
  rows,
  blocks,
}: Shape & { readonly blocks: ReadonlySet<number> }): string {
  const open = (square: number): boolean => !blocks.has(square);
  let d = "";
  for (let square = 0; square < cols * rows; square++) {
    if (!open(square)) continue;
    const [x, y] = [xOf({ cols }, square), yOf({ cols }, square)];
    if (colOf({ cols }, square) < cols - 1 && open(square + 1))
      d += `M${x + UNIT} ${y}v${UNIT}`;
    if (square + cols < cols * rows && open(square + cols))
      d += `M${x} ${y + UNIT}h${UNIT}`;
  }
  return d;
}

/** Every hairline between squares and round the grid. A void is not part of the grid, so a line with
 * a void or the edge on both sides is not drawn. */
export function rulesPath(
  shape: Shape,
  voids: ReadonlySet<number> = NONE,
): string {
  const { cols, rows } = shape;
  const inGrid = (col: number, row: number) =>
    col >= 0 &&
    row >= 0 &&
    col < cols &&
    row < rows &&
    !voids.has(row * cols + col);
  let d = "";
  for (let c = 0; c <= cols; c++)
    for (const [from, to] of runsOf(
      rows,
      (r) => inGrid(c - 1, r) || inGrid(c, r),
    ))
      d += `M${c * UNIT} ${from * UNIT}V${to * UNIT}`;
  for (let r = 0; r <= rows; r++)
    for (const [from, to] of runsOf(
      cols,
      (c) => inGrid(c, r - 1) || inGrid(c, r),
    ))
      d += `M${from * UNIT} ${r * UNIT}H${to * UNIT}`;
  return d;
}

/** The unbroken stretches of 0 to `length` where `on` holds, each as [start, end past the last]. */
function runsOf(
  length: number,
  on: (i: number) => boolean,
): [number, number][] {
  const runs: [number, number][] = [];
  let from: number | null = null;
  for (let i = 0; i <= length; i++) {
    const here = i < length && on(i);
    if (here && from === null) from = i;
    if (!here && from !== null) {
      runs.push([from, i]);
      from = null;
    }
  }
  return runs;
}

/** The bars of a barred grid: a square's right edge (1), its bottom edge (2), or both (3). */
export function barsPath(
  shape: Shape,
  bars: ReadonlyMap<number, 1 | 2 | 3>,
): string {
  let d = "";
  for (const [square, sides] of bars) {
    const x = xOf(shape, square);
    const y = yOf(shape, square);
    if (sides !== 2) d += `M${x + UNIT} ${y}v${UNIT}`;
    if (sides !== 1) d += `M${x} ${y + UNIT}h${UNIT}`;
  }
  return d;
}

/** Where a rail stands in its squares: close to the edge, and a down rail starts below the number. */
const RAIL = { end: 3, below: 34.2, beside: 1.8, top: 12 } as const;

/** A line along each entry: under an across one, beside a down one. */
export function railsPath(shape: Shape, entries: Iterable<Run>): string {
  let d = "";
  for (const { direction, squares } of entries) {
    const first = squares[0];
    const last = squares[squares.length - 1];
    if (first === undefined || last === undefined) continue;
    const x = xOf(shape, first);
    const y = yOf(shape, first);
    d +=
      direction === "across"
        ? `M${x + RAIL.end} ${y + RAIL.below}H${xOf(shape, last) + UNIT - RAIL.end}`
        : `M${x + RAIL.beside} ${y + RAIL.top}V${yOf(shape, last) + UNIT - RAIL.end}`;
  }
  return d;
}

/** The rectangle a straight run covers, first square to last. */
export function runRect(
  shape: Shape,
  first: number,
  last: number,
): { x: number; y: number; width: number; height: number } {
  const x = xOf(shape, first);
  const y = yOf(shape, first);
  return {
    x,
    y,
    width: xOf(shape, last) - x + UNIT,
    height: yOf(shape, last) - y + UNIT,
  };
}
