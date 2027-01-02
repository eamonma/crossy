// Reading an ipuz file (https://libipuz.org/ipuz-spec.html). ipuz is JSON for many kinds of puzzle; this
// reads its crosswords, and says by name what else a file holds.
//
// The file is a stranger's: any field may be missing or of any type. A field that only decorates the
// puzzle and is not what it should be reads as not there.
//
// ipuz can say more than a PuzzleFile holds. What somebody solving the puzzle would have seen is named in
// `beyond`, so nothing is dropped without a word, and all of it is in `kept` as it was.
import { asciiUppercase, PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import type { LeftOut, OtherKind } from "@crossy/protocol";
import { calendarDay, isoDay } from "./day";
import type { Fields, FileExtension, FileRead, PuzzleFile, Room } from "./file";
import { checkSides, entriesOf, holdsNoAnswers, isUnanswered } from "./grid";
import { CROSSWORD, HELD, isExtension } from "./ipuzFormat";
import {
  asText,
  isObject,
  isPositiveInt,
  isSet,
  labelOf,
  others,
  readGrid,
  refuse,
  Refused,
} from "./ipuzJson";
import type { Json } from "./ipuzJson";
import { readName, wordsOf } from "./prose";
import { dealClues, readClueLists } from "./readIpuzClues";
import { readIpuzGrid } from "./readIpuzGrid";

/** The first version of the format was served as a call to a function of the page. */
const CALL = /^[\w$.]{1,64}\s*\(/;
const VERSION = /^https?:\/\/(?:www\.)?ipuz\.org\/v\d/;

/** A string that every later reader, the database included, can hold. */
const sound = (_key: string, value: unknown): unknown =>
  typeof value === "string"
    ? value.replaceAll("\u0000", "").replace(/\p{Surrogate}/gu, "\ufffd")
    : value;

function parseFile(whole: string): Json {
  if (
    whole.length > PUZZLE_FILE_MAX_BYTES ||
    new TextEncoder().encode(whole).length > PUZZLE_FILE_MAX_BYTES
  )
    return refuse("FILE_TOO_BIG", "the file exceeds the size cap");
  let text = whole.replace(/^\ufeff/, "").trim();
  const call = CALL.exec(text);
  if (call !== null) {
    const end = text.lastIndexOf(")");
    text = text.slice(call[0].length, end === -1 ? undefined : end);
  }
  let body: unknown;
  try {
    body = JSON.parse(text, sound);
  } catch {
    return whole.includes("ipuz.org/")
      ? refuse("FILE_DAMAGED", "the ipuz file is not whole JSON")
      : refuse("VALIDATION", "the document is not JSON");
  }
  if (!isObject(body) || !VERSION.test(asText(body["version"])))
    return refuse("VALIDATION", "not an ipuz file: no version");
  return body;
}

/** Every kind but these is named as `other`. The key is a part of the kind's address. */
const KINDS: readonly (readonly [part: string, kind: OtherKind])[] = [
  ["SUDOKU", "sudoku"],
  ["WORDSEARCH", "wordsearch"],
  ["ACROSTIC", "acrostic"],
  ["ARROWWORD", "arrowword"],
];

/** Refuse what is no crossword of black squares. A file that names no kind is taken for a crossword. */
function checkKind(file: Json): void {
  const kind = file["kind"];
  const kinds = (Array.isArray(kind) ? kind : [kind])
    .filter((one): one is string => typeof one === "string")
    .map(asciiUppercase);
  if (kinds.length === 0) return;
  const says = (part: string): boolean =>
    kinds.some((one) => one.includes(part));
  if (says("DIAGRAMLESS"))
    refuse("DIAGRAMLESS", "diagramless puzzles are not supported");
  if (says("BARRED")) refuse("BARRED_GRID", "barred puzzles are not supported");
  const other = KINDS.find(([part]) => says(part));
  if (other !== undefined || !says("/CROSSWORD"))
    refuse("NOT_A_CROSSWORD", "the file is another kind of puzzle", {
      kind: other?.[1] ?? "other",
    });
}

/** The format's own date, `mm/dd/yyyy`. */
function printedDay(raw: unknown): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(asText(raw));
  if (match === null) return null;
  return isoDay(
    calendarDay(Number(match[3]), Number(match[1]), Number(match[2])),
  );
}

/** What programs say for themselves, each with the fields it goes with: said of the field, of every field in the
 * program's domain, or of neither, which is the same as any change at all. */
function readExtensions(
  file: Json,
): Readonly<Record<string, FileExtension>> | undefined {
  const volatile = isObject(file["volatile"]) ? file["volatile"] : {};
  const found = Object.entries(file).filter(
    ([name, value]) => isExtension(name) && isSet(value),
  );
  if (found.length === 0) return undefined;
  return Object.fromEntries(
    found.map(([name, value]) => {
      const said = volatile[name] ?? volatile[name.slice(0, name.indexOf(":"))];
      return [name, { value, goesWith: typeof said === "string" ? said : "*" }];
    }),
  );
}

/** The file's own fields that are nowhere else in what is read. */
function readOtherFields(file: Json): Fields {
  const { kind, ...fields } = others(
    Object.fromEntries(
      Object.entries(file).filter(([name]) => !isExtension(name)),
    ),
    [...HELD],
  );
  const isOnlyCrossword =
    kind === undefined || [kind].flat().every((one) => one === CROSSWORD);
  return { ...(!isOnlyCrossword && { kind }), ...fields };
}

/** Whether somebody has begun to solve the puzzle in this file. */
function isBegun(
  file: Json,
  { rows, cols, squares }: Pick<PuzzleFile, "rows" | "cols" | "squares">,
): boolean {
  const saved = readGrid(file["saved"], rows, cols) ?? [];
  return saved.some(
    (raw, i) =>
      squares[i]!.kind === "open" &&
      /[A-Za-z]/.test(labelOf(isObject(raw) ? raw["value"] : raw)),
  );
}

/**
 * Read the text of a file, or refuse it with one named code. The order is fixed:
 *
 *  1. FILE_TOO_BIG        over the size limit
 *  2. VALIDATION          it is JSON with an ipuz version (FILE_DAMAGED when it says ipuz and is not whole)
 *  3. DIAGRAMLESS, BARRED_GRID, NOT_A_CROSSWORD   the kind of puzzle
 *  4. FILE_DAMAGED        `dimensions` are positive integers
 *  5. OVERSIZE_GRID       more of either than there is room for
 *  6. FILE_DAMAGED        `puzzle` is a grid of that size
 *  7. BARRED_GRID         a square has a bar, and there is no room for one
 *  8. SOLUTION_MISSING    there is a `solution` of that size with an answer in every square, or in some where
 *     there is room for empty ones, and not a filler (AMBIGUOUS_SOLUTION where it has one for each direction)
 *  9. whatever the room says of the squares
 * 10. CLUES_MISMATCH      each entry has one clue and each clue an entry (NOT_A_CROSSWORD for a third
 *     direction, AMBIGUOUS_SOLUTION for two clues of one entry)
 */
export function readIpuz(text: string, room: Room): FileRead {
  try {
    return { ok: true, file: read(parseFile(text), room) };
  } catch (why) {
    if (why instanceof Refused) return why.said;
    throw why;
  }
}

function read(file: Json, room: Room): PuzzleFile {
  checkKind(file);

  const size = file["dimensions"];
  const rows = isObject(size) ? size["height"] : undefined;
  const cols = isObject(size) ? size["width"] : undefined;
  if (!isPositiveInt(rows) || !isPositiveInt(cols))
    return refuse("FILE_DAMAGED", "the ipuz file does not say how big it is");
  const oversize = checkSides(rows, cols, room.maxSide);
  if (oversize !== null) throw new Refused(oversize);

  const beyond = new Set<LeftOut>();
  const { squares, labels, kept } = readIpuzGrid(
    file,
    rows,
    cols,
    room,
    beyond,
  );
  if (isUnanswered(squares) || holdsNoAnswers(squares))
    refuse("SOLUTION_MISSING", "the ipuz file has no complete solution");
  const refused = room.refuses(squares);
  if (refused !== null) throw new Refused(refused);

  const entries = entriesOf(rows, cols, squares);
  const lists = readClueLists(file, cols, beyond);
  const numberAt = (square: number): string =>
    String(entries.numbers.get(square) ?? "");
  // A file that prints no numbers at all is read by the grid's.
  const isNumbered = labels.some((label) => label !== "");
  if (isNumbered && labels.some((label, i) => label !== numberAt(i)))
    beyond.add("numbers");
  const labelAt = (square: number): string =>
    isNumbered ? labels[square]! : numberAt(square);
  const across = dealClues(entries.across, lists.across, labelAt);
  const down = dealClues(entries.down, lists.down, labelAt);

  if (isBegun(file, { rows, cols, squares })) beyond.add("letters");
  if (Array.isArray(file["zones"]) && file["zones"].length > 0)
    beyond.add("areas");
  if (isSet(file["explanation"])) beyond.add("explanations");
  if (isSet(file["difficulty"])) beyond.add("difficulty");
  const words = wordsOf(
    [file["intro"], file["notes"]]
      .map(asText)
      .filter((some) => some.trim() !== "")
      .join("\n\n"),
    asText(file["copyright"]),
  );
  if (words.cut) beyond.add("words");

  const name = (key: string): string | null => readName(asText(file[key]));
  const fields = readOtherFields(file);
  const extensions = readExtensions(file);
  return {
    rows,
    cols,
    squares,
    across,
    down,
    showsEnumerations: file["showenumerations"] === true,
    title: name("title"),
    author: name("author"),
    copyright: words.fields.copyright ?? null,
    note: words.fields.note ?? null,
    publisher: name("publisher"),
    editor: name("editor"),
    date: printedDay(file["date"]),
    beyond,
    ...((Object.keys(fields).length > 0 ||
      kept.size > 0 ||
      Object.keys(lists.headings).length > 0) && {
      kept: { fields, squares: kept, headings: lists.headings },
    }),
    ...(extensions !== undefined && { extensions }),
  };
}
