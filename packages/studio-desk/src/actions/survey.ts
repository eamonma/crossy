// What the commands read of autofill: whether it is at work, and what it knows of the grid.
import { entryIn, hardestEntry } from "../autofill/entries";
import type { DeskContext, EntryView } from "../contracts";
import { words } from "./words";

export interface AutofillIs {
  /** Why nothing can be asked of it yet. */
  readonly waiting: string | null;
  /** A run is going, or its letters are not in the grid yet. Until they are, no command may show how
   * it ended. */
  readonly working: boolean;
  /** The last run stopped short and can carry on. */
  readonly canGoOn: boolean;
  /** An entry that keeps the grid from being filled. */
  readonly fault: EntryView | null;
}

export function autofillIs(context: DeskContext): AutofillIs {
  const { autofill } = context.services;
  const survey = autofill.survey.read();
  const run = autofill.run.read();
  const trouble = survey.status === "ready" ? survey.survey.trouble : null;
  const place =
    trouble === null
      ? null
      : "entry" in trouble
        ? trouble.entry
        : trouble.entries[0];
  return {
    waiting:
      survey.status === "loading"
        ? words.not.loading
        : survey.status === "failed"
          ? words.not.failed
          : null,
    working:
      run.status === "working" || (run.status === "ended" && !run.placed),
    canGoOn:
      run.status === "ended" &&
      run.placed &&
      !run.stale &&
      (run.ending === "ranOutOfTime" || run.ending === "stopped"),
    fault:
      place === null
        ? null
        : (entryIn(context.studio.read().view, place) ?? null),
  };
}

/** The unfilled entry with the fewest words that fit. */
export function hardest({ studio, services }: DeskContext): EntryView | null {
  const now = services.autofill.survey.read();
  return now.status === "ready"
    ? hardestEntry(now.survey, studio.read().view)
    : null;
}
