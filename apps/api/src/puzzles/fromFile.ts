// A person's own puzzle file as a puzzle a room plays (PROTOCOL.md section 12, "Puzzle files"). The bytes
// are read by packages/puzzle-files, which the Studio reads with too. What a room has room for, and what it
// leaves out, is said here.
import { LEFT_OUT } from "@crossy/protocol";
import type { LeftOut, ServerPuzzle } from "@crossy/protocol";
import { fromAnswer } from "@crossy/puzzle-files";
import type {
  FileEntry,
  FileRead,
  FileSquare,
  PuzzleFile,
  Room,
} from "@crossy/puzzle-files";
import { Answers } from "./answers";
import { buildRunClue, checkSolutionGrid, MAX_DIMENSION } from "./ingest";
import type { IngestResult, RunClue } from "./ingest";

function answersOf(squares: readonly FileSquare[]): Answers {
  const answers = new Answers();
  for (const square of squares)
    if (square.kind === "open") answers.square(square.answers.map(fromAnswer));
    else answers.block();
  return answers;
}

/** The checks that every translator runs, on a file. */
export const PLAYED: Room = {
  maxSide: MAX_DIMENSION,
  bars: false,
  emptySquares: false,
  refuses: (squares) => checkSolutionGrid(answersOf(squares).solution),
};

/** The squares a file says something of, in order. */
const placesOf = (
  { squares }: PuzzleFile,
  says: (square: FileSquare) => boolean,
): number[] => squares.flatMap((square, i) => (says(square) ? [i] : []));

function leftOutOf(file: PuzzleFile): readonly LeftOut[] {
  const { squares, across, down, beyond } = file;
  const left = new Set(beyond);
  if (squares.some((one) => one.kind === "open" && one.given))
    left.add("letters");
  if ([...across, ...down].some(({ explanation }) => explanation !== undefined))
    left.add("explanations");
  const shades = new Set<string>();
  for (const square of squares)
    if (square.kind === "void") left.add("gaps");
    else if (square.kind === "open" && square.shade !== undefined)
      shades.add(square.shade);
  if (shades.size > 1) left.add("shades");
  return LEFT_OUT.filter((one) => left.has(one));
}

export function toIngest(read: FileRead): IngestResult {
  if (!read.ok) return read;
  const { file } = read;
  const { rows, cols, showsEnumerations, title, author, note, copyright } =
    file;
  const answers = answersOf(file.squares);
  const { solution } = answers;
  const circles = placesOf(file, (one) => one.kind === "open" && !!one.circle);
  const shadedCircles = placesOf(
    file,
    (one) => one.kind === "open" && one.shade !== undefined,
  );
  const clueOf = (entry: FileEntry): RunClue =>
    buildRunClue(
      entry.number,
      showsEnumerations && entry.enumeration !== undefined
        ? `${entry.clue} (${entry.enumeration})`
        : entry.clue,
      entry.squares,
    );
  const puzzle: ServerPuzzle = {
    rows,
    cols,
    blocks: placesOf(file, ({ kind }) => kind !== "open"),
    circles,
    ...(shadedCircles.length > 0 && { shadedCircles }),
    clues: { across: file.across.map(clueOf), down: file.down.map(clueOf) },
    ...(note !== null && { note }),
    ...(copyright !== null && { copyright }),
    solution,
    ...answers.either,
  };
  return {
    ok: true,
    puzzle,
    features: {
      rebus: solution.some((s) => s !== null && s.length > 1),
      circles: circles.length > 0,
      shadedCircles: shadedCircles.length > 0,
    },
    title,
    author,
    printed: {
      date: file.date,
      number: null, // neither format has one
      publisher: file.publisher,
      editor: file.editor,
    },
    leftOut: leftOutOf(file),
  };
}
