// PROTOTYPE (tv-story): throwaway, imported by nothing in production.
//
// The screening's board (the real ScreeningBoard on the TV's replay player) at a box of the
// variant's choosing, and the word lifted over it.
import type { CSSProperties } from "react";
import { ScreeningBoard } from "../../party/tv/ScreeningBoard";
import { lifted, onBoard, placeOf } from "../../party/tv/lifted";
import type { Run } from "../../party/tv/lifted";
import { Lift } from "./Lift";
import type { StageProps } from "./model";

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const place = (b: Box): CSSProperties => ({
  position: "absolute",
  left: `calc(var(--u) * ${b.x})`,
  top: `calc(var(--u) * ${b.y})`,
  width: `calc(var(--u) * ${b.w})`,
  height: `calc(var(--u) * ${b.h})`,
});

/** A grid's box inside `max`, as large as fits, its aspect kept. */
export function fit(
  cols: number,
  rows: number,
  max: { w: number; h: number },
): { w: number; h: number } {
  const aspect = cols / rows;
  if (max.h * aspect <= max.w) return { w: max.h * aspect, h: max.h };
  return { w: max.w, h: max.w / aspect };
}

export function Board({
  p,
  box,
  veil = 0.8,
  target,
  className,
  layer = "all",
}: {
  p: StageProps;
  box: Box;
  veil?: number;
  /** Where the word rises to, in the board's units from its corner; Lifted's in-place by
   * default. */
  target?: (from: Run) => Run;
  className?: string;
  /** "base" draws the board and the veil only; "word" the lifted word alone, with no board. */
  layer?: "all" | "base" | "word";
}) {
  const { puzzle, word } = p;
  const w = word;
  const placeOfWord =
    w === null ? null : placeOf(w.screening.cells, puzzle.cols);
  const size = { w: box.w, h: box.h };
  const from =
    placeOfWord === null
      ? null
      : onBoard(placeOfWord, puzzle.cols, puzzle.rows, size);
  const to =
    placeOfWord === null || from === null
      ? null
      : target !== undefined
        ? target(from)
        : lifted(placeOfWord, puzzle.cols, puzzle.rows, size);
  return (
    <div className={className ?? "tv-board"} style={place(box)}>
      {layer !== "word" && (
        <ScreeningBoard player={p.player} puzzle={puzzle} colorOf={p.colorOf} />
      )}
      {w !== null && from !== null && to !== null && (
        <Lift
          from={from}
          to={to}
          open={w.open}
          faces={w.faces}
          ink={w.ink}
          step={w.step}
          settled={w.settled}
          number={w.clue.number}
          colorOf={p.colorOf}
          reduced={p.reduced}
          veil={veil}
          layer={layer === "base" ? "under" : layer === "word" ? "over" : "all"}
        />
      )}
    </div>
  );
}
