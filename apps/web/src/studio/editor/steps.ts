// What is left in each step of making a puzzle: Theme, Fill, Clues, Review. A step is not a place a
// puzzle is in. It is a count, and every count is true at once: a maker fixing one crossing is in
// Fill and Clues in the same minute. Pure.
import type {
  PresetId,
  Problem,
  PuzzleView,
  StudioDocument,
  Warning,
} from "../contracts";

export type StepId = Extract<PresetId, "theme" | "fill" | "clues" | "review">;
/** How many things each step has left. Theme is null for a puzzle with no theme entries. */
export interface StepsLeft {
  readonly theme: number | null;
  readonly fill: number;
  readonly clues: number;
  readonly review: number;
}

/** Errors a step before Review already counts. */
const COUNTED: ReadonlySet<Problem["code"]> = new Set([
  "SQUARE_EMPTY",
  "SUGGESTION_NOT_ACCEPTED",
  "CLUE_MISSING",
]);

export function stepsLeft(
  document: StudioDocument,
  view: PuzzleView,
  findings: {
    readonly errors: readonly Problem[];
    readonly warnings: readonly Warning[];
  },
): StepsLeft {
  const isTheme = (letters: string): boolean => {
    const answer = document.answers[letters];
    return answer?.themeEntry === true || answer?.revealer === true;
  };
  const themed = Object.keys(document.answers).some(isTheme);
  const { entries, slices, notInGrid } = view;
  return {
    theme: themed ? notInGrid.filter(isTheme).length : null,
    fill: entries.filter(
      (entry) =>
        entry.letters === null ||
        entry.squares.some((square) => slices.suggested.has(square)),
    ).length,
    clues: entries.filter((entry) => entry.clue === null).length,
    review:
      findings.errors.filter(({ code }) => !COUNTED.has(code)).length +
      findings.warnings.filter(
        ({ code }) => code !== "THEME_ENTRY_NOT_IN_GRID",
      ).length,
  };
}

/** The step a puzzle opens on when nobody has chosen one for it: the first with something left. */
export function firstStep(left: StepsLeft): StepId {
  if (left.theme !== null && left.theme > 0) return "theme";
  if (left.fill > 0) return "fill";
  if (left.clues > 0) return "clues";
  return "review";
}

export const nothingLeft = (left: StepsLeft): boolean =>
  (left.theme ?? 0) + left.fill + left.clues + left.review === 0;
