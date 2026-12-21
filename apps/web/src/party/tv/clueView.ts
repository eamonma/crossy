// The open clues as a clue view (owner ruling 2026-12-20: "the clue view sans the board"): each
// open clue carries its own row of squares, one per cell of its answer, with the room's fill as it
// stands. A square says what the TV's board says about its cell where it matters at a glance: the
// letter, graphite for a pencil letter (D33), the check's wrong mark, and the lit square of a
// person on that word, which goes out when they rest, as it does on the board.
//
// The fit: the squares are one size across the screen, a step of the clue's type, so a 3-letter
// and a 21-letter answer read as slices of the same board, their lengths true to each other. The
// longest open answer decides how small that step may get and so how many columns the screen can
// hold; the type then shrinks toward the TV's floor until every clue stands whole, and only at the
// floor do the clues page (OpenClueList.tsx). Pure.
//
// INV-6: a square reads only the fill, the pencil and the check marks the store already holds.
// Nothing here sees an answer.
import type { Clue } from "../../domain/types";
import type { LitClue } from "./roll";
import type { NewestWord } from "./words";

/** One square of a clue's row, as the TV's board would draw its cell. */
export interface ClueSquare {
  readonly cell: number;
  /** The letter standing in the cell, from whichever word put it there; null when empty. */
  readonly letter: string | null;
  /** A pencil letter (D33): drawn in graphite. Never true on an empty square. */
  readonly pencil: boolean;
  /** A room check flagged the cell and the mark still stands. */
  readonly wrong: boolean;
  /** Who stands on this square now, for the lit square in their colour; null for nobody. */
  readonly who: string | null;
}

/** The marks the board carries over its fill. */
export interface SquareMarks {
  readonly pencil: ReadonlySet<number>;
  readonly wrong: ReadonlySet<number>;
}

export function clueSquares(
  clue: Pick<Clue, "cells">,
  fills: ReadonlyMap<number, string>,
  marks: SquareMarks,
  seats: ReadonlyMap<number, string>,
): ClueSquare[] {
  return clue.cells.map((cell) => {
    const letter = fills.get(cell) ?? null;
    return {
      cell,
      letter,
      pencil: letter !== null && marks.pencil.has(cell),
      wrong: marks.wrong.has(cell),
      who: seats.get(cell) ?? null,
    };
  });
}

/**
 * Where the people on a lit clue stand in it, square to person. A person counts here only when
 * this clue is their word (a crossing word through the same square is another clue's), and only
 * while they are awake: a resting person's square goes out, as their lit square does on the board.
 * Two on one square: the newest on the clue holds it (`lit.people` is newest first).
 */
export function seatsOn(
  lit: LitClue | undefined,
  words: readonly NewestWord[],
  resting: ReadonlySet<string>,
): Map<number, string> {
  const seats = new Map<number, string>();
  if (lit === undefined) return seats;
  const cells = lit.clue.cells;
  for (const p of lit.people) {
    if (resting.has(p.userId)) continue;
    const w = words.find((x) => x.userId === p.userId);
    if (w === undefined) continue;
    const same =
      w.cells.length === cells.length &&
      w.cells.every((c, i) => c === cells[i]);
    if (!same || seats.has(w.cell)) continue;
    seats.set(w.cell, p.userId);
  }
  return seats;
}

/** Type sizes tried for the clues, largest first, down to the TV's floor (units). The top steps
 * are for the last few clues of a game: few, so they stand large. */
export const CLUE_SIZES = [4.2, 3.6, 3.2, 2.8, 2.6, 2.4, 2.25] as const;
/** The TV's floor for clue type (units). */
const FLOOR = 2.25;
/** A square's side per unit of the clue's type, when the answers leave it room. */
export const SQUARE_PER_TYPE = 1.2;
/** A letter's size per unit of its square (the board's 24 in 36, a touch larger for the sofa). */
export const LETTER_PER_SQUARE = 0.7;
/** The smallest square: its letter at the TV's 1.4-unit floor for anything that matters. */
export const SQUARE_MIN = 2;
/** The most columns the view sets. */
export const COLS_MAX = 3;
/** The gap between columns (units). */
export const COL_GAP = 3;
/** The gutter's fixed part, in ems of the clue's type: 0.35em of padding before the number and a
 * 0.35em gap after it (tv.css `.tv-open-clue`). */
export const GUTTER_EM = 0.7;
/** One digit of the number, in ems of the clue's type: a tabular figure about 0.6em wide, set at
 * 0.85em. */
const DIGIT_EM = 0.51;
/** Room a lit row's outline takes past its last square (units), so the outline is never clipped. */
export const ROW_SLACK = 0.6;

/** The number column's width in ems: as wide as the screen's widest clue number, two digits at
 * least, so the text and its squares stand on one edge down every column. */
export function numberEm(maxNumber: number): number {
  return (
    Math.max(2, String(Math.max(0, Math.floor(maxNumber))).length) * DIGIT_EM
  );
}

/** The whole hanging gutter before the text and its squares, in ems of the clue's type. */
export function gutterEm(maxNumber: number): number {
  return GUTTER_EM + numberEm(maxNumber);
}

/**
 * The squares' side at type `size` in `cols` columns across `width` units, for an answer of
 * `longest` letters under clue numbers up to `maxNumber`: a step of the type, or as large as lets
 * the longest row and its outline fit the column. Null when that would take a square under the
 * floor: then this many columns cannot be set.
 */
export function squareSide(
  size: number,
  cols: number,
  width: number,
  longest: number,
  maxNumber = 99,
): number | null {
  const col = (width - COL_GAP * (cols - 1)) / cols;
  const room =
    (col - gutterEm(maxNumber) * size - ROW_SLACK) / Math.max(1, longest);
  const side = Math.min(size * SQUARE_PER_TYPE, room);
  return side >= SQUARE_MIN ? side : null;
}

export interface ClueFit {
  /** The clue's type (units). */
  readonly size: number;
  readonly cols: number;
  /** The squares' side (units). */
  readonly square: number;
}

/**
 * The fits to try in order: the largest type first and, at each size, the fewest columns first,
 * so the last clues of a game stand large in one calm column. The last rung is the floor with the
 * most columns its answers allow: where the clues page when nothing fits whole.
 */
export function fitLadder(
  width: number,
  longest: number,
  maxNumber = 99,
): ClueFit[] {
  const ladder: ClueFit[] = [];
  for (const size of CLUE_SIZES)
    for (let cols = 1; cols <= COLS_MAX; cols += 1) {
      const square = squareSide(size, cols, width, longest, maxNumber);
      if (square !== null) ladder.push({ size, cols, square });
    }
  // No answer is too long for one column of the frame, but a room's width is the caller's.
  if (ladder.length === 0)
    ladder.push({ size: FLOOR, cols: 1, square: SQUARE_MIN });
  return ladder;
}
