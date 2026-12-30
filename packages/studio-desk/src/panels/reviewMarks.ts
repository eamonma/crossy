// What Review marks on the grid: every place the rows of Errors and warnings are about. An error has
// all its squares. What is only unfinished has a small ring, on each empty square and where an entry
// that needs a clue starts. A letter that is a suggestion is gray already, which says as much. Pure.
import { entryIn } from "../autofill/entries";
import type { BoardMarks, Problem, PuzzleView, Warning } from "../contracts";
import { isWrong } from "./findings";

export function reviewMarks(
  errors: readonly Problem[],
  warnings: readonly Warning[],
  view: PuzzleView,
): BoardMarks {
  /** Its squares; of an entry, all of them or the first. */
  const squaresOf = (
    { squares = [], entries = [] }: Problem | Warning,
    whole: boolean,
  ): readonly number[] => [
    ...squares,
    ...entries.flatMap((place) => {
      const found = entryIn(view, place)?.squares ?? [];
      return whole ? found : found.slice(0, 1);
    }),
  ];
  const all = (some: readonly (Problem | Warning)[], whole = false) =>
    new Set(some.flatMap((finding) => squaresOf(finding, whole)));
  return {
    errors: new Set(),
    counts: new Map(),
    wrong: all(errors.filter(isWrong), true),
    unfinished: all(
      errors.filter(
        (error) => !isWrong(error) && error.code !== "SUGGESTION_NOT_ACCEPTED",
      ),
    ),
    warnings: all(warnings),
  };
}
