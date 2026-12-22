// Where the bar beside a selected area stands: near the area and never over it or a panel, off the
// errors while there is anywhere else, and covering as little of the grid as it can. Pure.
import { colOf, rowOf } from "../../grid/units";
import type { Shape } from "../../grid/units";

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
type Size = Pick<Box, "w" | "h">;

export interface BarRoom {
  readonly room: Size;
  /** The grid as drawn, in the room. */
  readonly grid: Box;
  readonly shape: Shape;
  readonly area: readonly number[];
  readonly errors: Iterable<number>;
  /** Squares with letters, which are worth more to see than empty ones. */
  readonly letters: Iterable<number>;
  /** The panels beside the grid, which it never covers: what it would change is read there. */
  readonly panels: readonly Box[];
  /** The bar's shapes, the one it would rather have first. */
  readonly sizes: readonly Size[];
}

/** Between the bar and the area. */
const GAP = 8;
/** From the room's edge. */
const EDGE = 8;
/** How finely places are tried. */
const STEP = 16;
/** What a covered error costs, in covered points: more than the largest bar covers. */
const ERROR = 1_000_000;
/** What a covered point of a square with a letter costs beside a plain one. */
const LETTER = 2;
/** What a point further from the area costs, in covered points. */
const FAR = 90;
/** What the second shape costs. */
const SECOND = 6_000;

/** The box round some squares. */
export function boxOf(
  grid: Box,
  shape: Shape,
  squares: readonly number[],
): Box {
  const cols = squares.map((square) => colOf(shape, square));
  const rows = squares.map((square) => rowOf(shape, square));
  const [w, h] = [grid.w / shape.cols, grid.h / shape.rows];
  const [left, top] = [Math.min(...cols), Math.min(...rows)];
  return {
    x: grid.x + left * w,
    y: grid.y + top * h,
    w: (Math.max(...cols) - left + 1) * w,
    h: (Math.max(...rows) - top + 1) * h,
  };
}

const airy = ({ x, y, w, h }: Box): Box => ({
  x: x - GAP / 2,
  y: y - GAP / 2,
  w: w + GAP,
  h: h + GAP,
});
const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const apart = (a: Box, b: Box): number =>
  Math.hypot(
    Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w),
    Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h),
  );

/** Every place along one side of the room worth trying: evenly, and lined up with the area. */
function along(room: number, size: number, from: number, length: number) {
  const last = room - size - EDGE;
  const places = [
    from - GAP - size,
    from + length + GAP,
    from,
    from + (length - size) / 2,
    from + length - size,
  ].filter((at) => at >= EDGE && at <= last);
  for (let at = EDGE; at <= last; at += STEP) places.push(at);
  return places;
}

/** Null when there is no place off the area and the panels. */
export function placeBar({
  room,
  grid,
  shape,
  area,
  errors,
  letters,
  panels,
  sizes,
}: BarRoom): Box | null {
  const selected = boxOf(grid, shape, area);
  // With a little air round them, so an edge is never touched.
  const kept = airy(selected);
  const drawn = airy(grid);
  const wrong = [...errors].map((square) => boxOf(grid, shape, [square]));
  const lettered = [...letters].map((square) => boxOf(grid, shape, [square]));
  let best: Box | null = null;
  let least = Infinity;
  sizes.forEach(({ w, h }, second) => {
    for (const y of along(room.h, h, selected.y, selected.h))
      for (const x of along(room.w, w, selected.x, selected.w)) {
        const bar = { x, y, w, h };
        if (overlap(bar, kept) > 0) continue;
        if (panels.some((panel) => overlap(bar, panel) > 0)) continue;
        let cost = second * SECOND + apart(bar, selected) * FAR;
        // Under one line with the area reads better than off to a side.
        cost += Math.abs(x + w / 2 - selected.x - selected.w / 2);
        cost += overlap(bar, drawn);
        if (cost >= least) continue;
        for (const letter of lettered) cost += LETTER * overlap(bar, letter);
        for (const error of wrong) if (overlap(bar, error) > 0) cost += ERROR;
        if (cost >= least) continue;
        best = bar;
        least = cost;
      }
  });
  return best;
}
