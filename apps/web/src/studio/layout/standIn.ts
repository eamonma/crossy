// Where a list opened over a layout stands: in the place of a column beside the grid, so the grid is
// neither moved nor covered. Pure.
import type { Rect, Solved } from "./solve";

/** Its width when there is no column to stand in. */
const WIDTH = 264;

export interface StandIn {
  readonly rect: Rect;
  /** The column that is out of sight behind it. Null when it stands over the room itself. */
  readonly column: number | null;
}

export function standInFor({ columns, cells, width, height }: Solved): StandIn {
  const grid = cells.find(({ on }) => on === "grid")?.column ?? 0;
  const [best] = columns
    .filter(({ index, shut }) => index !== grid && !shut)
    .sort(
      // The left of the grid is where lists are. Then the nearest.
      (a, b) =>
        Number(a.index > grid) - Number(b.index > grid) ||
        Math.abs(a.index - grid) - Math.abs(b.index - grid),
    );
  if (best !== undefined) {
    const { x, y, w, h, index } = best;
    return { rect: { x, y, w, h }, column: index };
  }
  const rect = { x: 0, y: 0, w: Math.min(WIDTH, width), h: height };
  return { rect, column: null };
}
