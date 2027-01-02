// Writing a .puz (Across Lite) file, whose layout is in puzFormat.ts.
//
// The format has no place for much that people put in a puzzle. `lostInPuz` says what a file would be without,
// so a maker can be told before there is one. Nothing is put in a section of our own: what every program does
// with a section it does not know is written down nowhere.
import { latin1 } from "./bytes";
import { parseClueRuns } from "./clueRuns";
import { fromAnswer } from "./file";
import type { Fields, FileOpenSquare, FileSquare, PuzzleFile } from "./file";
import { LOOK_FIELD } from "./ipuzFormat";
import {
  BLOCK,
  checksum,
  checksumsOf,
  CIRCLED,
  EMPTY,
  GIVEN,
  HEADER_LENGTH,
  MAGIC,
  MAGIC_AT,
} from "./puzFormat";

/** What a .puz file cannot say, in the order it is told. */
export const PUZ_LOSSES = [
  "look",
  "shades",
  "gaps",
  "rebuses",
  "marks",
  "ways",
  "areas",
  "styles",
  "pictures",
  "sounds",
  "explanations",
  "afterword",
  "editor",
  "date",
  "publisher",
  "difficulty",
] as const;
export type PuzLoss = (typeof PUZ_LOSSES)[number];
/** How many squares, clues or answers it is about. */
export type PuzLosses = ReadonlyMap<PuzLoss, number>;

const openOnes = (file: PuzzleFile): FileOpenSquare[] =>
  file.squares.filter((square) => square.kind === "open");

/** Whether a .puz file can hold the grid at all: with bars its numbers would be other ones. */
export const fitsPuz = (file: PuzzleFile): boolean =>
  !openOnes(file).some((square) => square.barRight || square.barBelow);

export function lostInPuz(file: PuzzleFile): PuzLosses {
  const entries = [...file.across, ...file.down];
  const { fields = {}, squares: kept = new Map<number, Fields>() } =
    file.kept ?? {};
  const has = (field: string): number => (fields[field] === undefined ? 0 : 1);
  const cluesWith = (field: string): number =>
    entries.filter((one) => one.kept?.[field] !== undefined).length;
  const counts: Record<PuzLoss, number> = {
    look: file.extensions?.[LOOK_FIELD] === undefined ? 0 : 1,
    shades: openOnes(file).filter(({ shade }) => shade !== undefined).length,
    gaps: file.squares.filter(({ kind }) => kind === "void").length,
    rebuses: rebusesOf(file.squares).length - MOST_REBUSES,
    marks: [...kept.values()].filter((one) => one["cell"] !== undefined).length,
    ways: openOnes(file).filter(({ answers }) => answers.length > 1).length,
    areas: has("zones"),
    styles: entries.filter((one) => parseClueRuns(one.clue).runs !== undefined)
      .length,
    pictures: cluesWith("image"),
    sounds: cluesWith("audio"),
    explanations: entries.filter((one) => one.explanation !== undefined).length,
    afterword: has("explanation"),
    editor: file.editor === null ? 0 : 1,
    date: file.date === null ? 0 : 1,
    publisher: file.publisher === null ? 0 : 1,
    difficulty: has("difficulty"),
  };
  return new Map(
    PUZ_LOSSES.flatMap((loss) =>
      counts[loss] > 0 ? [[loss, counts[loss]] as const] : [],
    ),
  );
}

/** The most answers the rebus table has room for: its keys have two digits. */
const MOST_REBUSES = 99;
/** A square's answer, without what would end its place in the rebus table or is no byte of its own. */
const answerIn = (square: FileSquare): string =>
  square.kind === "open" && square.answers[0] !== undefined
    ? fromAnswer(square.answers[0]).replace(/[^\x21-\x7e]|[;:]/g, "")
    : "";
/** The different answers of more than one letter. */
const rebusesOf = (squares: readonly FileSquare[]): string[] => [
  ...new Set(squares.map(answerIn).filter(({ length }) => length > 1)),
];

/**
 * Text as the version of the format that can hold it: Latin-1, which every program reads, or UTF-8 from
 * version 2. Latin-1's control characters are not for the first: programs disagree on what they are.
 */
