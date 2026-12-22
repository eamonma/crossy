// What the commands read of autofill: whether it is at work, and what it knows of the grid.
import type { ActionContext, EntryView, Place } from "../contracts";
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

export function autofillIs(context: ActionContext): AutofillIs {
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
    fault: place === null ? null : entryAt(context, place),
  };
}

const entryAt = (
  { studio }: ActionContext,
  { dir, row, col }: Place,
): EntryView | null =>
  studio
    .read()
    .view.entries.find(
      (e) => e.dir === dir && e.row === row && e.col === col,
    ) ?? null;

/** The unfilled entry with the fewest words that fit. */
export function hardest(context: ActionContext): EntryView | null {
  const survey = context.services.autofill.survey.read();
  if (survey.status !== "ready") return null;
  let found: EntryView | null = null;
  let fewest = Infinity;
  for (const { place, wordsThatFit } of survey.survey.entries) {
    if (wordsThatFit >= fewest) continue;
    const entry = entryAt(context, place);
    if (entry === null || entry.letters !== null) continue;
    found = entry;
    fewest = wordsThatFit;
  }
  return found;
}
