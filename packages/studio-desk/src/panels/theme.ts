// Whether there is a grid to speak of, asked by the Theme step and by Fill beside it, and what can be a
// theme entry.
import { Copy } from "@crossy/copy/studio";
import { plain } from "@crossy/protocol";
import { lettersOf } from "@crossy/studio";
import { themeEntriesOf } from "../autofill/request";
import type { PuzzleNumbers, StudioDocument } from "../contracts";

/** Nobody has made the grid yet: no letters, and fewer than one black square in twenty. */
export const noGridYet = ({
  blackSquares,
  openSquares,
  filledSquares,
}: PuzzleNumbers): boolean =>
  filledSquares === 0 && blackSquares * 20 < openSquares + blackSquares;

/** What a maker wrote as a new theme entry, ready for the puzzle, or what is wrong with it. */
export function newThemeEntry(
  document: StudioDocument,
  written: string,
): { readonly answer: string } | { readonly wrong: string } {
  const answer = plain(written).trim();
  const letters = lettersOf(answer);
  const { tooShort, already } = Copy.studioWords.theme;
  if (letters.length < 3) return { wrong: tooShort };
  return themeEntriesOf(document).includes(letters)
    ? { wrong: already({ answer: letters }) }
    : { answer };
}
