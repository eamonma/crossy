// ipuz translator (PROTOCOL.md section 12, "Puzzle files"; DESIGN.md section 7, D21). The envelope document
// is a STRING: the text of the file. ipuz is JSON for many kinds of puzzle; this reads its crosswords, and
// says by name what else a file holds. Same contract as the other translators: a fixed check order, one
// named rejection, and messages that never echo the file (INV-6 discipline).
//
// The file is a stranger's: any field may be missing or of any type. A field that only decorates the
// puzzle and is not what it should be reads as not there.
//
// ipuz can say more than Crossy can show. What a solver would have seen and will not is collected in
// `leftOut` (packages/protocol/src/puzzle-files.ts), so nothing is dropped without a word.
import { Buffer } from "node:buffer";
import {
  asciiUppercase,
  LEFT_OUT,
  PUZZLE_FILE_MAX_BYTES,
} from "@crossy/protocol";
import type { LeftOut, OtherKind, ServerPuzzle } from "@crossy/protocol";
import { Answers } from "./answers";
import {
  asText,
  buildRunClue,
  checkDimensions,
  checkSolutionGrid,
  deriveWordRuns,
  holdsNoAnswers,
  isObject,
  isPositiveInt,
  reject,
} from "./ingest";
import type { IngestResult, PuzzleFeatures, RunClue, WordRun } from "./ingest";
import { calendarDay } from "./printed";
import { readName, wordsOf } from "./prose";

type Json = Record<string, unknown>;
type Axis = "across" | "down";
const AXES: ReadonlyMap<string, Axis> = new Map([
  ["ACROSS", "across"],
  ["DOWN", "down"],
]);

/** What a refusal is on its way out of the readers below. */
class Refused {
  constructor(readonly result: IngestResult) {}
}
const refuse = (...why: Parameters<typeof reject>): never => {
  // Caught in translateIpuz, and nowhere else.
  throw new Refused(reject(...why));
};

/** The first version of the format was served as a call to a function of the page. */
const CALL = /^[\w$.]{1,64}\s*\(/;
const VERSION = /^https?:\/\/(?:www\.)?ipuz\.org\/v\d/;

/** A string that every later reader, the database included, can hold. */
const sound = (_key: string, value: unknown): unknown =>
  typeof value === "string"
    ? value.replaceAll("\u0000", "").replace(/\p{Surrogate}/gu, "\ufffd")
    : value;

function parseFile(document: unknown): Json {
  if (typeof document !== "string")
    return refuse("VALIDATION", "an ipuz document must be the file's text");
  if (
    document.length > PUZZLE_FILE_MAX_BYTES ||
    Buffer.byteLength(document) > PUZZLE_FILE_MAX_BYTES
  )
    return refuse("FILE_TOO_BIG", "the file exceeds the size cap");
  let text = document.replace(/^\ufeff/, "").trim();
  const call = CALL.exec(text);
  if (call !== null) {
    const end = text.lastIndexOf(")");
    text = text.slice(call[0].length, end === -1 ? undefined : end);
  }
  let body: unknown;
  try {
    body = JSON.parse(text, sound);
  } catch {
    return document.includes("ipuz.org/")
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
  readonly label: string;
  /** Its first square, where the file says which squares are its own. */
  readonly at: number | null;
  readonly text: string;
}

function readClue(
  raw: unknown,
  cols: number,
  enumerate: boolean,
  left: Set<LeftOut>,
): FileClue {
  if (typeof raw === "string") return { label: "", at: null, text: raw };
  if (Array.isArray(raw))
    return { label: labelOf(raw[0]), at: null, text: asText(raw[1]) };
  if (!isObject(raw)) return refuse("CLUES_MISMATCH", "a clue is no clue");
  if (isSet(raw["image"])) left.add("pictures");
  if (isSet(raw["audio"])) left.add("sounds");
  if (isSet(raw["explanation"])) left.add("explanations");
  const length = enumerate ? labelOf(raw["enumeration"]).trim() : "";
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
    text: asText(raw["clue"]) + (length === "" ? "" : ` (${length})`),
  };
}

/** The clue lists of the two directions. A list may carry a heading of its own, `Across:Horizontal`. */
function readClueLists(file: Json, cols: number, left: Set<LeftOut>) {
  const lists: Record<Axis, FileClue[]> = { across: [], down: [] };
  const clues = file["clues"];
  if (!isObject(clues))
    return refuse("CLUES_MISMATCH", "the file has no clues");
  const enumerate = file["showenumerations"] === true;
  for (const [name, list] of Object.entries(clues)) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const axis = AXES.get(asciiUppercase(name.split(":", 1)[0]!.trim()));
    if (axis === undefined)
      return refuse("NOT_A_CROSSWORD", "a clue list runs in no direction", {
        kind: "other",
      });
    for (const raw of list as unknown[])
      lists[axis].push(readClue(raw, cols, enumerate, left));
  }
  return lists;
}