function encoderFor(all: string): {
  readonly version: string;
  readonly encode: (text: string) => Uint8Array;
} {
  const isPlain = /^[\t\n\r\x20-\x7e\xa0-\xff]*$/.test(all);
  return isPlain
    ? { version: "1.3\0", encode: latin1 }
    : { version: "2.0\0", encode: (text) => new TextEncoder().encode(text) };
}

const concat = (parts: readonly Uint8Array[]): Uint8Array => {
  const whole = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
};
const u16Bytes = (n: number): Uint8Array => Uint8Array.of(n & 0xff, n >> 8);
const NUL = Uint8Array.of(0);
const section = (name: string, data: Uint8Array): Uint8Array =>
  concat([
    latin1(name),
    u16Bytes(data.length),
    u16Bytes(checksum(data)),
    data,
    NUL,
  ]);

/** The sections a grid needs: marks where there are any, and the answers of more than one letter. */
function sectionsOf(squares: readonly FileSquare[]): Uint8Array[] {
  const marks = Uint8Array.from(squares, (square) =>
    square.kind === "open"
      ? (square.circle ? CIRCLED : 0) | (square.given ? GIVEN : 0)
      : 0,
  );
  const table = rebusesOf(squares).slice(0, MOST_REBUSES);
  const keys = new Map(table.map((answer, key) => [answer, key]));
  return [
    ...(table.length > 0
      ? [
          section(
            "GRBS",
            Uint8Array.from(squares, (square) => {
              const key = keys.get(answerIn(square));
              return key === undefined ? 0 : key + 1;
            }),
          ),
          section(
            "RTBL",
            latin1(
              table
                .map((answer, key) => `${String(key).padStart(2)}:${answer};`)
                .join(""),
            ),
          ),
        ]
      : []),
    ...(marks.some((mark) => mark !== 0) ? [section("GEXT", marks)] : []),
  ];
}

/** The bytes of the file. The grid has to fit (`fitsPuz`). */
export function writePuz(file: PuzzleFile): Uint8Array {
  const { rows, cols, squares, across, down, showsEnumerations } = file;
  const grid = (of: (square: FileOpenSquare) => string): Uint8Array =>
    latin1(
      squares.map((one) => (one.kind === "open" ? of(one) : BLOCK)).join(""),
    );
  const firstLetter = (square: FileSquare): string =>
    answerIn(square).charAt(0) || EMPTY;
  const solution = grid(firstLetter);
  const player = grid((one) => (one.given ? firstLetter(one) : EMPTY));

  // A string ends at a NUL, so it holds none.
  const say = (text: string | null): string =>
    (text ?? "").replaceAll("\0", "");
  const clues = [...across, ...down]
    .sort((a, b) => a.number - b.number) // stable, so across stays before down
    .map(({ clue, enumeration }) => {
      const { text } = parseClueRuns(clue);
      // The length is part of the clue as it is printed, and has no place of its own.
      return say(
        showsEnumerations && enumeration !== undefined
          ? `${text} (${enumeration})`.trim()
          : text,
      );
    });
  const head = [file.title, file.author, file.copyright].map(say);
  const note = say(file.note);
  const { version, encode } = encoderFor([...head, ...clues, note].join(""));
  const text = {
    head: head.map(encode),
    clues: clues.map(encode),
    notepad: encode(note),
  };

  const counts = concat([
    Uint8Array.of(cols, rows),
    u16Bytes(clues.length),
    u16Bytes(0x0001), // an ordinary crossword
    u16Bytes(0x0000), // with its solution, not locked
  ]);
  const sums = checksumsOf({ counts, solution, player, text });
  const header = new Uint8Array(HEADER_LENGTH);
  header.set(u16Bytes(sums.file), 0x00);
  header.set(MAGIC, MAGIC_AT);
  header.set(u16Bytes(sums.counts), 0x0e);
  header.set(sums.masked, 0x10);
  header.set(latin1(version), 0x18);
  header.set(counts, 0x2c);
  return concat([
    header,
    solution,
    player,
    ...[...text.head, ...text.clues, text.notepad].flatMap((line) => [
      line,
      NUL,
    ]),
    ...sectionsOf(squares),
  ]);
}
