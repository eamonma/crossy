// Whether a JSON value is a sound document: the checks D1 to D12 of ARCHITECTURE.md, section 8.
// Every command keeps them (INV-S4), so a break means a damaged file or a bug, never something a
// maker did. What a maker still has to do before publishing is `check`.
import type {
  AutofillRun,
  Clue,
  KeptFile,
  Letters,
  Place,
  WordListRef,
} from "@crossy/protocol/studio";
import { normalParts } from "./clue";
import { same } from "./canonical";
import { FILL_PATTERN, isLetters, lettersOf, LIMITS } from "./letters";
import { brokenIn } from "./look/rules";

export type DocumentRule =
  /** The grid's size, and one square for each place in it. */
  | "D1"
  /** A black square carries only whether it is a suggestion, and a void nothing. */
  | "D2"
  /** Letters are A to Z and 0 to 9; a suggested, locked or given square has one. */
  | "D3"
  /** Runs named by squares are recorded, and no others are. */
  | "D4"
  /** A bar has an open square on both sides. */
  | "D5"
  /** An answer's key is valid letters, and its written form spells them (INV-S14). */
  | "D6"
  /** Clue ids are unique; a final clue exists and is accepted; a maker's clue is accepted. */
  | "D7"
  /** Clue text is in its one form (`normalParts`). */
  | "D8"
  /** Excluded words are in order, once each; no answer record is empty. */
  | "D9"
  /** Sizes are within limits, and fields have the right types. */
  | "D10"
  /** A look has two boards or more, each thing in it has an id, and each key of a board a value it can have. */
  | "D11"
  /** What is kept of a file says what kind of file, is within its limit, and each part is what its name says. */
  | "D12";

