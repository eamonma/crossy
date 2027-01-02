// Reading an ipuz file (https://libipuz.org/ipuz-spec.html). ipuz is JSON for many kinds of puzzle; this
// reads its crosswords, and says by name what else a file holds.
//
// The file is a stranger's: any field may be missing or of any type. A field that only decorates the
// puzzle and is not what it should be reads as not there.
//
// ipuz can say more than a PuzzleFile holds. What somebody solving the puzzle would have seen is collected
// in `beyond`, so nothing is dropped without a word.
import { asciiUppercase, PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import type { LeftOut, OtherKind } from "@crossy/protocol";
import type { Entry } from "@crossy/engine";
import { calendarDay, isoDay } from "./day";
import { refusal, toAnswer } from "./file";
import type {
  FileEntry,
  FileRead,
  FileRefusal,
  FileSquare,
  PuzzleFile,
  Room,
} from "./file";
import { checkSides, entriesOf, holdsNoAnswers, isUnanswered } from "./grid";
import { readName, readNote, wordsOf } from "./prose";

type Json = Record<string, unknown>;
type Axis = "across" | "down";
const AXES: ReadonlyMap<string, Axis> = new Map([
  ["ACROSS", "across"],
  ["DOWN", "down"],
]);

/** What a refusal is on its way out of the readers below. */
class Refused {
  constructor(readonly said: FileRefusal) {}
}
const refuse = (...why: Parameters<typeof refusal>): never => {
  // Caught in readIpuz, and nowhere else.
  throw new Refused(refusal(...why));
};

const isObject = (x: unknown): x is Json =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isPositiveInt = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x > 0;
const asText = (x: unknown): string => (typeof x === "string" ? x : "");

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

/** A row-major grid read out of rows, or null when it is not one of this size. */
function readGrid(
  value: unknown,
  rows: number,
  cols: number,
): unknown[] | null {
  if (!Array.isArray(value) || value.length !== rows) return null;
  const cells: unknown[] = [];
  for (const row of value as unknown[]) {
    if (!Array.isArray(row) || row.length !== cols) return null;
    for (const cell of row as unknown[]) cells.push(cell);
  }
  return cells;
}

/** The text of a label, a mark or a letter, which may be a number. */
const labelOf = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

/** The fields of a style that Crossy shows. The rest are marks. */
const SHOWN = new Set(["named", "shapebg", "color", "highlight", "barred"]);
const isWhite = (colour: string): boolean =>
  /^#?f{3}(?:f{3})?$/i.test(colour) || asciiUppercase(colour) === "WHITE";
const isSet = (value: unknown): boolean =>
  value !== undefined &&
  value !== null &&
  value !== false &&
  value !== "" &&
  !(isObject(value) && Object.keys(value).length === 0);

/** A square's style, by itself or by a name the file gives styles. */
function styleOf(cell: Json, styles: Json): Json {
  const own = cell["style"];
  const named = isObject(own) ? own["named"] : own;
  const shared =
    typeof named === "string" && Object.hasOwn(styles, named)
      ? styles[named]
      : undefined;
  return {
    ...(isObject(shared) ? shared : {}),
    ...(isObject(own) ? own : {}),
  };
}

/** One clue as the file has it, before it has found its answer. */
interface FileClue {
  readonly says: Omit<FileEntry, "number" | "squares">;
  readonly label: string;
  /** Its first square, where the file says which squares are its own. */
  readonly at: number | null;
}

function readClue(raw: unknown, cols: number, beyond: Set<LeftOut>): FileClue {
  if (typeof raw === "string")
    return { label: "", at: null, says: { clue: raw } };
  if (Array.isArray(raw))
    return { label: labelOf(raw[0]), at: null, says: { clue: asText(raw[1]) } };
  if (!isObject(raw)) return refuse("CLUES_MISMATCH", "a clue is no clue");
  if (isSet(raw["image"])) beyond.add("pictures");
  if (isSet(raw["audio"])) beyond.add("sounds");
  const enumeration = labelOf(raw["enumeration"]).trim();
  const answer = labelOf(raw["answer"]).trim();
  const explanation = readNote(asText(raw["explanation"])).text;
  const [first] = Array.isArray(raw["cells"])
    ? (raw["cells"] as unknown[])
    : [];
  const [x, y] = Array.isArray(first) ? (first as unknown[]) : [];
  return {
    label: labelOf(raw["number"]),
    at:
      isPositiveInt(x) && isPositiveInt(y) && x <= cols
        ? (y - 1) * cols + (x - 1)
        : null,
    says: {
      clue: asText(raw["clue"]),
      ...(enumeration !== "" && { enumeration }),
      ...(answer !== "" && { answer: toAnswer(answer) }),
      ...(explanation !== null && { explanation: toAnswer(explanation) }),
    },
  };
}

/** The clue lists of the two directions. A list may carry a heading of its own, `Across:Horizontal`. */
function readClueLists(file: Json, cols: number, beyond: Set<LeftOut>) {
  const lists: Record<Axis, FileClue[]> = { across: [], down: [] };
  const clues = file["clues"];
  if (!isObject(clues))
    return refuse("CLUES_MISMATCH", "the file has no clues");
  for (const [name, list] of Object.entries(clues)) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const axis = AXES.get(asciiUppercase(name.split(":", 1)[0]!.trim()));
    if (axis === undefined)
      return refuse("NOT_A_CROSSWORD", "a clue list runs in no direction", {
        kind: "other",
      });
    for (const raw of list as unknown[])
      lists[axis].push(readClue(raw, cols, beyond));
  }
  return lists;
}

