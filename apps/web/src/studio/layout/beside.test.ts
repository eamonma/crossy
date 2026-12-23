import { describe, expect, it } from "vitest";
import { BOOK } from "../panels";
import { besideGrid } from "./beside";
import { collapseColumn } from "./format";
import type { Layout } from "./format";
import { PRESETS, STEPS } from "./presets";
import { solve } from "./solve";
import type { Rect } from "./solve";

const at = (layout: Layout, width: number, height = 804, maximized = false) => {
  const solved = solve(layout, {
    width,
    height,
    windowWidth: width,
    windowHeight: height + 96,
    gridSize: 15,
    panels: BOOK,
    maximized: maximized ? "grid" : null,
  });
  return { grid: solved.rects.get("grid")!, ...besideGrid(solved, 1) };
};
const apart = (a: Rect, b: Rect) =>
  a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1;

describe("where a replay speaks", () => {
  it("is beside the grid in every layout, at every window that is not a phone", () => {
    for (const { id, layout } of PRESETS)
      for (const width of [768, 956, 1112, 1370, 1920]) {
        const { grid, main, list } = at(layout, width);
        expect(main, `${id} at ${width}`).not.toBeNull();
        expect(main!.w).toBeGreaterThanOrEqual(240);
        expect(apart(main!, grid), `${id} at ${width}`).toBe(true);
        if (list !== null) expect(apart(list, grid)).toBe(true);
      }
  });

  it("says why at the right and keeps the list at the left, as the four steps do", () => {
    for (const { layout } of STEPS) {
      const { grid, main, list } = at(layout, 1370);
      expect(main!.x).toBeGreaterThan(grid.x);
      expect(list!.x).toBeLessThan(grid.x);
    }
  });

  it("uses the room round the grid when both sides are folded away, and leaves it alone", () => {
    const [{ layout }] = STEPS as [(typeof STEPS)[number]];
    const folded = collapseColumn(collapseColumn(layout, 0)!, 2)!;
    for (const { grid, main, list } of [
      at(folded, 1370),
      at(layout, 1370, 804, true),
    ]) {
      expect(list).toBeNull();
      const square = Math.min(grid.w, grid.h);
      expect(main!.x).toBeGreaterThanOrEqual(
        grid.x + (grid.w + square) / 2 - 1,
      );
    }
  });

  it("is nowhere when there is no room for it", () => {
    const [{ layout }] = STEPS as [(typeof STEPS)[number]];
    const folded = collapseColumn(collapseColumn(layout, 0)!, 2)!;
    expect(at(folded, 800, 900)).toMatchObject({ main: null, list: null });
  });
});