export interface Violation {
  readonly rule: DocumentRule;
  /** The address of the part that breaks it, as `diff` writes one. */
  readonly at: string;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.length <= limit;
const isWhole = (value: unknown, from: number, to: number): value is number =>
  Number.isInteger(value) &&
  (value as number) >= from &&
  (value as number) <= to;
const optional = (value: unknown, ok: (value: unknown) => boolean): boolean =>
  value === undefined || ok(value);
const isLine = (value: unknown): boolean => isText(value, LIMITS.line);
const isParagraph = (value: unknown): boolean =>
  isText(value, LIMITS.paragraph);
const isOneOf =
  (...values: readonly unknown[]) =>
  (value: unknown): boolean =>
    values.includes(value);
const isTrue = isOneOf(true);

export const isPlace = (value: unknown): value is Place =>
  isObject(value) &&
  isOneOf("across", "down")(value.dir) &&
  isWhole(value.row, 0, LIMITS.side - 1) &&
  isWhole(value.col, 0, LIMITS.side - 1);

export const isWordLists = (value: unknown): value is WordListRef[] =>
  Array.isArray(value) &&
  value.length <= LIMITS.wordLists &&
  value.every((ref) => isObject(ref) && isLine(ref.id) && isLine(ref.version));

export const isScore = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export const isRun = (value: unknown): value is AutofillRun =>
  isObject(value) &&
  isLine(value.at) &&
  isLine(value.engine) &&
  isScore(value.seed) &&
  isWordLists(value.wordLists) &&
  isScore(value.minScore) &&
  isWhole(value.ownWords, 0, Number.MAX_SAFE_INTEGER);

export const isRuleValue: Readonly<
  Record<string, (value: unknown) => boolean>
> = {
  preset: isOneOf(
    "american",
    "mini",
    "themeless",
    "britishBlocked",
    "britishBarred",
    "custom",
  ),
  symmetry: isOneOf(
    "none",
    "rotational",
    "quarterTurn",
    "leftRight",
    "upDown",
    "diagonal",
    "antiDiagonal",
  ),
  minEntryLength: (value) => isWhole(value, 1, LIMITS.side),
  uncheckedAllowed: isOneOf(true, false),
  connected: isOneOf(true, false),
  maxWordCount: (value) => value === null || isWhole(value, 1, 10_000),
  enumerations: isOneOf(true, false),
};

/** The clue rules (D7, D8), apart from an id's uniqueness across the document. */
function clueRule(clue: unknown): DocumentRule | null {
  if (
    !isObject(clue) ||
    !isText(clue.id, LIMITS.id) ||
    !/^[A-Za-z0-9_-]+$/.test(clue.id) ||
    !isOneOf(
      "maker",
      "clueBook",
      "dictionary",
      "suggested",
      "import",
    )(clue.source) ||
    typeof clue.accepted !== "boolean" ||
    !optional(clue.edited, isTrue) ||
    !optional(clue.difficulty, isOneOf(1, 2, 3)) ||
    !optional(
      clue.ignoredWarnings,
      (list) =>
        Array.isArray(list) &&
        list.length <= LIMITS.clues &&
        list.every(isLine),
    ) ||
    !optional(
      clue.from,
      (from) =>
        isObject(from) &&
        isLine(from.name) &&
        optional(from.version, isLine) &&
        optional(from.at, isLine),
    )
  )
    return "D10";
  if (clue.source === "maker" && !clue.accepted) return "D7";
  const { parts } = clue;
  if (
    !Array.isArray(parts) ||
    !parts.every(
      (part) =>
        isObject(part) &&
        ("ref" in part
          ? isPlace(part.ref) &&
            optional(part.short, isTrue) &&
            optional(
              part.was,
              (was) => typeof was === "string" && isLetters(was),
            )
          : typeof part.t === "string" &&
            optional(
              part.s,
              (s) =>
                Array.isArray(s) && s.every(isOneOf("b", "i", "sub", "sup")),
            )),
    )
  )
    return "D8";
  return same(parts, normalParts(parts)) ? null : "D8";
}

export const isClue = (value: unknown): value is Clue =>
  clueRule(value) === null;

/** Whether a value goes no deeper than this. Asked before anything that walks the whole of it. */
export const isShallow = (value: unknown, depth: number): boolean =>
  typeof value !== "object" ||
  value === null ||
  (depth > 0 &&
    Object.values(value).every((part) => isShallow(part, depth - 1)));

const isAllObjects = (value: unknown): boolean =>
  isObject(value) && Object.values(value).every(isObject);
const isAllText = (value: unknown): boolean =>
  isObject(value) &&
  Object.values(value).every((text) => typeof text === "string");
/** Check D12. What is in the parts is a stranger's, and may be anything else. */
const isKeptFile = (value: unknown): value is KeptFile =>
  isObject(value) &&
  value.from === "ipuz" &&
  isShallow(value, LIMITS.keptDepth) &&
  optional(value.fields, isObject) &&
  optional(
    value.extensions,
    (all) =>
      isAllObjects(all) &&
      Object.values(all as Json).every(
        (one) => typeof (one as Json).goesWith === "string",
      ),
  ) &&
  optional(value.squares, isAllObjects) &&
  optional(value.clues, isAllObjects) &&
  optional(value.headings, isAllText) &&
  optional(value.was, isAllText) &&
  JSON.stringify(value).length <= LIMITS.kept;

/** A record with nothing the maker said in it. Where they last worked on it does not count. */
export const isEmptyRecord = (record: object): boolean =>
  Object.entries(record).every(
    ([key, value]) =>
      key === "lastEntry" ||
      value === undefined ||
      (key === "clues" && Array.isArray(value) && value.length === 0),
  );

/** Every way a value breaks a rule, in document order; none for a sound document. */
export function validate(value: unknown): Violation[] {
  const broken: Violation[] = [];
  const breaks = (rule: DocumentRule, at: string): void => {
    broken.push({ rule, at });
  };
  if (!isObject(value)) return [{ rule: "D10", at: "" }];
  const { grid, answers, meta, rules, autofill } = value;
  if (value.schemaVersion !== 2) breaks("D10", "schemaVersion");
  if (value.type !== "crossword") breaks("D10", "type");
  if (!optional(value.notes, (notes) => isText(notes, LIMITS.notes)))
    breaks("D10", "notes");
  if (value.look !== undefined)
    for (const at of brokenIn(value.look)) breaks("D11", at);

  if (!optional(value.kept, isKeptFile)) breaks("D12", "kept");

  if (!isObject(rules)) breaks("D10", "rules");
  else
    for (const [key, ok] of Object.entries(isRuleValue))
      if (!ok(rules[key])) breaks("D10", `rules/${key}`);

  const runs =
    isObject(autofill) && isObject(autofill.runs) ? autofill.runs : {};
  const usedRuns = new Set<string>();
  if (
    !isObject(grid) ||
    !isWhole(grid.rows, 1, LIMITS.side) ||
    !isWhole(grid.cols, 1, LIMITS.side) ||
    !Array.isArray(grid.squares) ||
    grid.squares.length !== grid.rows * grid.cols
  )
    breaks("D1", "grid");
  else {
    const { rows, cols } = grid;
    const squares: readonly unknown[] = grid.squares;
    const isOpen = (i: number): boolean =>
      isObject(squares[i]) && squares[i].kind === "open";
    squares.forEach((square, i) => {
      const at = `sq/${Math.floor(i / cols)}/${i % cols}`;
      if (!isObject(square)) return breaks("D2", at);
      if (square.kind === "block" || square.kind === "void") {
        const gray = square.kind === "block" && square.suggested === true;
        if (Object.keys(square).length !== (gray ? 2 : 1)) breaks("D2", at);
        return;
      }
      if (square.kind !== "open") return breaks("D2", at);
      const { fill, run } = square;
      if (
        !optional(
          fill,
          (letters) =>
            typeof letters === "string" && FILL_PATTERN.test(letters),
        ) ||
        (fill === undefined &&
          (square.suggested || square.locked || square.given || run)) ||
        (square.suggested && square.locked) ||
        ![
          square.suggested,
          square.locked,
          square.given,
          square.circle,
          square.barRight,
          square.barBelow,
        ].every((mark) => optional(mark, isTrue)) ||
        !optional(square.shade, (shade) => isLine(shade) && shade !== "")
      )
        breaks("D3", at);
      if (run !== undefined) {
        usedRuns.add(String(run));
        if (!isWhole(run, 1, Number.MAX_SAFE_INTEGER) || !(run in runs))
          breaks("D4", at);
      }
      if (
        (square.barRight && (i % cols === cols - 1 || !isOpen(i + 1))) ||
        (square.barBelow && (i >= cols * (rows - 1) || !isOpen(i + cols)))
      )
        breaks("D5", at);
    });
  }

  const ids = new Set<unknown>();
  if (!isObject(answers) || Object.keys(answers).length > LIMITS.answers)
    breaks("D10", "ans");
  else
    for (const [letters, record] of Object.entries(answers)) {
      const at = `ans/${letters}`;
      if (!isObject(record) || !Array.isArray(record.clues)) {
        breaks("D10", at);
        continue;
      }
      const clues: readonly unknown[] = record.clues;
      if (
        !isLetters(letters) ||
        !optional(record.answer, (answer) => spells(answer, letters))
      )
        breaks("D6", at);
      if (isEmptyRecord(record)) breaks("D9", at);
      for (const clue of clues) {
        const rule = clueRule(clue);
        if (rule !== null) breaks(rule, at);
        const id = isObject(clue) ? clue.id : undefined;
        if (ids.has(id)) breaks("D7", at);
        ids.add(id);
      }
      if (
        record.final !== undefined &&
        !clues.some(
          (clue) =>
            isObject(clue) &&
            clue.id === record.final &&
            clue.accepted === true,
        )
      )
        breaks("D7", at);
      if (
        clues.length > LIMITS.clues ||
        !optional(record.themeEntry, isTrue) ||
        !optional(record.revealer, isTrue) ||
        !optional(record.required, isOneOf(true, false)) ||
        !optional(record.enumeration, isLine) ||
        !optional(record.explanation, isParagraph) ||
        !optional(record.note, isParagraph) ||
        !optional(record.lastEntry, isPlace)
      )
        breaks("D10", at);
    }

  if (!isObject(meta)) breaks("D10", "meta");
  else {
    if (!isLine(meta.title)) breaks("D10", "meta/title");
    if (!isLine(meta.byline)) breaks("D10", "meta/byline");
    for (const key of ["editor", "copyright", "date"])
      if (!optional(meta[key], isLine)) breaks("D10", `meta/${key}`);
    if (!optional(meta.blurb, isParagraph)) breaks("D10", "meta/blurb");
    for (const key of ["bylineFrom", "copyrightFrom"])
      if (!optional(meta[key], isOneOf("file"))) breaks("D10", `meta/${key}`);
  }

  if (!isObject(autofill)) breaks("D10", "autofill");
  else {
    const { excluded } = autofill;
    if (!isWordLists(autofill.wordLists)) breaks("D10", "autofill/wordLists");
    if (!isScore(autofill.minScore)) breaks("D10", "autofill/minScore");
    if (
      !Array.isArray(excluded) ||
      excluded.length > LIMITS.excluded ||
      !excluded.every((word) => typeof word === "string" && isLetters(word)) ||
      !excluded.every((word, i) => i === 0 || excluded[i - 1]! < word)
    )
      breaks("D9", "autofill/excluded");
    if (!isObject(autofill.runs) || !Object.values(autofill.runs).every(isRun))
      breaks("D10", "autofill/runs");
    else if (Object.keys(runs).some((run) => !usedRuns.has(run)))
      breaks("D4", "autofill/runs");
  }
  return broken;
}

const spells = (written: unknown, letters: Letters): boolean =>
  isText(written, LIMITS.letters * 2) && lettersOf(written) === letters;
