// What a maker still has to see to: errors stop publishing (ARCHITECTURE.md, section 5.1), warnings
// can be ignored. Each is a code with its facts. The words are the copy catalog's.
import type {
  Letters,
  OpenSquare,
  Place,
  StudioDocument,
} from "@crossy/protocol/studio";
import { countOf, shownClue } from "./clue";
import { derive, numberAt } from "./derive";
import type { EntryView, PuzzleView } from "./derive";
import { lettersOf } from "./letters";
import { checkLook } from "./look/problems";

export type ProblemCode =
  | "SQUARE_EMPTY"
  /** A letter is still a suggestion (INV-S12). */
  | "SUGGESTION_NOT_ACCEPTED"
  /** A filled entry has no clue. An entry that is not filled is counted by its empty squares. */
  | "CLUE_MISSING"
  /** An entry's clue came from elsewhere and was not accepted (INV-S12). */
  | "CLUE_NOT_ACCEPTED"
  /** A clue names an entry that has gone. */
  | "CLUE_REFERENCE_MISSING"
  /** Counts are on and nobody has written the answer down. */
  | "ANSWER_FORM_GUESSED"
  | "TITLE_MISSING"
  /** A name on the puzzle came in with a file, and the maker has not said that it is theirs. data: byline and
   * copyright, whichever it is. */
  | "NAME_FROM_FILE"
  /** A room cannot play these yet. */
  | "NOT_PLAYABLE_BARS"
  | "NOT_PLAYABLE_GIVEN"
  /** data: rows, cols, max. */
  | "OVERSIZE_GRID"
  /** A line the puzzle is to end with cannot be read in its letters. One for each board. letters: the ones it lacks.
   * data: board, by its id, and line. */
  | "LOOK_LINE_NOT_IN_GRID"
  /** The ending takes longer than anybody is made to wait. data: seconds, max. */
  | "LOOK_TOO_LONG"
  /** More is drawn than a room is sent. */
  | "LOOK_TOO_MUCH";

export type WarningCode =
  /** Black squares whose partner is not black. */
  | "NOT_SYMMETRIC"
  /** data: count, max. */
  | "TOO_MANY_WORDS"
  /** data: min. */
  | "ENTRY_TOO_SHORT"
  /** Squares in fewer than two entries. */
  | "SQUARE_UNCHECKED"
  /** Squares cut off from the largest part of the grid. */
  | "NOT_CONNECTED"
  /** One for each answer in the grid more than once. */
  | "REPEATED_ANSWER"
  /** One for each word shared by different answers. data: word, and guessed when one of the
   * answers has not been written down, so its words are not known for certain. */
  | "REPEATED_WORD"
  | "THEME_ENTRY_NOT_IN_GRID"
  /** A clue names an entry whose answer was another when the reference was made. */
  | "REFERENCE_CHANGED";

interface Finding<Code extends string> {
  readonly code: Code;
  readonly squares?: readonly number[];
  readonly entries?: readonly Place[];
  readonly letters?: readonly Letters[];
  readonly data?: Readonly<Record<string, string | number | boolean>>;
}
/** Must be fixed before publishing. One for each code, with everything it is about. */
export type Problem = Finding<ProblemCode>;
/** Can be ignored. */
export type Warning = Finding<WarningCode>;

/** The most rows or columns a room plays (DESIGN.md, D13). */
const PLAYABLE_SIDE = 25;

const placeOf = ({ dir, row, col }: Place): Place => ({ dir, row, col });
const recordOf = (document: StudioDocument, entry: EntryView) =>
  entry.letters === null ? undefined : document.answers[entry.letters];

/** The places an entry's clue names. */
function references(document: StudioDocument, entry: EntryView) {
  const record = recordOf(document, entry);
  const parts = (record && shownClue(record)?.parts) ?? [];
  return parts.flatMap((part) => ("ref" in part ? [part] : []));
}

