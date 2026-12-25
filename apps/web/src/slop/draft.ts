// What was typed and never asked for, so that a look at another page and back finds the words where they
// were. INV-S11: words can be private, so they are kept in this page's memory and nowhere else. A reload
// starts empty, and so does the next puzzle once this one is asked for.
import { NOTHING_ASKED } from "./asking";
import type { Asking } from "./asking";

let kept: { readonly you: string; readonly asking: Asking } | null = null;

/** Without the crew: asking a crew notifies people, so it is chosen where it will be asked. */
export const draftOf = (you: string): Asking =>
  kept !== null && kept.you === you
    ? { ...kept.asking, crewId: null }
    : NOTHING_ASKED;
export function keepDraft(you: string, asking: Asking): void {
  kept = { you, asking };
}
export function dropDraft(): void {
  kept = null;
}
