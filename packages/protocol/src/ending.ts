// What a puzzle turns into once it is solved (PROTOCOL.md section 12, "A picture on the board" and "A strip of
// boards"): as it is kept with the puzzle, and as the people of a completed game are told of it. Both are
// answers (INV-6).
import type { EndingLayer, ShownEndingLayer, ShownEndingPicture } from "./art";
import type { EndingStrip, Strip } from "./boards";

/** As it is kept with the puzzle. Where there is a strip it is all there is, and `art` is empty. */
export interface PuzzleEnding {
  readonly art: readonly EndingLayer[];
  readonly strip?: EndingStrip;
}

/** A strip once it may be shown. Its brand is its own, as a shown picture's is. */
export type ShownEndingStrip = Strip<ShownEndingPicture> & {
  readonly __shownEndingStripBrand: unique symbol;
};

/** The answer of `GET /games/{id}/ending`. */
export interface ShownEnding {
  readonly art: readonly ShownEndingLayer[];
  readonly strip?: ShownEndingStrip;
}

/** The one way an ending leaves the server. Whoever calls it has made sure that the game is completed. */
export function showEnding({ art, strip }: PuzzleEnding): ShownEnding {
  if (strip !== undefined)
    return { art: [], strip: strip as Strip as ShownEndingStrip };
  return {
    art: art.map(({ picture, alt, frame, over }) => ({
      picture: picture as string as ShownEndingPicture,
      alt,
      frame,
      ...(over && { over }),
    })),
  };
}
