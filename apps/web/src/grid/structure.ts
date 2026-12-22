// STAND-IN: this is packages/engine/src/structure.ts, here until it reaches main.
// Which squares make an entry, and its number: standard crossword numbering from the grid
// pattern alone (vectors/v1/numbering). One definition for every board that draws numbers and
// for the Studio's document, so a puzzle cannot be numbered two ways. New engine code uses the
// constructors' words (square, entry); navigation.ts keeps its cell and word.

import type { Direction, Grid } from "@crossy/engine";

/** Everything that decides where entries run. A plain `Grid` is a pattern. */
export interface Pattern extends Grid {
  /** Squares that are not part of the grid. */
  readonly voids?: ReadonlySet<number>;
  /** A bar on a square's right edge (1), its bottom edge (2), or both (3). */
  readonly bars?: ReadonlyMap<number, 1 | 2 | 3>;
}

/** A numbered run of two or more squares, first to last. */
export interface Entry {
  readonly number: number;
  readonly direction: Direction;
  readonly squares: readonly number[];
}

export interface Structure {
  /** The number in each square that starts an entry. */
  readonly numbers: ReadonlyMap<number, number>;
  /** In number order. */
  readonly across: readonly Entry[];
  readonly down: readonly Entry[];
  /** The entry through a square on an axis; undefined for a black square or a one-square run. */
  entryAt(square: number, direction: Direction): Entry | undefined;
}

const BAR_RIGHT = 1;
const BAR_BELOW = 2;

/**
 * Number a pattern. Row by row, a square gets the next number when it starts an entry across or
 * down. A run ends at a black square, a void, a bar or the edge; a run of one square is not an
 * entry and has no number.
 */
export function numberGrid(pattern: Pattern): Structure {
  const { cols, rows, blocks, voids, bars } = pattern;
  const isOpen = (square: number): boolean =>
    !blocks.has(square) && voids?.has(square) !== true;
  const hasBar = (square: number, side: 1 | 2): boolean =>
    ((bars?.get(square) ?? 0) & side) !== 0;
  // Whether one entry holds a square and the next one along the axis.
  const runsRight = (square: number): boolean =>
    square % cols < cols - 1 &&
    isOpen(square) &&
    isOpen(square + 1) &&
    !hasBar(square, BAR_RIGHT);
  const runsDown = (square: number): boolean =>
    square < cols * (rows - 1) &&
    isOpen(square) &&
    isOpen(square + cols) &&
    !hasBar(square, BAR_BELOW);

  const numbers = new Map<number, number>();
  const entries = { across: [] as Entry[], down: [] as Entry[] };
  const through = {
    across: new Map<number, Entry>(),
    down: new Map<number, Entry>(),
  };
  const add = (
    direction: Direction,
    number: number,
    start: number,
    stride: number,
    runsOn: (square: number) => boolean,
  ): void => {
    const squares = [start];
    for (let square = start; runsOn(square); square += stride)
      squares.push(square + stride);
    const entry: Entry = { number, direction, squares };
    entries[direction].push(entry);
    for (const square of squares) through[direction].set(square, entry);
  };

  for (let square = 0; square < cols * rows; square += 1) {
    const startsAcross =
      runsRight(square) && !(square % cols > 0 && runsRight(square - 1));
    const startsDown =
      runsDown(square) && !(square >= cols && runsDown(square - cols));
    if (!startsAcross && !startsDown) continue;
    const number = numbers.size + 1;
    numbers.set(square, number);
    if (startsAcross) add("across", number, square, 1, runsRight);
    if (startsDown) add("down", number, square, cols, runsDown);
  }

  return {
    numbers,
    across: entries.across,
    down: entries.down,
    entryAt: (square, direction) => through[direction].get(square),
  };
}

/**
 * Every square in the rectangle between two corner squares, row by row, whichever corners they
 * are. Black squares are included: what an area does with them is the caller's rule.
 */
export function areaOf(
  shape: { readonly cols: number },
  anchor: number,
  focus: number,
): readonly number[] {
  const { cols } = shape;
  const left = Math.min(anchor % cols, focus % cols);
  const right = Math.max(anchor % cols, focus % cols);
  const top = Math.floor(Math.min(anchor, focus) / cols);
  const bottom = Math.floor(Math.max(anchor, focus) / cols);
  const squares: number[] = [];
  for (let row = top; row <= bottom; row += 1)
    for (let col = left; col <= right; col += 1) squares.push(row * cols + col);
  return squares;
}
