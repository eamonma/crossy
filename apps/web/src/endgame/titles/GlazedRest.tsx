// The board at rest after the titles (ENDGAME.md 5.9, rulings 56 and 57): every square a person
// earned stays a tile glazed in its people's colours (glaze.ts `restTiles`), and each title's
// porcelain animal stands on its black square at four fifths size, or on the shelf under a board
// with none (restSpots.ts), so the board shows where each title came from with no new screen. One
// canvas over the room's board (StageBoard's squares, on the page and on the TV), drawn only once
// this screen's reveal is over, or when it plays none: before that it would say who before the
// name. The endgame knows nothing of how the reveal ran; it reads this slot.
import { createContext, useContext, useMemo } from "react";
import type { Puzzle } from "../../domain/types";
import { ANIMAL_KINDS } from "./animals";
import { restPoses } from "./fired";
import type { KilnFrame, KilnRoom } from "./fired";
import { restTiles } from "./glaze";
import { KilnCanvas, REST_BLEED } from "./KilnCanvas";
import type { SaidTitle } from "./reader";
import { restSpots } from "./restSpots";

export interface RestGlaze {
  readonly titles: readonly SaidTitle[];
  readonly letters: ReadonlyMap<number, string>;
  readonly colorOf: (userId: string | null) => string;
  /** Everyone in the room: the room's own moment's animal wears their colours. */
  readonly cast: readonly string[];
}

/** The glaze the room's board rests with; null while the reveal runs, or with no titles. */
export const RestGlazeContext = createContext<RestGlaze | null>(null);

export function useRestGlaze(): RestGlaze | null {
  return useContext(RestGlazeContext);
}

const none = () => 0;

export function GlazedRest({
  puzzle,
  glaze,
}: {
  puzzle: Puzzle;
  glaze: RestGlaze | null;
}) {
  const frame = useMemo<KilnFrame | null>(() => {
    if (glaze === null || glaze.titles.length === 0) return null;
    const room: KilnRoom = {
      cols: puzzle.cols,
      rows: puzzle.rows,
      blocks: puzzle.blocks,
      writers: null,
      colorOf: glaze.colorOf,
      cast: glaze.cast,
      titles: glaze.titles,
      reduced: true,
    };
    const spots = restSpots(puzzle, glaze.titles, (k) => ANIMAL_KINDS.has(k));
    return {
      under: restTiles(glaze.titles, glaze.colorOf),
      over: [],
      veil: none,
      wash: none,
      animals: restPoses(room, spots),
      shelf: spots.filter((s) => s !== null && "shelf" in s).length,
      band: null,
    };
  }, [puzzle, glaze]);
  const board = useMemo(
    () =>
      glaze === null
        ? null
        : {
            cols: puzzle.cols,
            rows: puzzle.rows,
            blocks: puzzle.blocks,
            numbers: puzzle.numbers,
            letters: glaze.letters,
            writers: null,
            colorOf: glaze.colorOf,
          },
    [puzzle, glaze],
  );
  const kinds = useMemo(() => glaze?.titles.map((t) => t.kind) ?? [], [glaze]);
  if (frame === null || board === null) return null;
  return (
    <div className="tr-rest ph-no-capture" aria-hidden>
      <KilnCanvas
        mode="fit"
        board={board}
        frame={frame}
        kinds={kinds}
        bleed={REST_BLEED}
        base={false}
      />
    </div>
  );
}
