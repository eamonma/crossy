// Where a replay speaks beside the grid: over the columns there, so the grid is neither moved nor
// covered. The right side says why and the left has the list, as the panels do. With both sides
// folded away, the room that is left beside the grid itself. Pure.
import type { Rect, Solved } from "./solve";

/** The least width that is worth speaking in. */
const LEAST = 240;

export interface BesideRects {
  readonly main: Rect | null;
  readonly list: Rect | null;
}

export function besideGrid(
  { columns, cells, rects, height }: Solved,
  /** Columns over rows. */
  proportion: number,
): BesideRects {
  const grid = rects.get("grid");
  if (grid === undefined) return { main: null, list: null };
  const index = cells.find(({ on }) => on === "grid")?.column ?? 0;
  const side = (right: boolean): Rect | null => {
    const open = columns.filter(
      (column) =>
        !column.shut &&
        column.index !== index &&
        column.index > index === right,
    );
    if (open.length === 0) return null;
    const x = Math.min(...open.map((column) => column.x));
    const end = Math.max(...open.map((column) => column.x + column.w));
    return { x, y: 0, w: end - x, h: height };
  };
  const [left, right] = [side(false), side(true)];
  if (right !== null) return { main: right, list: left };
  if (left !== null) return { main: left, list: null };
  const across = Math.min(grid.w, grid.h * proportion);
  const w = (grid.w - across) / 2;
  if (w < LEAST) return { main: null, list: null };
  return { main: { x: grid.x + grid.w - w, y: 0, w, h: height }, list: null };
}
