// A small open puzzle, drawn as it looks.
import { apply } from "@crossy/studio";
import { drawing, drawn } from "./drawing";
import { fakeStudio } from "./studio";
import type { OwnedStudioStore } from "../store/studioStore";
import type { SessionState, StudioStore, Symmetry } from "../contracts";

export function openPuzzle(
  rows: readonly string[],
  session: Partial<SessionState> = {},
  {
    symmetry = "none",
    editable = true,
  }: { symmetry?: Symmetry; editable?: boolean } = {},
): OwnedStudioStore {
  const document = apply(drawn(rows), {
    type: "setRule",
    rules: { symmetry },
  });
  const studio = fakeStudio(document, { editable });
  studio.session.set(session);
  return studio;
}

/** The puzzle as it looks now. */
export const looks = (studio: StudioStore): string[] =>
  drawing(studio.read().document);
