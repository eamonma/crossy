// The finish on the room's own board, in a room with titles (ENDGAME.md 5.9, ruling 56): in the
// bloom's place, the board turns to bisque in a wave and holds there as clay. On a stage it goes
// once the reveal's curtain covers it. On a quiet phone the clay is its plain state while the TV
// says the names (rulings 50 and 52), and when the reveal is over there it glazes in one wave and
// rests on the flat mosaic, the titles' squares glazed and the animals on their black squares, then
// hands over to the room's own board, which rests the same (GlazedRest.tsx).
import { useEffect, useMemo, useRef, useState } from "react";
import type { Puzzle } from "../../domain/types";
import { ANIMAL_KINDS } from "./animals";
import { F0, finishFrame, finishLength, waveLength } from "./fired";
import type { KilnRoom } from "./fired";
import { KilnCanvas, REST_BLEED } from "./KilnCanvas";
import type { SaidTitle } from "./reader";
import { restSpots } from "./restSpots";

/** clay: hold the clay; cover: a stage covers it, so it can go; glaze: the quiet phone's reveal is
 * over, so the colours come back. */
export type FinishHold = "clay" | "cover" | "glaze";

export function KilnFinish({
  puzzle,
  letters,
  writers,
  colorOf,
  cast,
  titles,
  reduced,
  hold,
  onSettled,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  writers: ReadonlyMap<number, string> | null;
  colorOf: (userId: string | null) => string;
  cast: readonly string[];
  titles: readonly SaidTitle[];
  reduced: boolean;
  hold: FinishHold;
  /** The layer's work is done: it may lift off the room's board. */
  onSettled: (settled: boolean) => void;
}) {
  const [start] = useState(() => performance.now());
  const [s, setS] = useState(0);
  // When the quiet phone's colours come back, on this layer's clock.
  const [glazeAt, setGlazeAt] = useState<number | null>(null);
  useEffect(() => {
    if (hold === "glaze" && glazeAt === null)
      setGlazeAt((performance.now() - start) / 1000);
  }, [hold, glazeAt, start]);
  const end =
    glazeAt === null ? F0 + waveLength() + 0.1 : glazeAt + finishLength();
  // A frame a frame while anything moves; still while the clay holds.
  useEffect(() => {
    if (s >= end) return;
    const id = requestAnimationFrame(() =>
      setS((performance.now() - start) / 1000),
    );
    return () => cancelAnimationFrame(id);
  }, [s, end, start]);
  const settle = useRef(onSettled);
  settle.current = onSettled;
  const done = hold === "cover" || (glazeAt !== null && s >= end);
  useEffect(() => {
    if (done) settle.current(true);
  }, [done]);

  const room = useMemo<KilnRoom>(
    () => ({
      cols: puzzle.cols,
      rows: puzzle.rows,
      blocks: puzzle.blocks,
      writers,
      colorOf,
      cast,
      titles,
      reduced,
    }),
    [puzzle, writers, colorOf, cast, titles, reduced],
  );
  const spots = useMemo(
    () => restSpots(puzzle, titles, (k) => ANIMAL_KINDS.has(k)),
    [puzzle, titles],
  );
  const board = useMemo(
    () => ({
      cols: puzzle.cols,
      rows: puzzle.rows,
      blocks: puzzle.blocks,
      numbers: puzzle.numbers,
      letters,
      writers,
      colorOf,
    }),
    [puzzle, letters, writers, colorOf],
  );
  const kinds = useMemo(() => titles.map((t) => t.kind), [titles]);
  return (
    <div className="tr-finish ph-no-capture" aria-hidden>
      <KilnCanvas
        mode="fit"
        board={board}
        frame={finishFrame(room, spots, s, glazeAt)}
        kinds={kinds}
        bleed={REST_BLEED}
        base
      />
    </div>
  );
}