/** What stops the puzzle being published. Give it the document's view if there is one. */
export function check(
  document: StudioDocument,
  view: PuzzleView = derive(document),
): Problem[] {
  const { rows, cols, squares } = document.grid;
  const { entries, slices } = view;
  const problems: Problem[] = [];
  const forSquares = (
    code: ProblemCode,
    test: (square: OpenSquare) => boolean,
  ): void => {
    const found = squares.flatMap((square, i) =>
      square.kind === "open" && test(square) ? [i] : [],
    );
    if (found.length > 0) problems.push({ code, squares: found });
  };
  const forEntries = (
    code: ProblemCode,
    test: (entry: EntryView) => boolean,
  ): void => {
    const found = entries.filter(
      (entry) => entry.letters !== null && test(entry),
    );
    if (found.length > 0) problems.push({ code, entries: found.map(placeOf) });
  };

  forSquares("SQUARE_EMPTY", (square) => square.fill === undefined);
  forSquares("SUGGESTION_NOT_ACCEPTED", (square) => square.suggested === true);
  forEntries("CLUE_MISSING", (entry) => entry.clue === null);
  forEntries("CLUE_NOT_ACCEPTED", (entry) => entry.clue?.accepted === false);
  forEntries("CLUE_REFERENCE_MISSING", (entry) =>
    references(document, entry).some(
      ({ ref }) => numberAt(slices, ref) === undefined,
    ),
  );
  if (document.rules.enumerations)
    forEntries("ANSWER_FORM_GUESSED", (entry) => {
      const record = recordOf(document, entry);
      return record === undefined || countOf(record) === undefined;
    });
  if (document.meta.title.trim() === "")
    problems.push({ code: "TITLE_MISSING" });
  const { byline, bylineFrom, copyright, copyrightFrom } = document.meta;
  if (bylineFrom !== undefined || copyrightFrom !== undefined)
    problems.push({
      code: "NAME_FROM_FILE",
      data: {
        ...(bylineFrom !== undefined && { byline }),
        ...(copyrightFrom !== undefined && { copyright: copyright ?? "" }),
      },
    });
  forSquares(
    "NOT_PLAYABLE_BARS",
    (square) => square.barRight === true || square.barBelow === true,
  );
  forSquares("NOT_PLAYABLE_GIVEN", (square) => square.given === true);
  if (rows > PLAYABLE_SIDE || cols > PLAYABLE_SIDE)
    problems.push({
      code: "OVERSIZE_GRID",
      data: { rows, cols, max: PLAYABLE_SIDE },
    });
  problems.push(...checkLook(document));
  return problems;
}

/** Where the puzzle breaks its own rules, and other things a maker would want to know. */
export function warnings(
  document: StudioDocument,
  view: PuzzleView = derive(document),
): Warning[] {
  const { rules } = document;
  const { entries, slices, notInGrid } = view;
  const { blocks } = slices.pattern;
  const found: Warning[] = [];

  const lopsided = [...blocks].filter((square) =>
    slices.partnersOf(square).some((partner) => !blocks.has(partner)),
  );
  if (lopsided.length > 0)
    found.push({ code: "NOT_SYMMETRIC", squares: lopsided });

  if (rules.maxWordCount !== null && entries.length > rules.maxWordCount)
    found.push({
      code: "TOO_MANY_WORDS",
      data: { count: entries.length, max: rules.maxWordCount },
    });

  const short = entries.filter((e) => e.squares.length < rules.minEntryLength);
  if (short.length > 0)
    found.push({
      code: "ENTRY_TOO_SHORT",
      entries: short.map(placeOf),
      data: { min: rules.minEntryLength },
    });

  if (!rules.uncheckedAllowed) {
    const unchecked = openSquares(document).filter(
      (i) =>
        slices.structure.entryAt(i, "across") === undefined ||
        slices.structure.entryAt(i, "down") === undefined,
    );
    if (unchecked.length > 0)
      found.push({ code: "SQUARE_UNCHECKED", squares: unchecked });
  }

  if (rules.connected) {
    const cutOff = squaresCutOff(document, view);
    if (cutOff.length > 0)
      found.push({ code: "NOT_CONNECTED", squares: cutOff });
  }

  found.push(...repeats(document, entries));

  const waiting = notInGrid.filter((key) => {
    const { themeEntry, required } = document.answers[key]!;
    return themeEntry === true && required === true;
  });
  if (waiting.length > 0)
    found.push({ code: "THEME_ENTRY_NOT_IN_GRID", letters: waiting });

  const lettersAt = ({ dir, row, col }: Place): Letters | null | undefined =>
    entries.find((e) => e.dir === dir && e.row === row && e.col === col)
      ?.letters;
  const changed = entries.filter((entry) =>
    references(document, entry).some(({ ref, was }) => {
      const now = lettersAt(ref);
      // An entry that is empty for now has not changed its answer yet.
      return was !== undefined && now != null && now !== was;
    }),
  );
  if (changed.length > 0)
    found.push({ code: "REFERENCE_CHANGED", entries: changed.map(placeOf) });
  return found;
}

