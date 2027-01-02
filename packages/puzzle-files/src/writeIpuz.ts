// Writing an ipuz file (https://libipuz.org/ipuz-spec.html). Everything a PuzzleFile holds has a field of the
// format's own, but for what one program says for itself. That goes in a field named in the program's domain,
// with the fields it was made from: a program that changes one of those and does not know ours takes ours out
// (the specification, "Extensions").
import { escapeText } from "./clueRuns";
import { fromAnswer } from "./file";
import type { FileEntry, FileOpenSquare, FileSquare, PuzzleFile } from "./file";

type Json = Record<string, unknown>;
const BLOCK = "#";

/** A `YYYY-MM-DD` day as the format has one. */
const usDay = (day: string): string =>
  day.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2/$3/$1");

const html = (text: string): string =>
  escapeText(text).replaceAll("\n", "<br/>");

const answerIn = ({ answers: [first] }: FileOpenSquare): string | undefined =>
  first === undefined ? undefined : fromAnswer(first);

function styleOf({ circle, shade, barRight, barBelow }: FileOpenSquare): Json {
  const barred = `${barRight ? "R" : ""}${barBelow ? "B" : ""}`;
  return {
    ...(circle && { shapebg: "circle" }),
    ...(shade === "highlight"
      ? { highlight: true }
      : shade !== undefined && { color: shade.replace(/^#/, "") }),
    ...(barred !== "" && { barred }),
  };
}

/** A clue is a pair, which every program reads, unless there is more to say of its answer. */
function clueOf({
  number,
  clue,
  enumeration,
  answer,
  explanation,
}: FileEntry): unknown {
  const more = {
    ...(enumeration !== undefined && { enumeration }),
    ...(answer !== undefined && { answer: fromAnswer(answer) }),
    ...(explanation !== undefined && {
      explanation: html(fromAnswer(explanation)),
    }),
  };
  return Object.keys(more).length === 0
    ? [number, clue]
    : { number, clue, ...more };
}

/** The fields an extension is taken out with, when any of them has changed. */
const MADE_FROM = "dimensions,puzzle,solution";

export function writeIpuz(file: PuzzleFile): string {
  const { rows, cols, squares, extensions = {} } = file;
  const inRows = <T>(of: (square: FileSquare, i: number) => T): T[][] =>
    Array.from({ length: rows }, (_, row) =>
      Array.from({ length: cols }, (_, col) =>
        of(squares[row * cols + col]!, row * cols + col),
      ),
    );
  const numbers = new Map(
    [...file.across, ...file.down].map((one) => [one.squares[0]!, one.number]),
  );
  // Zero is an empty square, unless somebody can type a zero here.
  const hasZero = squares.some(
    (one) => one.kind === "open" && answerIn(one) === "0",
  );
  const empty = hasZero ? "-" : 0;
  const text = (name: string, value: string | null): Json =>
    value === null ? {} : { [name]: html(value) };
  return JSON.stringify({
    version: "http://ipuz.org/v2",
    kind: ["http://ipuz.org/crossword#1"],
    ...text("title", file.title),
    ...text("author", file.author),
    ...text("editor", file.editor),
    ...text("publisher", file.publisher),
    ...(file.date !== null && { date: usDay(file.date) }),
    // Plain, where the lines above may have markup.
    ...(file.copyright !== null && { copyright: file.copyright }),
    ...text("notes", file.note),
    dimensions: { width: cols, height: rows },
    ...(hasZero && { empty }),
    ...(file.showsEnumerations && { showenumerations: true }),
    puzzle: inRows((square, i): unknown => {
      if (square.kind === "void") return null;
      if (square.kind === "block") return BLOCK;
      const cell = numbers.get(i) ?? empty;
      const style = styleOf(square);
      const more = {
        ...(Object.keys(style).length > 0 && { style }),
        ...(square.given && { value: answerIn(square) }),
      };
      return Object.keys(more).length === 0 ? cell : { cell, ...more };
    }),
    solution: inRows((square): unknown => {
      if (square.kind === "void") return null;
      return square.kind === "block" ? BLOCK : (answerIn(square) ?? empty);
    }),
    clues: {
      Across: file.across.map(clueOf),
      Down: file.down.map(clueOf),
    },
    ...(Object.keys(extensions).length > 0 && {
      volatile: Object.fromEntries(
        Object.keys(extensions).map((name) => [name, MADE_FROM]),
      ),
      ...extensions,
    }),
  });
}
