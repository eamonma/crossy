// The board at rest after the titles: every square a title was earned on stays glazed in its
// people's colours (glaze.ts `restTiles`), so the board shows where each came from with no new
// screen. A layer over a 36-unit board (StageBoard's squares, on the page and on the TV), drawn only
// once this screen's reveal is over, or when it plays none: before that it would say who before
// the name. The endgame knows nothing of how the reveal ran; it reads this slot.
import { createContext, useContext, useMemo } from "react";
import type { Puzzle } from "../../domain/types";
import { restTiles } from "./glaze";
import { Tiles } from "./Porcelain";
import type { SaidTitle } from "./reader";

const CELL = 36;

export interface RestGlaze {
  readonly titles: readonly SaidTitle[];
  readonly letters: ReadonlyMap<number, string>;
  readonly colorOf: (userId: string | null) => string;
}

/** The glaze the room's board rests with; null while the reveal runs, or with no titles. */
export const RestGlazeContext = createContext<RestGlaze | null>(null);

export function useRestGlaze(): RestGlaze | null {
  return useContext(RestGlazeContext);
}

export function GlazedRest({
  puzzle,
  glaze,
}: {
  puzzle: Puzzle;
  glaze: RestGlaze | null;
}) {
  const tiles = useMemo(
    () => (glaze === null ? [] : restTiles(glaze.titles, glaze.colorOf)),
    [glaze],
  );
  if (glaze === null || tiles.length === 0) return null;
  return (
    <svg
      className="tr-rest ph-no-capture"
      viewBox={`0 0 ${puzzle.cols * CELL} ${puzzle.rows * CELL}`}
      aria-hidden
    >
      <g transform={`scale(${CELL})`}>
        <Tiles
          tiles={tiles}
          cols={puzzle.cols}
          letters={glaze.letters}
          numbers={puzzle.numbers}
        />
      </g>
    </svg>
  );
}