const openSquares = (document: StudioDocument): number[] =>
  document.grid.squares.flatMap((square, i) =>
    square.kind === "open" ? [i] : [],
  );

/** Squares outside the largest part of the grid; entries join squares into parts. */
function squaresCutOff(
  document: StudioDocument,
  { slices }: PuzzleView,
): number[] {
  const partOf = new Map<number, number>();
  const parts: number[][] = [];
  const at = (square: number) =>
    (["across", "down"] as const).flatMap(
      (dir) => slices.structure.entryAt(square, dir)?.squares ?? [],
    );
  for (const start of openSquares(document)) {
    if (partOf.has(start)) continue;
    const part = [start];
    partOf.set(start, parts.length);
    for (const square of part)
      for (const next of at(square))
        if (!partOf.has(next)) {
          partOf.set(next, parts.length);
          part.push(next);
        }
    parts.push(part);
  }
  const largest = parts.reduce(
    (best, part) => (part.length > best.length ? part : best),
    [] as number[],
  );
  return parts
    .filter((part) => part !== largest)
    .flat()
    .sort((a, b) => a - b);
}

/** Words too small to matter when they repeat. */
const SMALL_WORDS = new Set(["THE", "AND", "FOR"]);

/** The words of an answer as written: "hot dog" is HOT and DOG, "abby's" is ABBYS. */
const wordsOf = (written: string): string[] =>
  written
    .split(/[^A-Za-z0-9'’]+/)
    .map(lettersOf)
    .filter((word) => word.length > 2 && !SMALL_WORDS.has(word));

function repeats(
  document: StudioDocument,
  entries: readonly EntryView[],
): Warning[] {
  const byLetters = new Map<Letters, EntryView[]>();
  for (const entry of entries)
    if (entry.letters !== null)
      byLetters.set(entry.letters, [
        ...(byLetters.get(entry.letters) ?? []),
        entry,
      ]);
  const byWord = new Map<string, Set<Letters>>();
  for (const letters of byLetters.keys())
    for (const word of wordsOf(document.answers[letters]?.answer ?? letters))
      byWord.set(word, (byWord.get(word) ?? new Set()).add(letters));

  const found: Warning[] = [];
  for (const [letters, places] of byLetters)
    if (places.length > 1)
      found.push({
        code: "REPEATED_ANSWER",
        letters: [letters],
        entries: places.map(placeOf),
      });
  for (const [word, answers] of byWord)
    if (answers.size > 1)
      found.push({
        code: "REPEATED_WORD",
        letters: [...answers],
        entries: [...answers].flatMap((letters) =>
          byLetters.get(letters)!.map(placeOf),
        ),
        data: {
          word,
          guessed: [...answers].some(
            (letters) => document.answers[letters]?.answer === undefined,
          ),
        },
      });
  return found;
}
