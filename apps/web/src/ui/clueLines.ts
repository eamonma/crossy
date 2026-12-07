// A clue's spoken form (copy/solve.yaml): one whole message, solve.speech.clue, with the clue's
// spoken name, solve.clueName, as its label, never a number and text run together. The clue's text
// is the puzzle's own and stays as authored; a clue with none speaks the stand-in it shows.
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../domain/types";
import { MISSING_CLUE } from "./ClueText";

export function clueRowLabel(
  clue: Pick<Clue, "number" | "direction" | "text">,
): string {
  return Copy.solve.speech.clue({
    label: Copy.solve.clueName({
      number: clue.number,
      direction: clue.direction,
    }),
    clue: clue.text ?? MISSING_CLUE,
  });
}