/**
 * Give each word of one direction its clue. A clue finds its word by the square it names, or by the number
 * the file prints in the word's first square. A list in which no clue has either is in the grid's order.
 */
function dealClues(
  entries: readonly Entry[],
  clues: readonly FileClue[],
  printedAt: (square: number) => string,
): FileEntry[] {
  const bare = clues.every((clue) => clue.at === null && clue.label === "");
  const byStart = new Map(entries.map((one) => [one.squares[0]!, one]));
  const byLabel = new Map(
    entries.map((one) => [printedAt(one.squares[0]!), one]),
  );
  const found = new Map<Entry, FileClue>();
  clues.forEach((clue, i) => {
    const entry = bare
      ? entries[i]
      : clue.at !== null
        ? byStart.get(clue.at)
        : byLabel.get(clue.label);
    if (entry === undefined)
      return refuse("CLUES_MISMATCH", "a clue has no answer in the grid");
    if (found.has(entry))
      return refuse("AMBIGUOUS_SOLUTION", "an answer has more than one clue");
    found.set(entry, clue);
  });
  if (found.size !== entries.length)
    refuse("CLUES_MISMATCH", "an answer in the grid has no clue");
  return entries.map((entry) => ({
    number: entry.number,
    squares: entry.squares,
    ...found.get(entry)!.says,
  }));
}

/**
 * One square's answers, none when the file has none there. A list is "multiple values, all apply in all
 * directions" (the format's own words): the square is right with each. A value for each direction is
 * another thing. Neither is right for the square, and Crossy has one letter there for both words.
 */
function answersAt(raw: unknown, empty: string, block: string): string[] {
  const value = isObject(raw) && "value" in raw ? raw["value"] : raw;
  // A file's lists go no deeper than one.
  const values = Array.isArray(value) ? (value as unknown[]) : [value];
  return values.flatMap((one) => {
    if (isObject(one) && ("Across" in one || "Down" in one)) {
      const across = labelOf(one["Across"]).trim();
      if (across === "" || across !== labelOf(one["Down"]).trim())
        refuse("AMBIGUOUS_SOLUTION", "a square has more than one answer");
      return [across];
    }
    const answer = answerAt(
      isObject(one) && "value" in one ? one["value"] : one,
      empty,
      block,
    );
    return answer === null ? [] : [answer];
  });
}

/** One value as an answer, or null when it is the file's way to say that there is none. */
function answerAt(value: unknown, empty: string, block: string): string | null {
  const answer = labelOf(value).trim();
  // Zero is the format's own mark for an empty square, and also a digit somebody can type.
  return answer === "" ||
    answer === block ||
    (typeof value === "string"
      ? answer === empty && empty !== "0"
      : value === 0)
    ? null
    : answer;
}

