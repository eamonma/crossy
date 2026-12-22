// A small open puzzle for the board's tests, drawn as it looks (contracts/fakes `drawing`).
import { drawing, drawn, fakeRules, fakeStudio } from "../contracts/fakes";
import type { SessionState, StudioStore, Symmetry } from "../contracts";

export function openPuzzle(
  rows: readonly string[],
  session: Partial<SessionState> = {},
  {
    symmetry = "none",
    editable = true,
  }: { symmetry?: Symmetry; editable?: boolean } = {},
): StudioStore {
  const document = fakeRules.apply(drawn(rows), {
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