/**
 * Give each word of one direction its clue. A clue finds its word by the square it names, or by the number
 * the file prints in the word's first square. A list in which no clue has either is in the grid's order.
 */
function dealClues(
  runs: readonly WordRun[],
  clues: readonly FileClue[],
  printedAt: (cell: number) => string,
): RunClue[] {
  const bare = clues.every((clue) => clue.at === null && clue.label === "");
  const byStart = new Map(runs.map((run) => [run.cells[0]!, run]));
  const byLabel = new Map(runs.map((run) => [printedAt(run.cells[0]!), run]));
  const found = new Map<WordRun, string>();
  clues.forEach((clue, i) => {
    const run = bare
      ? runs[i]
      : clue.at !== null
        ? byStart.get(clue.at)
        : byLabel.get(clue.label);
    if (run === undefined)
      return refuse("CLUES_MISMATCH", "a clue has no answer in the grid");
    if (found.has(run))
      return refuse("AMBIGUOUS_SOLUTION", "an answer has more than one clue");
    found.set(run, clue.text);
  });
  if (found.size !== runs.length)
    refuse("CLUES_MISMATCH", "an answer in the grid has no clue");
  return runs.map((run) =>
    buildRunClue(run.number, found.get(run)!, run.cells),
  );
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
  const day = calendarDay(Number(match[3]), Number(match[1]), Number(match[2]));
  return day === null ? null : day.toISOString().slice(0, 10);
}

/**
 * Translate the text of one ipuz file, or reject it with a single named code. The check order is fixed:
 *
 *  1. VALIDATION          the document is a string (FILE_TOO_BIG past the size cap)
 *  2. VALIDATION          it is JSON with an ipuz version (FILE_DAMAGED when it says ipuz and is not whole)
 *  3. DIAGRAMLESS, BARRED_GRID, NOT_A_CROSSWORD   the kind of puzzle
 *  4. FILE_DAMAGED        `dimensions` are positive integers
 *  5. OVERSIZE_GRID       either exceeds 25 (shared cap; bounds all later per-cell work)
 *  6. FILE_DAMAGED        `puzzle` is a grid of that size
 *  7. BARRED_GRID         a square has a bar
 *  8. SOLUTION_MISSING    there is a `solution` of that size with an answer in every square
 *     (AMBIGUOUS_SOLUTION where it has one for each direction)
 *  9. DEGENERATE_GRID, REBUS_TOO_LONG, UNSOLVABLE_CELL   the shared per-cell checks
 * 10. CLUES_MISMATCH      each word has one clue and each clue a word (NOT_A_CROSSWORD for a third
 *     direction, AMBIGUOUS_SOLUTION for two clues of one word); else ACCEPT
 *
 * The numbers shown are the grid's own (`deriveWordRuns`), never the file's.
 */
export function translateIpuz(document: unknown): IngestResult {
  try {
    return translate(parseFile(document));
  } catch (why) {
    if (why instanceof Refused) return why.result;
    throw why;
  }
}

