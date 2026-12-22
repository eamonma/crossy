// What the Clues panel of a puzzle shows: one clue being written, or all of them read through.
// Whoever asks for a clue asks for the first, and the panel need not be there yet to be told.
import { createSource } from "../../grid/source";
import type { MutableSource } from "../../grid/source";
import type { StudioStore } from "../contracts";

export type ClueView = "write" | "review";
const views = new WeakMap<StudioStore, MutableSource<ClueView>>();

/** The one view of an open puzzle's clues. */
export function clueView(studio: StudioStore): MutableSource<ClueView> {
  let view = views.get(studio);
  if (view === undefined) {
    view = createSource<ClueView>("write");
    views.set(studio, view);
  }
  return view;
}
