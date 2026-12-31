// What is left in each step of making a puzzle: Theme, Fill, Clues, Review. A step is not a place a
// puzzle is in. It is a count, and every count is true at once: a maker mending one crossing is in
// Fill and Clues in the same minute. Review counts what stops the puzzle being published, by the
// rows of its panel, so what Fill and Clues count entry by entry is a row or two there. Pure.
import type {
  Problem,
  PuzzleNumbers,
  PuzzleView,
  StudioDocument,
} from "../contracts";
import { themeEntriesOf } from "../autofill/request";

/** The steps of making a puzzle, in the order of the work. */
export type StepId = "theme" | "fill" | "clues" | "review";

/** How many things each step has left. A warning is not left to do: with warnings alone Review has a
 * tick, since the puzzle can be published. Theme is null for a puzzle with no theme entries. */
export interface StepsLeft extends Readonly<Record<StepId, number | null>> {
  readonly fill: number;
  readonly clues: number;
  readonly review: number;
}

export function stepsLeft(
  document: StudioDocument,
  { entries, slices, notInGrid }: PuzzleView,
  { errors }: { readonly errors: readonly Problem[] },
): StepsLeft {
  const theme = themeEntriesOf(document);
  const away = new Set(notInGrid);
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
    review: errors.length,
  };
}

/** In the order of the work. */
const ORDER: readonly StepId[] = ["theme", "fill", "clues", "review"];

/** The step a puzzle opens on when nobody has chosen one for it: Theme until the grid has a letter, since a
 * puzzle begins with its theme, and then the first with something left. */
export const firstStep = (
  left: StepsLeft,
  { filledSquares }: Pick<PuzzleNumbers, "filledSquares">,
): StepId =>
  filledSquares === 0
    ? "theme"
    : (ORDER.find((step) => (left[step] ?? 0) > 0) ?? "review");
