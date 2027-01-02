// An open puzzle as an app draws it: lists and words, worked out from the desk part by part.
import { numberLookup, plainText, shownClue, warningId } from "@crossy/clues";
import type { ClueWarning } from "@crossy/clues";
import type { Problem, Warning } from "@crossy/studio";
import { fitWords } from "../fill/fits";
import { fixText, noteOf } from "../fill/wording";
import { otherWords, wordsLeft } from "../autofill/entries";
import { themeEntriesOf } from "../autofill/request";
import { countStates, cluesHeading, statesOf } from "../clues/order";
import { warningTarget, warningText } from "../clues/warningText";
import type {
  AutofillSession,
  EntryView,
  FixesState,
  PuzzleView,
  StudioState,
  Survey,
} from "../contracts";
import { nameOf, namer, tagOf } from "../names";
import {
  adviceFor,
  errorLine,
  findingsOf,
  isWrong,
  nameOfProblem,
  nameOfWarning,
  placesOf,
  warningLine,
} from "../panels/findings";
import { costWords, fixCost } from "../panels/fixCost";
import { firstStep, stepsLeft } from "../panels/steps";
import type { StepId } from "../panels/steps";
import { newThemeEntry } from "../panels/theme";
import { placesFor } from "../panels/themePlaces";
import type { InHand } from "../hand";
import { joinList } from "../listJoin";
import { Copy } from "@crossy/copy/studio";
import { plain } from "@crossy/protocol";
import { check, lettersOf, warnings as warningsOf } from "@crossy/studio";

/** The warnings about the pattern alone. They change with the pattern, and typing must cost little. */
const PATTERN: ReadonlySet<Warning["code"]> = new Set([
  "ENTRY_TOO_SHORT",
  "NOT_CONNECTED",
  "SQUARE_UNCHECKED",
  "TOO_MANY_WORDS",
  "NOT_SYMMETRIC",
] as const);

const found = new WeakMap<
  PuzzleView["slices"]["pattern"],
  { readonly rules: unknown; readonly warnings: readonly Warning[] }
>();
function patternWarnings(
  document: StudioState["document"],
  view: PuzzleView,
): readonly Warning[] {
  const { rules } = document;
  const known = found.get(view.slices.pattern);
  if (known?.rules === rules) return known.warnings;
  const warnings = warningsOf(document, view).filter(({ code }) =>
    PATTERN.has(code),
  );
  found.set(view.slices.pattern, { rules, warnings });
  return warnings;
}

const letterCount = (bits: number): number => {
  let count = 0;
  for (let rest = bits; rest !== 0; rest &= rest - 1) count += 1;
  return count;
};

/** A clue the answer had when it was spelled another way, offered here. */
function offerOf(
  { answers }: StudioState["document"],
  { entries }: PuzzleView,
  entry: EntryView,
): { letters: string; text: string } | null {
  if (entry.letters === null || entry.clue !== null) return null;
  for (const letters of entry.offers) {
    const clue = shownClue(answers[letters]);
    if (clue !== null)
      return { letters, text: plainText(clue.parts, numberLookup(entries)) };
  }
  return null;
}

