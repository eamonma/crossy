// "See 17-Across", written for the rest of an answer that goes on in another entry. What a clue says of
// its answer is read by @crossy/clues.
import { restOf, seeClue } from "@crossy/clues";
import type { CluePart, EntryView } from "@crossy/clues";
import type { StudioStore } from "../contracts";

/** Write "See 17-Across" for every part of an answer that has no clue. One step to undo. */
export function writeSee(
  studio: StudioStore,
  to: EntryView,
  parts: readonly CluePart[],
): void {
  const { view, document } = studio.read();
  const { noClue } = restOf(view.entries, document.answers, to, parts);
  const join = `see:${crypto.randomUUID()}`;
  for (const entry of noClue) {
    const { dir, row, col } = entry;
    studio.run(
      {
        type: "addClue",
        letters: entry.letters!,
        clue: {
          id: crypto.randomUUID(),
          parts: seeClue(to),
          source: "maker",
        },
        at: { dir, row, col },
      },
      { join },
    );
  }
}
