// Writing an ipuz file (https://libipuz.org/ipuz-spec.html). Everything a PuzzleFile holds has a field of the
// format's own, but for what one program says for itself. That goes in a field named in the program's domain,
// with the fields it goes with: a program that changes one of those and does not know ours takes ours out (the
// specification, "Extensions"). What was kept of another ipuz file goes back where it was, and never in the
// place of something that is said here.
import { escapeText } from "./clueRuns";
import { fromAnswer } from "./file";
import type {
  FileEntry,
  FileKept,
  FileOpenSquare,
  FileSquare,
  PuzzleFile,
} from "./file";
import { CROSSWORD, HELD, isExtension, VERSION } from "./ipuzFormat";
import { isObject } from "./ipuzJson";
import type { Json } from "./ipuzJson";

const BLOCK = "#";
const NOTHING: FileKept = { fields: {}, squares: new Map(), headings: {} };

const hasAny = (fields: Json): boolean => Object.keys(fields).length > 0;

/** A `YYYY-MM-DD` day as the format has one. */
const usDay = (day: string): string =>
  day.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2/$3/$1");

const html = (text: string): string =>
  escapeText(text).replaceAll("\n", "<br/>");

/** A square's answer as the format has it: a list where the square is right with each of several. */
function answerIn({
  answers: [first, ...others],
}: FileOpenSquare): string | string[] | undefined {
  if (first === undefined) return undefined;
  return others.length === 0
    ? fromAnswer(first)
    : [first, ...others].map(fromAnswer);
}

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

/** A square of the grid, with what else the file it came from said of the square. */
function cellOf(
  square: Exclude<FileSquare, { readonly kind: "void" }>,
  label: string | number,
  kept: unknown,
): unknown {
  const { style: keptStyle, ...others } = isObject(kept) ? kept : {};
  const open = square.kind === "open" ? square : null;
  const style: Json = {
    ...(open !== null && styleOf(open)),
    ...(isObject(keptStyle) && keptStyle),
  };
  // Another shape is where a circle would be, and goes with it.
  if (!open?.circle) delete style["shapebg"];
  const [first] = open?.answers ?? [];
  const more = {
    ...others,
    ...(hasAny(style) && { style }),
    ...(open?.given && first !== undefined && { value: fromAnswer(first) }),
  };
  return hasAny(more) ? { ...more, cell: label } : label;
}

/** A clue is a pair, which every program reads, unless there is more to say of it. */
function clueOf({
  number,
  clue,
  enumeration,
  answer,
  explanation,
  kept,
}: FileEntry): unknown {
  const more = {
    ...kept,
    ...(enumeration !== undefined && { enumeration }),
    ...(answer !== undefined && { answer: fromAnswer(answer) }),
    ...(explanation !== undefined && {
      explanation: html(fromAnswer(explanation)),
    }),
  };
  return hasAny(more) ? { ...more, number, clue } : [number, clue];
}

/** The fields of the file, by name. */
export function ipuzFields(file: PuzzleFile): Json {
  const { rows, cols, squares, kept = NOTHING, extensions = {} } = file;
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
    (one) =>
      one.kind === "open" &&
      one.answers.some((answer) => fromAnswer(answer) === "0"),
  );
  const empty = hasZero ? "-" : 0;
  const text = (name: string, value: string | null): Json =>
    value === null ? {} : { [name]: html(value) };
  const list = (
    name: string,
    called: string | undefined,
    entries: readonly FileEntry[],
  ): Json => ({
    [called === undefined ? name : `${name}:${called}`]: entries.map(clueOf),
  });
  const programs = Object.entries(extensions).filter(([name]) =>
    isExtension(name),
  );
  const { kind, ...others } = Object.fromEntries(
    Object.entries(kept.fields).filter(
      ([name]) => !HELD.has(name) && !isExtension(name),
    ),
  );
  return {
    version: VERSION,
    kind: kind ?? [CROSSWORD],
    ...text("title", file.title),
    ...text("author", file.author),
    ...text("editor", file.editor),
    ...text("publisher", file.publisher),
    ...(file.date !== null && { date: usDay(file.date) }),
    // Plain, where the lines around it may have markup.
    ...(file.copyright !== null && { copyright: file.copyright }),
    ...text("notes", file.note),
    ...others,
    dimensions: { width: cols, height: rows },
    ...(hasZero && { empty }),
    ...(file.showsEnumerations && { showenumerations: true }),
    puzzle: inRows((square, i): unknown =>
      square.kind === "void"
        ? null
        : cellOf(
            square,
            square.kind === "block" ? BLOCK : (numbers.get(i) ?? empty),
            kept.squares.get(i)?.["cell"],
          ),
    ),
    solution: inRows((square, i): unknown => {
      if (square.kind === "void") return null;
      const value =
        square.kind === "block" ? BLOCK : (answerIn(square) ?? empty);
      const more = kept.squares.get(i)?.["solution"];
      return isObject(more) ? { ...more, value } : value;
    }),
    clues: {
      ...list("Across", kept.headings.across, file.across),
      ...list("Down", kept.headings.down, file.down),
    },
    ...(programs.length > 0 && {
      volatile: Object.fromEntries(
        programs.map(([name, { goesWith }]) => [name, goesWith]),
      ),
      ...Object.fromEntries(programs.map(([name, { value }]) => [name, value])),
    }),
  };
}

export const writeIpuz = (file: PuzzleFile): string =>
  JSON.stringify(ipuzFields(file));
