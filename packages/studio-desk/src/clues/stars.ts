// The stars of a puzzle's theme clues, put on and taken off. What counts as one is in @crossy/clues.
import { starsIn, withStar } from "@crossy/clues";
import type { StudioStore } from "../contracts";

/** Star every theme clue, or take the star off every clue that has one. One step to undo. */
export function setStars(
  studio: StudioStore,
  on: boolean,
  newId: () => string,
): void {
  const { view, document } = studio.read();
  const { without, starred } = starsIn(view.entries, document.answers);
  const join = `stars:${newId()}`;
  for (const { letters, clue } of on ? without : starred)
    studio.run(
      {
        type: "editClue",
        letters,
        clueId: clue.id,
        parts: withStar(clue.parts, on),
      },
      { join },
    );
}
