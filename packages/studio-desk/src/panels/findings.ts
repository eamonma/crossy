// The puzzle's errors and warnings, worked out once for each version of it however many panels ask,
// and in words. packages/studio finds them; this names, words and places them.
import { check, warnings as warningsOf } from "@crossy/studio";
import { Copy } from "@crossy/copy/studio";
import { joinList } from "../listJoin";
import { entryIn } from "../autofill/entries";
import type {
  Problem,
  PuzzleView,
  StudioDocument,
  Warning,
} from "../contracts";

const text = Copy.studioWords.problems;

export interface Findings {
  readonly errors: readonly Problem[];
  readonly warnings: readonly Warning[];
}
const known = new WeakMap<StudioDocument, Findings>();
export function findingsOf(document: StudioDocument, view: PuzzleView) {
  let found = known.get(document);
  if (found === undefined) {
    found = {
      errors: check(document, view),
      warnings: warningsOf(document, view),
    };
    known.set(document, found);
  }
  return found;
}

/** Everything an error is about has to be put right, or is only not done yet. Both stop the puzzle
 * being published, and a new puzzle has plenty of the second with nothing wrong in it. */
const KIND: Readonly<Record<Problem["code"], "wrong" | "unfinished">> = {
  SQUARE_EMPTY: "unfinished",
  SUGGESTION_NOT_ACCEPTED: "unfinished",
  CLUE_MISSING: "unfinished",
  CLUE_NOT_ACCEPTED: "unfinished",
  ANSWER_FORM_GUESSED: "unfinished",
  TITLE_MISSING: "unfinished",
  NAME_FROM_FILE: "unfinished",
  CLUE_REFERENCE_MISSING: "wrong",
  NOT_PLAYABLE_BARS: "wrong",
  NOT_PLAYABLE_GIVEN: "wrong",
  OVERSIZE_GRID: "wrong",
  LOOK_LINE_NOT_IN_GRID: "wrong",
  LOOK_TOO_LONG: "wrong",
  LOOK_TOO_MUCH: "wrong",
};
/** About how the puzzle is dressed, and not about a square or a clue. */
export const isOfLook = ({ code }: Problem | Warning): boolean =>
  code.startsWith("LOOK_");
export const isWrong = ({ code }: Problem): boolean => KIND[code] === "wrong";

/** An error by its code, and by its board where it is about one. */
export const nameOfProblem = ({ code, data }: Problem): string =>
  data?.board === undefined ? code : `${code} ${String(data.board)}`;

/** A warning by what it says. A count that moves is another warning: it is about other squares. */
export const nameOfWarning = (warning: Warning): string =>
  JSON.stringify([
    warning.code,
    warning.squares,
    warning.entries,
    warning.letters,
    warning.data,
  ]);

const number = (value: unknown): number => Number(value ?? 0);

export function errorLine({ code, squares, entries, data }: Problem): string {
  const count = squares?.length ?? entries?.length ?? 0;
  switch (code) {
    case "SQUARE_EMPTY":
      return text.error.squareEmpty({ count });
    case "SUGGESTION_NOT_ACCEPTED":
      return text.error.suggestionNotAccepted({ count });
    case "CLUE_MISSING":
      return text.error.clueMissing({ count });
    case "CLUE_NOT_ACCEPTED":
      return text.error.clueNotAccepted({ count });
    case "CLUE_REFERENCE_MISSING":
      return text.error.clueReferenceMissing({ count });
    case "ANSWER_FORM_GUESSED":
      return text.error.answerFormGuessed({ count });
    case "TITLE_MISSING":
      return text.error.titleMissing;
    case "NAME_FROM_FILE":
      return data?.byline === undefined
        ? text.error.copyrightFromFile({ line: String(data?.copyright) })
        : text.error.bylineFromFile({ name: String(data.byline) });
    case "NOT_PLAYABLE_BARS":
      return text.error.notPlayableBars({ count });
    case "NOT_PLAYABLE_GIVEN":
      return text.error.notPlayableGiven({ count });
    case "OVERSIZE_GRID":
      return text.error.oversizeGrid({
        cols: number(data?.cols),
        rows: number(data?.rows),
      });
    case "LOOK_LINE_NOT_IN_GRID":
      return text.error.lookLine({ line: String(data?.line) });
    case "LOOK_TOO_LONG":
      return text.error.lookTooLong({ seconds: String(data?.seconds) });
    case "LOOK_TOO_MUCH":
      return text.error.lookTooMuch;
  }
}

/** What the line alone does not say: why it is in the way, or a way round what rooms can't do. */
export function adviceFor({
  code,
  data,
  letters = [],
}: Problem): string | undefined {
  switch (code) {
    case "ANSWER_FORM_GUESSED":
      return text.fix.answerFormGuessed;
    case "NAME_FROM_FILE":
      return text.fix.nameFromFile;
    case "NOT_PLAYABLE_BARS":
      return text.fix.notPlayableBars;
    case "NOT_PLAYABLE_GIVEN":
      return text.fix.notPlayableGiven;
    case "OVERSIZE_GRID":
      return text.fix.oversizeGrid({ max: number(data?.max) });
    case "LOOK_LINE_NOT_IN_GRID":
      return text.fix.lookLine({ letters: joinList([...new Set(letters)]) });
    case "LOOK_TOO_LONG":
      return text.fix.lookTooLong({ max: number(data?.max) });
    case "LOOK_TOO_MUCH":
      return text.fix.lookTooMuch;
    default:
      return undefined;
  }
}

export function warningLine(warning: Warning): string {
  const { code, squares, entries, letters = [], data } = warning;
  const count = squares?.length ?? entries?.length ?? 0;
  const answers = joinList(letters);
  switch (code) {
    case "NOT_SYMMETRIC":
      return text.warning.notSymmetric({ count });
    case "TOO_MANY_WORDS":
      return text.warning.tooManyWords({
        count: number(data?.count),
        max: number(data?.max),
      });
    case "ENTRY_TOO_SHORT":
      return text.warning.entryTooShort({ count, min: number(data?.min) });
    case "SQUARE_UNCHECKED":
      return text.warning.squareUnchecked({ count });
    case "NOT_CONNECTED":
      return text.warning.notConnected({ count });
    case "REPEATED_ANSWER":
      return text.warning.repeatedAnswer({ answer: answers, count });
    case "REPEATED_WORD": {
      const said = { word: String(data?.word), answers };
      return data?.guessed === true
        ? text.warning.repeatedWordGuessed(said)
        : text.warning.repeatedWord(said);
    }
    case "THEME_ENTRY_NOT_IN_GRID":
      return text.warning.themeEntryNotInGrid({
        count: letters.length,
        answers,
      });
    case "REFERENCE_CHANGED":
      return text.warning.referenceChanged({ count });
  }
}

/** The places a finding is about, to go to one after another: squares, each in one direction. */
export function placesOf(
  { squares, entries }: Problem | Warning,
  view: PuzzleView,
): { square: number; dir?: "across" | "down" }[] {
  if (entries !== undefined)
    return entries.flatMap((place) => {
      const entry = entryIn(view, place);
      return entry === undefined
        ? []
        : [{ square: entry.squares[0]!, dir: entry.dir }];
    });
  return (squares ?? []).map((square) => ({ square }));
}