/** The format's own date, `mm/dd/yyyy`. */
function printedDay(raw: unknown): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(asText(raw));
  if (match === null) return null;
  return isoDay(
    calendarDay(Number(match[3]), Number(match[1]), Number(match[2])),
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
  const grid =
    readGrid(file["puzzle"], rows, cols) ??
    refuse("FILE_DAMAGED", "the ipuz grid is not the size it says");

  const block = labelOf(file["block"]) || "#";
  const empty = labelOf(file["empty"]) || "0";
  const styles = isObject(file["styles"]) ? file["styles"] : {};
  const beyond = new Set<LeftOut>();
  /** What the file prints in each square, "" for nothing. */
  const printed: string[] = [];
  /** The sides of each square that have a bar, as letters of `TRBL`. */
  const barred = new Map<number, string>();
  const pattern = grid.map((raw, i): FileSquare => {
    const cell = isObject(raw) ? raw : { cell: raw };
    const label = labelOf(cell["cell"]);
    const isBlock = label === block;
    printed.push(isBlock || label === empty || label === "0" ? "" : label);
    if (raw === null) return { kind: "void" };
    const style = styleOf(cell, styles);
    if (isSet(style["barred"])) {
      if (!room.bars) refuse("BARRED_GRID", "barred puzzles are not supported");
      barred.set(i, asciiUppercase(labelOf(style["barred"])));
    }
    if (Object.keys(style).some((key) => !SHOWN.has(key) && isSet(style[key])))
      beyond.add("marks");
    if (isBlock) return { kind: "block" };
    const shape = style["shapebg"];
    if (isSet(shape) && shape !== "circle") beyond.add("marks");
    const colour = labelOf(style["color"]);
    const shade =
      colour !== "" && !isWhite(colour)
        ? asciiUppercase(colour)
        : style["highlight"] === true
          ? "highlight"
          : undefined;
    return {
      kind: "open",
      answers: [],
      ...(isSet(shape) && { circle: true }),
      ...(shade !== undefined && { shade }),
    };
  });

  const solved =
    readGrid(file["solution"], rows, cols) ??
    refuse("SOLUTION_MISSING", "the ipuz file has no solution");
  const hasBar = (i: number, side: string): boolean =>
    barred.get(i)?.includes(side) === true;
  const squares = pattern.map((square, i): FileSquare => {
    if (square.kind !== "open") return square;
    const answers = answersAt(solved[i], empty, block);
    if (answers.length === 0 && !room.emptySquares)
      refuse("SOLUTION_MISSING", "the ipuz file has no complete solution");
    const raw = grid[i];
    const shown = isObject(raw) ? labelOf(raw["value"]) : "";
    const given = shown !== "" && shown === answers[0];
    if (!given && isObject(raw) && isSet(raw["value"]) && shown !== empty)
      beyond.add("letters");
    // A bar stands between two squares, and either of them may say so.
    const right = hasBar(i, "R") || (i % cols < cols - 1 && hasBar(i + 1, "L"));
    const below = hasBar(i, "B") || hasBar(i + cols, "T");
    return {
      ...square,
      answers: answers.map(toAnswer),
      ...(given && { given }),
      ...(right && { barRight: true }),
      ...(below && { barBelow: true }),
    };
  });
  if (isUnanswered(squares) || holdsNoAnswers(squares))
    refuse("SOLUTION_MISSING", "the ipuz file has no complete solution");
  const refused = room.refuses(squares);
  if (refused !== null) throw new Refused(refused);

  const entries = entriesOf(rows, cols, squares);
  const lists = readClueLists(file, cols, beyond);
  const numberAt = (square: number): string =>
    String(entries.numbers.get(square) ?? "");
  // A file that prints no numbers at all is read by the grid's.
  const isNumbered = printed.some((label) => label !== "");
  if (isNumbered && printed.some((label, i) => label !== numberAt(i)))
    beyond.add("numbers");
  const printedAt = (square: number): string =>
    isNumbered ? printed[square]! : numberAt(square);
  const across = dealClues(entries.across, lists.across, printedAt);
  const down = dealClues(entries.down, lists.down, printedAt);

  const saved = readGrid(file["saved"], rows, cols);
  if (
    saved?.some(
      (raw, i) =>
        squares[i]!.kind === "open" &&
        /[A-Za-z]/.test(labelOf(isObject(raw) ? raw["value"] : raw)),
    ) === true
  )
    beyond.add("letters");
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
  };
}
