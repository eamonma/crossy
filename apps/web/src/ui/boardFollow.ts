// The phone's board pans to keep the square you are on in view. On a phone the board takes the
// stage's width, so a 15 by 15 is about as tall as the phone is wide, and with the browser's bars,
// the clue bar and the keys up it can run past the stage's foot; a 21 by 21 below 327 px also runs
// past its side (styles.css, .board-scroll). The stage scrolls, and each move of the cursor
// scrolls it the least distance that shows the whole word, or the square alone when the word is
// longer than the stage. Pure math here; useBoardFollow wires it to the stage.
import { useLayoutEffect } from "react";
import type { RefObject } from "react";
import { wordBounds } from "@crossy/engine";
import type { Direction, Grid } from "@crossy/engine";

/** A span on one axis, [start, end) in px. */
export type Span = readonly [number, number];

const fits = (s: Span, margin: number, view: number) =>
  s[1] - s[0] + 2 * margin <= view;

/** The least scroll on one axis that keeps the word in view, its margin included where it fits;
 * the square alone, where the word does not. */
export function followAxis({
  scroll,
  view,
  word,
  cell,
  margin,
}: {
  scroll: number;
  view: number;
  word: Span;
  cell: Span;
  margin: number;
}): number {
  const [span, m] = fits(word, margin, view)
    ? [word, margin]
    : fits(word, 0, view)
      ? [word, 0]
      : fits(cell, margin, view)
        ? [cell, margin]
        : [cell, 0];
  const start = span[0] - m;
  const end = span[1] + m;
  if (start < scroll) return start;
  if (end > scroll + view) return end - view;
  return scroll;
}

/** The board as drawn in the stage's scroll space: its top-left corner and one square's edge. */
export interface BoardPlacement {
  left: number;
  top: number;
  unit: number;
  cols: number;
}

/** The word through the square and the square itself, as spans on each axis of the stage. */
export function followTarget(
  board: BoardPlacement,
  word: { start: number; end: number; cell: number },
  direction: Direction,
): { x: { word: Span; cell: Span }; y: { word: Span; cell: Span } } {
  const col = (i: number) => i % board.cols;
  const row = (i: number) => Math.floor(i / board.cols);
  const x = (c: number): Span => [
    board.left + c * board.unit,
    board.left + (c + 1) * board.unit,
  ];
  const y = (r: number): Span => [
    board.top + r * board.unit,
    board.top + (r + 1) * board.unit,
  ];
  const cellX = x(col(word.cell));
  const cellY = y(row(word.cell));
  if (direction === "across")
    return {
      x: {
        word: [x(col(word.start))[0], x(col(word.end))[1]],
        cell: cellX,
      },
      y: { word: cellY, cell: cellY },
    };
  return {
    x: { word: cellX, cell: cellX },
    y: { word: [y(row(word.start))[0], y(row(word.end))[1]], cell: cellY },
  };
}

/**
 * Keep the square you are on in view in a stage that scrolls (a phone's). A stage that does not
 * scroll (a desk's, overflow hidden) is never moved, even where its content overflows.
 */
export function useBoardFollow(
  stageRef: RefObject<HTMLElement | null>,
  grid: Grid,
  cell: number,
  direction: Direction,
  /** Off where the stage is scrolled some other way. */
  on = true,
): void {
  const { cols, rows, blocks } = grid;
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const fit = stage?.querySelector<HTMLElement>(".board-fit");
    if (!on || !stage || !fit || blocks.has(cell)) return;
    const overflows =
      stage.scrollHeight > stage.clientHeight + 1 ||
      stage.scrollWidth > stage.clientWidth + 1;
    if (!overflows || getComputedStyle(stage).overflowY === "hidden") return;
    const s = stage.getBoundingClientRect();
    const b = fit.getBoundingClientRect();
    const unit = b.width / cols;
    const bounds = wordBounds({ cols, rows, blocks }, direction, cell);
    const target = followTarget(
      {
        left: b.left - s.left - stage.clientLeft + stage.scrollLeft,
        top: b.top - s.top - stage.clientTop + stage.scrollTop,
        unit,
        cols,
      },
      { ...bounds, cell },
      direction,
    );
    const margin = unit / 2;
    const left = followAxis({
      scroll: stage.scrollLeft,
      view: stage.clientWidth,
      ...target.x,
      margin,
    });
    const top = followAxis({
      scroll: stage.scrollTop,
      view: stage.clientHeight,
      ...target.y,
      margin,
    });
    if (left !== stage.scrollLeft || top !== stage.scrollTop)
      stage.scrollTo({ left, top });
  }, [stageRef, cols, rows, blocks, cell, direction, on]);
}
