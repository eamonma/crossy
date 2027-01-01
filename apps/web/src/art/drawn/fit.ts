// The size of the canvases over and under one board, and how much they pass its grid.
import type { BoardPainter, Past, Squares } from "./board";

/** The board's own width on the page, whatever it is scaled by. */
export const widthOf = (board: Element): number =>
  Number.parseFloat(getComputedStyle(board).width) ||
  board.getBoundingClientRect().width;

/** Fit the painter and its canvases to the board. False where there is no board to fit. */
export function fit(
  painter: BoardPainter,
  { cols }: Squares,
  board: Element,
  past: Past,
  canvases: readonly (HTMLCanvasElement | null)[],
  /** How many of the screen's points there is one for, along a side. */
  fine = 1,
): boolean {
  const width = widthOf(board);
  if (!(width > 0)) return false;
  painter.size((width * window.devicePixelRatio * fine) / cols, past);
  const { w, h, x, y, unit } = painter.box;
  const share = (points: number): string => `${(points / unit / cols) * 100}%`;
  for (const canvas of canvases) {
    if (canvas === null) continue;
    // A canvas that is given a size, even its own, is wiped.
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    Object.assign(canvas.style, {
      left: share(-x),
      width: share(w),
      aspectRatio: `${w} / ${h}`,
      // Down the page as across it: both are shares of the board's width.
      top: "0",
      translate: `0 ${(-y / h) * 100}%`,
    });
  }
  return true;
}