export function puzzleView({
  document,
  view,
  editable,
  id,
}: StudioState): object {
  const { slices, entries, numbers } = view;
  const { pattern, shape } = slices;
  const left = stepsLeft(document, view, { errors: check(document, view) });
  const record = (letters: string) => document.answers[letters]!;
  return {
    id,
    editable,
    cols: shape.cols,
    rows: shape.rows,
    blocks: [...pattern.blocks],
    voids: [...(pattern.voids ?? [])],
    suggestedBlocks: [...slices.suggestedBlocks],
    letters: Array.from(
      { length: shape.cols * shape.rows },
      (_, square) => slices.letters.get(square) ?? "",
    ),
    suggested: [...slices.suggested],
    circled: [...slices.circled],
    shaded: [...slices.shaded],
    locked: [
      ...slices.loneLocks,
      ...new Set(slices.lockedEntries.flatMap(({ squares }) => squares)),
    ],
    theme: [...slices.themeSquares],
    entries: entries.map((entry) => ({
      dir: entry.dir,
      row: entry.row,
      col: entry.col,
      number: entry.number,
      name: nameOf(entry),
      tag: tagOf(entry),
      squares: entry.squares,
      letters: entry.letters,
      pattern: entry.pattern,
      crossings: entry.crossings,
      locked: entry.locked,
      themeEntry: entry.themeEntry,
      revealer: entry.revealer,
      clue: entry.clue,
      offer: offerOf(document, view, entry),
    })),
    themeEntries: themeEntriesOf(document).map((letters) => ({
      letters,
      written: record(letters).answer ?? letters,
      revealer: record(letters).revealer === true,
      required: record(letters).required !== false,
      /** Its place among the entries, or null when it is not in the grid. */
      entry: orNull(entries.findIndex((entry) => entry.letters === letters)),
      tooLong: letters.length > Math.max(shape.cols, shape.rows),
    })),
    left,
    /** The step to open on, when nobody has chosen one. */
    firstStep: firstStep(left, numbers),
    numbers,
    title: document.meta.title,
    byline: document.meta.byline,
    rules: document.rules,
    minScore: document.autofill.minScore,
    excluded: document.autofill.excluded,
    pattern: patternWarnings(document, view).map((warning) => ({
      code: warning.code,
      text: warningLine(warning),
      squares: [
        ...(warning.squares ?? []),
        ...(warning.entries ?? []).flatMap(
          (place) =>
            entries.find(
              (e) =>
                e.dir === place.dir &&
                e.row === place.row &&
                e.col === place.col,
            )?.squares ?? [],
        ),
      ],
    })),
  };
}

/** What is in hand, and the entries it could go in as they are: by their place among the entries. */
export const handView = (inHand: InHand, view: PuzzleView): object => ({
  ...inHand,
  places: placesFor(inHand.letters, view).map(({ entry }) =>
    view.entries.indexOf(entry),
  ),
});

/** Said of places, at most. */
const PLACES = 3;
/** What would become of what has been written so far, as a new theme entry. */
export function writtenView(
  written: string,
  { document, view }: StudioState,
): object {
  const letters = lettersOf(plain(written));
  const entry = newThemeEntry(document, written);
  const { shape, pattern } = view.slices;
  const { theme } = Copy.studioWords;
  const says = (): string => {
    if ("wrong" in entry) return entry.wrong;
    if (letters.length > Math.max(shape.cols, shape.rows))
      return theme.tooLongFor({ answer: letters });
    // With no black squares yet it can go anywhere, and brings its own.
    if (pattern.blocks.size === 0) return "";
    const places = placesFor(letters, view).slice(0, PLACES);
    return places.length === 0
      ? theme.noPlace({ count: letters.length })
      : theme.fitsAt({
          entries: joinList(places.map(({ entry }) => nameOf(entry))),
        });
  };
  return { letters: letters.length, can: !("wrong" in entry), says: says() };
}
const orNull = (index: number): number | null => (index < 0 ? null : index);

/** What the filler knows of the grid. Null until it knows, and while the grid has moved on. */
export function surveyView(
  survey: Survey | null,
  view: PuzzleView,
): object | null {
  if (survey === null) return null;
  const words = new Map(
    wordsLeft(survey, view).map(({ entry, words }) => [entry, words]),
  );
  return {
    fillable: survey.fillable,
    /** By entry: the words left for one that is not filled. */
    words: view.entries.map((entry) => words.get(entry) ?? null),
    /** By square: how many letters still fit. */
    letters: survey.letters.map(letterCount),
  };
}

const { fixes: fixWords } = Copy.studioWords.fill;
export const fixesView = (
  { status, list }: FixesState,
  { document, view }: StudioState,
): object => ({
  status,
  list: list.map((fix) => ({
    text: fixText(
      fix,
      namer(view),
      (square) => view.slices.letters.get(square) ?? "",
    ),
    cost: costWords(fixCost(fix, view, document)),
    squares: fix.squares,
    works: fix.works,
  })),
  says:
    status === "looking"
      ? fixWords.looking
      : status === "done" && list.length === 0
        ? fixWords.none
        : null,
});

