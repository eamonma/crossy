// Where the puzzle stands with the people who solve it: not published, published as it is now, or
// published and changed since. The bar's button and the first line of Review say it. A published copy
// that was withdrawn is not published.
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useStudio } from "../contracts";
import type {
  PublishingState,
  PuzzleOnline,
  PuzzleView,
  StudioDocument,
  StudioStore,
} from "../contracts";
import { findingsOf } from "../panels/findings";
import { printOf } from "./print";
import { viewOf } from "./view";

export type Standing = "notPublished" | "published" | "changed";

export function standingOf(
  state: PublishingState,
  document: StudioDocument,
  view: PuzzleView,
): Standing {
  // Nothing to compare: most puzzles, at every letter typed.
  const latest = state.editions?.[0];
  if (latest === undefined || latest.withdrawnAt !== null)
    return "notPublished";
  const { errors } = findingsOf(document, view);
  const print = state.print === null ? null : printOf(document, view);
  // While the changes are on their way they are still to be published.
  const { stage } = viewOf(
    { ...state, publishing: null },
    { errors, print, hurdle: null },
  );
  return stage === "changed" ? "changed" : "published";
}

const never = (): (() => void) => () => {};
export function useStanding(
  studio: StudioStore,
  online: PuzzleOnline | undefined,
): {
  readonly standing: Standing;
  /** What people solve is known here, so "published" means there is no change at all. */
  readonly known: boolean;
} {
  const publishing = online?.publishing;
  const read = useCallback(() => publishing?.read() ?? null, [publishing]);
  const state = useSyncExternalStore(publishing?.subscribe ?? never, read);
  const document = useStudio(studio, (s) => s.document);
  const view = useStudio(studio, (s) => s.view);
  return useMemo(
    () => ({
      standing:
        state === null ? "notPublished" : standingOf(state, document, view),
      known: state !== null && state.print !== null,
    }),
    [state, document, view],
  );
}
