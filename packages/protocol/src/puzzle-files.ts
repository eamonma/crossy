// What the answer to `POST /puzzles` says about a puzzle file beyond the puzzle (PROTOCOL.md section 12,
// "Puzzle files"). Both lists are open on the wire: a client says something for a name it does not know.

import { PICTURE_MAX_BYTES, PICTURE_PLACES } from "./art";

/** What a file had that the puzzle does not, in the order the answer lists them. */
export const LEFT_OUT = [
  "letters",
  "shades",
  "areas",
  "marks",
  "gaps",
  "numbers",
  "pictures",
  "sounds",
  "explanations",
  "difficulty",
  "words",
] as const;
export type LeftOut = (typeof LEFT_OUT)[number];

/** The kinds of puzzle a file can hold that are no crossword Crossy can play. */
export const OTHER_KINDS = [
  "sudoku",
  "wordsearch",
  "acrostic",
  "arrowword",
  "other",
] as const;
export type OtherKind = (typeof OTHER_KINDS)[number];

/** The largest file that is read, and the largest body `POST /puzzles` takes, its pictures not counted. */
export const PUZZLE_FILE_MAX_BYTES = 1 << 20;
export const PUZZLE_BODY_MAX_BYTES = 2 << 20;
/** The same with one picture for each place it can go, in base64. */
export const PUZZLE_AND_PICTURES_MAX_BYTES =
  PUZZLE_BODY_MAX_BYTES +
  PICTURE_PLACES.length * 4 * Math.ceil(PICTURE_MAX_BYTES / 3);
