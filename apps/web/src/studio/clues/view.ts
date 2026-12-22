// What the Clues panel of a puzzle shows: one clue being written, or all of them read through, and
// then which. Another panel can ask for either before this one is there to be told.
import { createSource } from "../../grid/source";
import type { MutableSource } from "../../grid/source";
import type { StudioStore } from "../contracts";

export type ClueView = "write" | "review";
/** The clues that are read through. */
export type ClueFilter = "all" | "warnings" | "noClue";
export interface CluesShown {
  readonly view: MutableSource<ClueView>;
  readonly filter: MutableSource<ClueFilter>;
}
const shown = new WeakMap<StudioStore, CluesShown>();

/** The one state of an open puzzle's Clues panel. */
export function cluesShown(studio: StudioStore): CluesShown {
  let state = shown.get(studio);
  if (state === undefined) {
    state = {
      view: createSource<ClueView>("write"),
      filter: createSource<ClueFilter>("all"),
    };
    shown.set(studio, state);
  }
  return state;
}
export const writeClue = (studio: StudioStore): void =>
  cluesShown(studio).view.set("write");
export function readClues(studio: StudioStore, filter: ClueFilter): void {
  const state = cluesShown(studio);
  state.filter.set(filter);
  state.view.set("review");
}
