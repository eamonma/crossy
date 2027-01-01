// What an ending being made is, between one call and the next. Plain data, so a service can save it after each and
// another can carry on. It holds answers, and never leaves the maker but for the show at its end (INV-6).
import type { Show } from "@crossy/protocol/stage";
import type { CallRecord, EndingStep } from "../work";

export interface Idea {
  readonly name: string;
  readonly because: string;
  readonly happens: string;
  /** The line its letters spell, or "". */
  readonly spells: string;
}

export interface EndingWork {
  readonly next: EndingStep | "done";
  /** Those that can be staged, best first. */
  readonly ideas: readonly Idea[];
  /** The first show as it was written, with the names its writer gave. */
  readonly staged: unknown;
  /** The best there is so far. */
  readonly show: Show | null;
  /** Why the last step gave nothing. A code and nothing more, since it can reach a log (INV-S11). */
  readonly missed: string | null;
  readonly calls: readonly CallRecord[];
  readonly clock: readonly { readonly step: EndingStep; readonly ms: number }[];
}

export const NEW_ENDING: EndingWork = {
  next: "ideas",
  ideas: [],
  staged: null,
  show: null,
  missed: null,
  calls: [],
  clock: [],
};
