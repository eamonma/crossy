// The puzzle's errors and warnings, worked out once for each version of it however many panels ask,
// and in words. packages/studio finds them; this names, words and places them.
import { useMemo, useSyncExternalStore } from "react";
import { check, warnings as warningsOf } from "@crossy/studio";
import { Copy } from "@crossy/copy/studio";
import { joinList } from "../../ui/listJoin";
import { entryIn } from "../autofill";
import { useCluesWithWarnings } from "../clues/clueWarnings";
import { useStudio } from "../contracts";
import type {
  Problem,
  PuzzleView,
  StudioDocument,
  StudioServices,
  StudioStore,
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
  CLUE_REFERENCE_MISSING: "wrong",
  NOT_PLAYABLE_BARS: "wrong",
  NOT_PLAYABLE_GIVEN: "wrong",
  OVERSIZE_GRID: "wrong",
};
export const isWrong = ({ code }: Problem): boolean => KIND[code] === "wrong";

/** A warning by what it says. A count that moves is another warning: it is about other squares. */
export const nameOfWarning = (warning: Warning): string =>
  JSON.stringify([
    warning.code,
    warning.squares,
    warning.entries,
    warning.letters,
    warning.data,
  ]);

/** Errors, warnings, the warnings the maker chose not to see, and how many clues have warnings. Those
 * are listed and ignored where the clues are. */
export function useFindings(
  studio: StudioStore,
  { ignored, definitions }: Pick<StudioServices, "ignored" | "definitions">,
): Findings & { readonly ignored: readonly Warning[]; readonly clues: number } {
  const clues = useCluesWithWarnings(studio, definitions);
  const document = useStudio(studio, (s) => s.document);
  const view = useStudio(studio, (s) => s.view);
  const id = useStudio(studio, (s) => s.id);
  const read = () => ignored.read(id);
  const names = useSyncExternalStore(ignored.subscribe, read, read);
  return useMemo(() => {
    const { errors, warnings } = findingsOf(document, view);
    const isIgnored = (w: Warning): boolean => names.has(nameOfWarning(w));
    return {
      errors,
      warnings: warnings.filter((w) => !isIgnored(w)),
      ignored: warnings.filter(isIgnored),
      clues,
    };
  }, [document, view, names, clues]);
}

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
    case "NOT_PLAYABLE_BARS":
      return text.error.notPlayableBars({ count });
    case "NOT_PLAYABLE_GIVEN":
      return text.error.notPlayableGiven({ count });
    case "OVERSIZE_GRID":
      return text.error.oversizeGrid({
        cols: number(data?.cols),
        rows: number(data?.rows),
      });
  }
}

/** What to do about an error. */
export function adviceFor({ code, squares, entries, data }: Problem): string {
  const count = squares?.length ?? entries?.length ?? 0;
  switch (code) {
    case "SQUARE_EMPTY":
      return text.fix.squareEmpty({ count });
    case "SUGGESTION_NOT_ACCEPTED":
      return text.fix.suggestionNotAccepted({ count });
    case "CLUE_MISSING":
      return text.fix.clueMissing({ count });
    case "CLUE_NOT_ACCEPTED":
      return text.fix.clueNotAccepted({ count });
    case "CLUE_REFERENCE_MISSING":
      return text.fix.clueReferenceMissing({ count });
    case "ANSWER_FORM_GUESSED":
      return text.fix.answerFormGuessed;
    case "TITLE_MISSING":
      return text.fix.titleMissing;
    case "NOT_PLAYABLE_BARS":
      return text.fix.notPlayableBars;
    case "NOT_PLAYABLE_GIVEN":
      return text.fix.notPlayableGiven;
    case "OVERSIZE_GRID":
      return text.fix.oversizeGrid({ max: number(data?.max) });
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
