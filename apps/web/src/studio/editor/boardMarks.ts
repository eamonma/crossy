// The marks the board draws. From autofill's survey: an entry with no words that fit, and how many
// letters still fit each empty square. In Review they give way to what the list beside the grid is
// about, so every mark there has a row that says what it means.
import type { Source } from "../../grid/source";
import { NO_MARKS, surveyMarks } from "../board";
import type {
  AutofillSession,
  BoardMarks,
  IgnoredWarnings,
  StudioStore,
  SurveyState,
} from "../contracts";
import { findingsOf, nameOfWarning } from "../panels/findings";
import { reviewMarks } from "../panels/reviewMarks";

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
  studio: Pick<StudioStore, "read" | "subscribe">,
  { survey }: Pick<AutofillSession, "survey">,
  review?: {
    /** Errors and warnings has the place beside the grid. */
    readonly open: Source<boolean>;
    readonly ignored: Pick<IgnoredWarnings, "read" | "subscribe">;
  },
): Source<BoardMarks> {
  let from: SurveyState | null = null;
  let marks = NO_MARKS;
  let reviewed: { of: readonly unknown[]; marks: BoardMarks } | null = null;
  function readReview({ ignored }: NonNullable<typeof review>): BoardMarks {
    const { id, document, view } = studio.read();
    const names = ignored.read(id);
    if (reviewed?.of[0] !== document || reviewed.of[1] !== names) {
      const { errors, warnings } = findingsOf(document, view);
      const shown = warnings.filter((w) => !names.has(nameOfWarning(w)));
      reviewed = {
        of: [document, names],
        marks: reviewMarks(errors, shown, view),
      };
    }
    return reviewed.marks;
  }
  return {
    subscribe(listener) {
      const off = [survey.subscribe(listener)];
      if (review !== undefined)
        off.push(
          review.open.subscribe(listener),
          review.ignored.subscribe(listener),
          studio.subscribe(listener),
        );
      return () => off.forEach((stop) => stop());
    },
    read() {
      if (review?.open.read() === true) return readReview(review);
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