export function wordsView(
  entry: EntryView,
  autofill: AutofillSession,
  survey: Survey | null,
  view: PuzzleView,
): object {
  const words = autofill.words.read();
  const rank = { yes: 0, notSure: 1, no: 2 };
  const nameEntry = namer(view, tagOf);
  return {
    entry: view.entries.indexOf(entry),
    status: words.status,
    behind: words.behind,
    ...fitWords(entry, survey, words, view),
    // What works first, then what might, then what does not. Each group keeps its order.
    list: words.list
      .filter(({ word }) => word !== entry.letters)
      .map((word, at) => ({ word, at }))
      .sort((a, b) => rank[a.word.works] - rank[b.word.works] || a.at - b.at)
      .map(({ word }) => ({
        word: word.word,
        score: word.score,
        works: word.works,
        note: noteOf(word, nameEntry),
      })),
  };
}
/** What an entry's words are asked with: for one that has a word, as if it were empty. */
export const withoutOf = (
  view: PuzzleView,
  entry: EntryView,
): readonly number[] | undefined =>
  entry.letters === null ? undefined : otherWords(view, entry).without;

const ABOUT_CLUES: ReadonlySet<string> = new Set([
  "CLUE_MISSING",
  "CLUE_NOT_ACCEPTED",
  "CLUE_REFERENCE_MISSING",
  "ANSWER_FORM_GUESSED",
  "REFERENCE_CHANGED",
] satisfies (Problem | Warning)["code"][]);
/** About the puzzle's own lines, which stand over the list of what there is to do. */
const ABOUT_LINES: ReadonlySet<string> = new Set([
  "TITLE_MISSING",
  "NAME_FROM_FILE",
] satisfies Problem["code"][]);
/** The step where it is put right. */
const aboutOf = (code: (Problem | Warning)["code"]): StepId =>
  // A look is put right in a step that an app does not have, so a press stays where it is.
  ABOUT_LINES.has(code) || code.startsWith("LOOK_")
    ? "review"
    : code === "THEME_ENTRY_NOT_IN_GRID"
      ? "theme"
      : ABOUT_CLUES.has(code)
        ? "clues"
        : "fill";

export function reviewView(
  { document, view }: StudioState,
  ignored: ReadonlySet<string>,
  clueWarnings: readonly (readonly ClueWarning[])[],
): object {
  const { errors, warnings } = findingsOf(document, view);
  const { problems } = Copy.studioWords;
  const count = clueWarnings.filter((list) => list.length > 0).length;
  return {
    ready: errors.length === 0,
    heading: errors.length === 0 ? problems.ready : problems.notReady,
    toDo:
      errors.length === 0 ? null : problems.toDoFirst({ count: errors.length }),
    /** What is wrong, then what is not done yet, then warnings. */
    list: [
      ...errors.filter(isWrong),
      ...errors.filter((error) => !isWrong(error)),
    ]
      .map((error) => ({
        id: nameOfProblem(error),
        kind: isWrong(error) ? "error" : "toFinish",
        text: errorLine(error),
        advice: adviceFor(error) ?? null,
        about: aboutOf(error.code),
        places: placesOf(error, view),
        ignored: false,
      }))
      .concat(
        warnings.map((warning) => ({
          id: nameOfWarning(warning),
          kind: "warning",
          text: warningLine(warning),
          advice: null,
          about: aboutOf(warning.code),
          places: placesOf(warning, view),
          ignored: ignored.has(nameOfWarning(warning)),
        })),
      ),
    clues: count === 0 ? null : problems.warning.clues({ count }),
  };
}

export function cluesView(
  { document, view }: StudioState,
  warnings: readonly (readonly ClueWarning[])[],
): object {
  const { entries } = view;
  const states = statesOf(
    entries,
    document.answers,
    (i) => warnings[i]?.length ?? 0,
  );
  const counts = countStates(states);
  return {
    heading: cluesHeading(counts),
    counts,
    states,
    warnings: entries.map((_, i) =>
      (warnings[i] ?? []).map((warning) => ({
        id: warningId(warning),
        text: warningText(warning, entries),
        /** The entry it is also about. */
        entry: warningTarget(warning),
      })),
    ),
  };
}
