import { describe, expect, it } from "vitest";
import type { PanelId } from "../contracts";
import { dock, movesFor, panelsIn } from "./format";
import { BOOK } from "./testBook";
import { PRESETS, presetById } from "./presets";
import {
  RAIL,
  TAB_ROW,
  dragLine,
  gridMinimum,
  hasRoom,
  rangeOf,
  solve,
} from "./solve";
import type { Desk } from "./solve";

const desk = (over: Partial<Desk> = {}): Desk => ({
  width: 1440,
  height: 848,
  windowWidth: 1440,
  windowHeight: 900,
  gridSize: 15,
  panels: BOOK,
  ...over,
});
const layoutOf = (id: string) => presetById(id)!.layout;
const TODO = layoutOf("fillAndTodo");

describe("placing panels", () => {
  it("gives every layout as it ships the widths it was drawn with", () => {
    const widths = (id: string, d: Desk): number[] =>
      solve(layoutOf(id), d).columns.map((c) => Math.round(c.w));
    expect(widths("theme", desk())).toEqual([389, 1051]);
    expect(widths("fill", desk())).toEqual([1001, 439]);
    expect(widths("fillAndTodo", desk())).toEqual([184, 817, 439]);
    expect(widths("clues", desk())).toEqual([490, 950]);
    const laptop = desk({
      width: 1280,
      height: 668,
      windowWidth: 1280,
      windowHeight: 720,
    });
    expect(widths("fillAndTodo", laptop)).toEqual([232, 658, 390]);
  });

  it("fills the desk exactly, with nothing under its minimum", () => {
    for (const { layout } of PRESETS) {
      const solved = solve(layout, desk());
      expect(solved.columns.reduce((n, c) => n + c.w, 0)).toBeCloseTo(1440);
      expect(hasRoom(solved)).toBe(true);
      for (const id of panelsIn(layout)) {
        const [w, h] = BOOK.get(id)!.minSize;
        expect(solved.rects.get(id)!.w).toBeGreaterThanOrEqual(w - 0.01);
        expect(solved.rects.get(id)!.h).toBeGreaterThanOrEqual(h - 0.01);
      }
    }
  });

  it("draws the grid square above a panel in the Clues layout", () => {
    const { rects } = solve(layoutOf("clues"), desk());
    expect(rects.get("grid")!.h).toBeCloseTo(rects.get("grid")!.w);
  });

  it("holds the grid at 20 points a square, and never under 300", () => {
    expect([5, 15, 21].map(gridMinimum)).toEqual([300, 300, 420]);
    for (const [gridSize, least] of [
      [15, 300],
      [21, 420],
    ] as const)
      for (const width of [1440, 1100, 940, 820]) {
        const small = desk({
          width,
          windowWidth: width,
          height: 520,
          windowHeight: 572,
          gridSize,
        });
        for (const { id, layout } of PRESETS) {
          // Clues stacks the grid over a panel; the rest give it a column.
          if (id === "clues") continue;
          const grid = solve(layout, small).rects.get("grid")!;
          expect(grid.w, `${id} at ${width}`).toBeGreaterThanOrEqual(least - 1);
        }
      }
  });

  it("folds the column furthest from the grid first when there is no room", () => {
    const solved = solve(
      layoutOf("allFillTools"),
      desk({ width: 620, windowWidth: 620 }),
    );
    expect(solved.columns.some((c) => c.tight && c.w === RAIL)).toBe(true);
    expect(solved.rects.get("grid")!.w).toBeGreaterThanOrEqual(299);
    expect(hasRoom(solved)).toBe(false);
  });

  it("leaves room for a row of names over tabs, and over everything while editing", () => {
    const tabbed = dock(TODO, "todo", { kind: "tab", ref: "fill" })!;
    const solved = solve(tabbed, desk());
    expect(solved.rects.get("todo")!.y).toBe(TAB_ROW);
    expect(solved.rects.has("fill")).toBe(false);
    expect(solve(TODO, desk({ names: true })).rects.get("grid")!.y).toBe(
      TAB_ROW,
    );
  });

  it("gives a maximized panel all the room", () => {
    const solved = solve(TODO, desk({ maximized: "fill" }));
    expect([...solved.rects]).toEqual([
      ["fill", { x: 0, y: 0, w: 1440, h: 848 }],
    ]);
  });

  it("keeps the grid's minimum after every move it would offer", () => {
    for (const { layout } of PRESETS)
      for (const id of BOOK.keys())
        for (const { next } of movesFor(layout, id)) {
          const solved = solve(next, desk());
          if (!hasRoom(solved)) continue;
          const grid = solved.rects.get("grid")!;
          expect(Math.min(grid.w, grid.h)).toBeGreaterThanOrEqual(299.5);
          expect(solved.rects.has(id)).toBe(true);
        }
  });
});

describe("dragging a line", () => {
  const solved = solve(TODO, desk());
  const [left, right] = solved.lines;
  const drag = (line: typeof left, x: number, free = false) =>
    dragLine(TODO, solved, line!, { x, y: 0 }, free);
  const width = (id: PanelId, layout = TODO): number =>
    solve(layout, desk()).rects.get(id)!.w;

  it("moves the line to the pointer", () => {
    const { layout, landed } = drag(right, 900);
    expect(landed).toBeNull();
    expect(width("fill", layout)).toBeCloseTo(540);
  });

  it("lands on the default width, and Alt goes past it", () => {
    expect(drag(right, right!.x + 6)).toEqual({
      layout: TODO,
      landed: "default",
    });
    expect(width("fill", drag(right, right!.x + 6, true).layout)).toBeCloseTo(
      width("fill") - 6,
    );
  });

  it("lands where the grid is at full size", () => {
    const { layout, landed } = drag(right, 184 + 848 - 4);
    expect(landed).toBe("gridFull");
    expect(width("grid", layout)).toBeCloseTo(848);
  });

  it("stops at the grid's minimum", () => {
    expect(width("grid", drag(right, 0, true).layout)).toBeCloseTo(300);
  });

  it("collapses a side column dragged well past its minimum", () => {
    const { layout, landed } = drag(left, 20);
    expect(landed).toBe("collapse");
    expect(layout.cols[0]!.shut).toBe(true);
  });

  it("stops a line between two cells at the lower one's minimum", () => {
    const review = layoutOf("review");
    const before = solve(review, desk());
    const line = before.lines.find((l) => l.kind === "row")!;
    const { layout } = dragLine(review, before, line, { x: 0, y: 5000 }, true);
    expect(solve(layout, desk()).rects.get("fill")!.h).toBeCloseTo(240);
  });

  it("says how far a line can go, for the keys and for a screen reader", () => {
    expect(rangeOf(TODO, solved, left!)).toMatchObject({
      panel: "todo",
      min: 168,
      before: true,
    });
    const range = rangeOf(TODO, solved, right!);
    expect(range).toMatchObject({ panel: "fill", min: 300, before: false });
    expect(range.max).toBeCloseTo(439.2 + 817 - 300, 0);
  });
});