function translate(file: Json): IngestResult {
  checkKind(file);

  const size = file["dimensions"];
  const rows = isObject(size) ? size["height"] : undefined;
  const cols = isObject(size) ? size["width"] : undefined;
  if (!isPositiveInt(rows) || !isPositiveInt(cols))
    return refuse("FILE_DAMAGED", "the ipuz file does not say how big it is");
  const oversize = checkDimensions(rows, cols);
  if (oversize !== null) return oversize;
  const grid =
    readGrid(file["puzzle"], rows, cols) ??
    refuse("FILE_DAMAGED", "the ipuz grid is not the size it says");

  const block = labelOf(file["block"]) || "#";
  const empty = labelOf(file["empty"]) || "0";
  const styles = isObject(file["styles"]) ? file["styles"] : {};
  const left = new Set<LeftOut>();
  const circles: number[] = [];
  const shaded: number[] = [];
  const shades = new Set<string>();
  const blocks: number[] = [];
  /** What the file prints in each square, "" for nothing. */
  const printed: string[] = [];
  grid.forEach((raw, i) => {
    const cell = isObject(raw) ? raw : { cell: raw };
    const label = labelOf(cell["cell"]);
    const isBlock = raw === null || label === block;
    printed.push(isBlock || label === empty || label === "0" ? "" : label);
    if (raw === null) left.add("gaps");
    const style = styleOf(cell, styles);
    if (isSet(style["barred"]))
      refuse("BARRED_GRID", "barred puzzles are not supported");
    if (Object.keys(style).some((key) => !SHOWN.has(key) && isSet(style[key])))
      left.add("marks");
    if (isBlock) {
      blocks.push(i);
      return;
    }
    if (isSet(cell["value"]) && labelOf(cell["value"]) !== empty)
      left.add("letters");
    const shape = style["shapebg"];
    if (isSet(shape)) {
      circles.push(i);
      if (shape !== "circle") left.add("marks");
    }
    const colour = labelOf(style["color"]);
    const shade =
      colour !== "" && !isWhite(colour)
        ? asciiUppercase(colour)
        : style["highlight"] === true
          ? "highlight"
          : null;
    if (shade !== null) {
      shaded.push(i);
      shades.add(shade);
    }
  });
  if (shades.size > 1) left.add("shades");

  const isBlock = new Set(blocks);
  const solved = readGrid(file["solution"], rows, cols);
  if (solved === null)
    return refuse("SOLUTION_MISSING", "the ipuz file has no solution");
  const answers = new Answers();
  solved.forEach((raw, i) => {
    if (isBlock.has(i)) return answers.block();
    const written = answersAt(raw, empty, block);
    if (written.length === 0)
      refuse("SOLUTION_MISSING", "the ipuz file has no complete solution");
    answers.square(written);
  });
  const { solution } = answers;
  if (holdsNoAnswers(solution))
    return refuse("SOLUTION_MISSING", "the ipuz file has no complete solution");
  const domain = checkSolutionGrid(solution);
  if (domain !== null) return domain;

  const runs = deriveWordRuns(rows, cols, (i) => isBlock.has(i));
  const lists = readClueLists(file, cols, left);
  const numbers = new Map(
    [...runs.across, ...runs.down].map((run) => [
      run.cells[0]!,
      String(run.number),
    ]),
  );
  // A file that prints no numbers at all is read by the grid's.
  const isNumbered = printed.some((label) => label !== "");
  const printedAt = (cell: number): string =>
    isNumbered ? printed[cell]! : numbers.get(cell)!;
  if (
    isNumbered &&
    printed.some((label, cell) => label !== (numbers.get(cell) ?? ""))
  )
    left.add("numbers");
  const across = dealClues(runs.across, lists.across, printedAt);
  const down = dealClues(runs.down, lists.down, printedAt);

  const saved = readGrid(file["saved"], rows, cols);
  if (
    saved?.some(
      (raw, i) =>
        !isBlock.has(i) &&
        /[A-Za-z]/.test(labelOf(isObject(raw) ? raw["value"] : raw)),
    ) === true
  )
    left.add("letters");
  if (Array.isArray(file["zones"]) && file["zones"].length > 0)
    left.add("areas");
  if (isSet(file["explanation"])) left.add("explanations");
  if (isSet(file["difficulty"])) left.add("difficulty");
  const words = wordsOf(
    [file["intro"], file["notes"]]
      .map(asText)
      .filter((some) => some.trim() !== "")
      .join("\n\n"),
    asText(file["copyright"]),
  );
  if (words.cut) left.add("words");

  const puzzle: ServerPuzzle = {
    rows,
    cols,
    blocks,
    circles,
    ...(shaded.length > 0 && { shadedCircles: shaded }),
    clues: { across, down },
    ...words.fields,
    solution,
    ...answers.either,
  };
  const features: PuzzleFeatures = {
    rebus: solution.some((s) => s !== null && s.length > 1),
    circles: circles.length > 0,
    shadedCircles: shaded.length > 0,
  };
  const name = (key: string): string | null => readName(asText(file[key]));
  return {
    ok: true,
    puzzle,
    features,
    title: name("title"),
    author: name("author"),
    printed: {
      date: printedDay(file["date"]),
      number: null, // the format has none
      publisher: name("publisher"),
      editor: name("editor"),
    },
    leftOut: LEFT_OUT.filter((one) => left.has(one)),
  };
}
