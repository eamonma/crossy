// What is left in each step of making a puzzle: Theme, Fill, Clues, Review. A step is not a place a
// puzzle is in. It is a count, and every count is true at once: a maker mending one crossing is in
// Fill and Clues in the same minute. Pure.
import type {
  Problem,
  PuzzleView,
  StepId,
  StudioDocument,
  Warning,
} from "../contracts";
import { themeEntriesOf } from "../panels/theme";

/** How many things each step has left, warnings too: a tick is for nothing at all. Publishing waits
 * only for the errors. Theme is null for a puzzle with no theme entries. */
export interface StepsLeft extends Readonly<Record<StepId, number | null>> {
  readonly fill: number;
  readonly clues: number;
  readonly review: number;
}

export function stepsLeft(
  document: StudioDocument,
  { entries, slices, notInGrid }: PuzzleView,
  findings: {
    readonly errors: readonly Problem[];
    /** Without the ones the maker chose to ignore. */
    readonly warnings: readonly Warning[];
    /** How many clues have warnings of their own. */
    readonly clues: number;
  },
): StepsLeft {
  const theme = themeEntriesOf(document);
  const away = new Set(notInGrid);
  const inEntry = new Set(entries.flatMap(({ squares }) => squares));
  /** An error that the lists of entries show already, so Fill or Clues has counted it. */
  const counted = ({ code, squares = [] }: Problem): boolean =>
    code === "CLUE_MISSING" ||
    ((code === "SQUARE_EMPTY" || code === "SUGGESTION_NOT_ACCEPTED") &&
      squares.every((square) => inEntry.has(square)));
  return {
    theme:
      theme.length === 0
        ? null
        : theme.filter((letters) => away.has(letters)).length,
    fill: entries.filter(
      ({ letters, squares }) =>
        letters === null || squares.some((s) => slices.suggested.has(s)),
    ).length,
    clues: entries.filter(({ clue }) => clue === null).length,
    review:
      findings.errors.filter((error) => !counted(error)).length +
      findings.warnings.filter(({ code }) => code !== "THEME_ENTRY_NOT_IN_GRID")
        .length +
      // One row in Errors and warnings, however many clues it is about.
      (findings.clues > 0 ? 1 : 0),
  };
}

/** In the order of the work. */
const ORDER: readonly StepId[] = ["theme", "fill", "clues", "review"];

/** The step a puzzle opens on when nobody has chosen one for it: the first with something left. */
export const firstStep = (left: StepsLeft): StepId =>
  ORDER.find((step) => (left[step] ?? 0) > 0) ?? "review";
