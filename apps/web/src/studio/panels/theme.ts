// What the Theme step is about, asked by its panel, by Fill beside it and by the count in the bar.
import type { PuzzleNumbers, StudioDocument } from "../contracts";

/** The letters of every theme entry, the revealer among them, in the grid or not. */
export const themeEntriesOf = ({
  answers,
}: Pick<StudioDocument, "answers">): string[] =>
  Object.keys(answers).filter(
    (letters) => answers[letters]!.themeEntry || answers[letters]!.revealer,
  );

/** Nobody has made the grid yet: no letters, and fewer than one black square in twenty. */
export const noGridYet = ({
  blackSquares,
  openSquares,
  filledSquares,
}: PuzzleNumbers): boolean =>
  filledSquares === 0 && blackSquares * 20 < openSquares + blackSquares;
