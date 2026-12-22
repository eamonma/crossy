import { describe, expect, it } from "vitest";
import type { PanelId } from "../contracts";
import { movesFor, panelsIn } from "./format";
import { BOOK } from "./testBook";
import { PRESETS, STEPS, presetById } from "./presets";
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
const FILL = layoutOf("fill");
/** The Fill step on an ordinary window: the list, the grid, the entry. */
const [LIST, GRID, ENTRY] = [245, 756, 439];

describe("placing panels", () => {
  it("gives every layout as it ships the widths it was drawn with", () => {
    const widths = (id: string, d: Desk): number[] =>
      solve(layoutOf(id), d).columns.map((c) => Math.round(c.w));
    for (const { id } of STEPS)
      expect(widths(id, desk()), id).toEqual([LIST, GRID, ENTRY]);
    expect(widths("allFillTools", desk())).toEqual([LIST, GRID, ENTRY]);
    expect(widths("allClueTools", desk())).toEqual([490, 950]);
    const laptop = desk({
      width: 1280,
      height: 668,
      windowWidth: 1280,
      windowHeight: 720,
    });
    expect(widths("fill", laptop)).toEqual([232, 658, 390]);
  });

  it("keeps the grid's column where the app's sidebar takes from the window, and the entry's gives", () => {
    const beside = (width: number, height: number, sidebar = 48) =>
      solve(
        FILL,
        desk({
          width: width - sidebar,
          height: height - 96,
          windowWidth: width,
          windowHeight: height,
        }),
      ).columns.map((c) => Math.round(c.w));
    expect(beside(1440, 900, 0)).toEqual([LIST, GRID, ENTRY]);
    expect(beside(1440, 900)).toEqual([LIST, GRID, ENTRY - 48]);
    // As far down as the entry goes. The grid there is as tall as the window lets it be.
    expect(beside(1280, 800)).toEqual([232, 640, 360]);
    // The grid has more than it can use, so the entry keeps its own.
    expect(beside(1920, 1080)).toEqual([264, 1168, 440]);
  });

  it("fills the desk exactly, with nothing under its minimum", () => {
    for (const { layout } of PRESETS) {
      const solved = solve(layout, desk());
      expect(solved.columns.reduce((n, c) => n + c.w, 0)).toBeCloseTo(1440);
      expect(hasRoom(solved)).toBe(true);
      for (const id of panelsIn(layout)) {
        // One behind a tab has no place of its own.
        if (!solved.cells.some(({ on }) => on === id)) continue;
        const [w, h] = BOOK.get(id)!.minSize;
        expect(solved.rects.get(id)!.w).toBeGreaterThanOrEqual(w - 0.01);
        expect(solved.rects.get(id)!.h).toBeGreaterThanOrEqual(h - 0.01);
      }
    }
  });

  it("draws the grid square above a panel in All clue tools", () => {
    const { rects } = solve(layoutOf("allClueTools"), desk());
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
          // This one stacks the grid over a panel; the rest give it a column.
          if (id === "allClueTools") continue;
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
    const solved = solve(FILL, desk());
    expect(solved.rects.get("fill")!.y).toBe(TAB_ROW);
    expect(solved.rects.has("clues")).toBe(false);
    expect(solved.rects.get("grid")!.y).toBe(0);
    expect(solve(FILL, desk({ names: true })).rects.get("grid")!.y).toBe(
      TAB_ROW,
    );
  });

  it("gives a maximized panel all the room", () => {
    const solved = solve(FILL, desk({ maximized: "fill" }));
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
  const solved = solve(FILL, desk());
  const [left, right] = solved.lines;
  const drag = (line: typeof left, x: number, free = false) =>
    dragLine(FILL, solved, line!, { x, y: 0 }, free);
  const width = (id: PanelId, layout = FILL): number =>
    solve(layout, desk()).rects.get(id)!.w;

  it("moves the line to the pointer", () => {
    const { layout, landed } = drag(right, 900);
    expect(landed).toBeNull();
    expect(width("fill", layout)).toBeCloseTo(540);
  });

  it("lands on the default width, and Alt goes past it", () => {
    expect(drag(right, right!.x + 6)).toEqual({
      layout: FILL,
      landed: "default",
    });
    expect(width("fill", drag(right, right!.x + 6, true).layout)).toBeCloseTo(
      width("fill") - 6,
    );
  });

  it("lands where the grid is at full size", () => {
    // With the toolbar showing.
    const room = desk({ height: 804 });
    const before = solve(FILL, room);
    const x = LIST + 804 - 4;
    const { layout, landed } = dragLine(
      FILL,
      before,
      before.lines[1]!,
      { x, y: 0 },
      false,
    );
    expect(landed).toBe("gridFull");
    expect(solve(layout, room).rects.get("grid")!.w).toBeCloseTo(804);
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
    const tools = layoutOf("allFillTools");
    const before = solve(tools, desk());
    const line = before.lines.find((l) => l.kind === "row")!;
    const { layout } = dragLine(tools, before, line, { x: 0, y: 5000 }, true);
    expect(solve(layout, desk()).rects.get("wordList")!.h).toBeCloseTo(200);
  });

  it("says how far a line can go, for the keys and for a screen reader", () => {
    expect(rangeOf(FILL, solved, left!)).toMatchObject({
      panel: "todo",
      min: 232,
      before: true,
    });
    const range = rangeOf(FILL, solved, right!);
    expect(range).toMatchObject({ panel: "fill", min: 360, before: false });
    expect(range.max).toBeCloseTo(ENTRY + GRID - 300, 0);
  });
});
