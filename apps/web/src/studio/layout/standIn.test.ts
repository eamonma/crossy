import { describe, expect, it } from "vitest";
import type { PanelId } from "../contracts";
import { collapseColumn } from "./format";
import type { Layout } from "./format";
import { PRESETS, STEPS, presetById } from "./presets";
import { solve } from "./solve";
import { standInFor } from "./standIn";
import { BOOK } from "./testBook";

const solved = (layout: Layout) =>
  solve(layout, {
    width: 1440,
    height: 804,
    windowWidth: 1440,
    windowHeight: 900,
    gridSize: 15,
    panels: BOOK,
  });

describe("where a list opened over the layout stands", () => {
  it("is the list's own place in every step", () => {
    for (const { layout } of STEPS) {
      const at = solved(layout);
      const list = layout.cols[0]!.cells[0]!.on as PanelId;
      expect(standInFor(at).rect).toEqual(at.rects.get(list));
    }
  });

  it("never covers the grid while there is a panel to stand in", () => {
    for (const { id, layout } of PRESETS) {
      const at = solved(layout);
      const { rect } = standInFor(at);
      const grid = at.rects.get("grid")!;
      expect(
        rect.x + rect.w <= grid.x + 0.01 || rect.x >= grid.x + grid.w - 0.01,
        id,
      ).toBe(true);
    }
  });

  it("takes the other side when the list is folded away, and the room when both are", () => {
    const { layout } = presetById("fill")!;
    const one = collapseColumn(layout, 0)!;
    expect(standInFor(solved(one)).column).toBe(2);
    const both = collapseColumn(one, 2)!;
    expect(standInFor(solved(both))).toMatchObject({
      column: null,
      rect: { x: 0, h: 804 },
    });
  });
});
