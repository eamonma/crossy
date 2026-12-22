// The marks the board draws, kept up to date from autofill's survey: an entry with no words that fit,
// and how many letters still fit each empty square.
import type { Source } from "../../grid/source";
import { NO_MARKS, surveyMarks } from "../board";
import type {
  AutofillSession,
  BoardMarks,
  StudioStore,
  SurveyState,
} from "../contracts";

const sameSet = (a: ReadonlySet<number>, b: ReadonlySet<number>): boolean =>
  a.size === b.size && [...a].every((square) => b.has(square));
const same = (a: BoardMarks, b: BoardMarks): boolean =>
  sameSet(a.errors, b.errors) &&
  sameSet(a.warnings, b.warnings) &&
  a.counts.size === b.counts.size &&
  [...a.counts].every(([square, count]) => b.counts.get(square) === count);

/** The survey speaks up at every change to the grid, first to say it is behind, so its word is
 * enough to know when the marks may have changed. */
export function boardMarks(
  studio: Pick<StudioStore, "read">,
  { survey }: Pick<AutofillSession, "survey">,
): Source<BoardMarks> {
  let from: SurveyState | null = null;
  let marks = NO_MARKS;
  return {
    subscribe: survey.subscribe,
    read() {
      const now = survey.read();
      if (now === from) return marks;
      from = now;
      const { slices } = studio.read().view;
      // Marks for other black squares would sit on the wrong entries.
      const next =
        now.status === "ready" && now.view.slices.pattern === slices.pattern
          ? surveyMarks(now.survey, slices)
          : NO_MARKS;
      if (!same(marks, next)) marks = next;
      return marks;
    },
  };
}
