// The four steps are one frame: whatever is done to the sizes in one, the grid is at the same point
// and the same size in all four.
import { beforeEach, describe, expect, it } from "vitest";
import { BOOK as REAL } from "../panels";
import { collapseColumn, dock, placeOf, sizeColumn } from "./format";
import { createLayoutStore } from "./layoutStore";
import type { LayoutStore } from "./layoutStore";
import { STEPS, presetById } from "./presets";
import { dragLine, solve } from "./solve";
import type { Desk } from "./solve";

let layouts: LayoutStore;
beforeEach(() => {
  let now = 0;
  layouts = createLayoutStore({
    puzzleId: "a",
    first: "fill",
    panels: REAL,
    storage: null,
    now: () => (now += 5000),
    newId: () => "mine",
  });
});
const DESKS = [
  [1440, 804],
  [1180, 724],
  [1920, 984],
  [1024, 672],
  [820, 1084],
] as const;
const deskOf = ([width, height]: readonly [number, number], gridSize = 15) =>
  ({
    width,
    height,
    windowWidth: width,
    windowHeight: height + 96,
    gridSize,
    panels: REAL,
  }) satisfies Desk;
const grid = (id: string, desk: Desk) =>
  solve(layouts.layoutFor(id), desk).rects.get("grid")!;
function expectStill(what: string): void {
  for (const size of DESKS)
    for (const squares of [5, 15, 21]) {
      const desk = deskOf(size, squares);
      for (const { id } of STEPS)
        expect(grid(id, desk), `${what}: ${id}, ${size.join(" by ")}`).toEqual(
          grid("fill", desk),
        );
    }
}
/** Drag a line in the step on screen, at a window 1440 wide. */
function drag(line: number, x: number): void {
  const desk = deskOf(DESKS[0]);
  const { layout } = layouts.read();
  const solved = solve(layout, desk);
  layouts.change(
    dragLine(layout, solved, solved.lines[line]!, { x, y: 0 }, true).layout,
  );
}

describe("the grid through the four steps", () => {
  it("stands still as they ship", () => expectStill("as shipped"));

  it("stands still after a line is dragged in any of them, at every window and grid", () => {
    for (const { id } of STEPS)
      for (const [line, x] of [
        [0, 340],
        [0, 190],
        [0, 150],
        [1, 820],
        [1, 1150],
      ] as const) {
        layouts.select(id);
        layouts.reset();
        drag(line, x);
        expectStill(`${id}, line ${line} to ${x}`);
        expect(layouts.read().changed).toBe(true);
      }
  });

  it("stands still when a panel beside it is folded away, and when it is opened again", () => {
    layouts.select("clues");
    layouts.change(collapseColumn(layouts.read().layout, 0));
    expectStill("the list folded");
    layouts.select("review");
    layouts.show("problems");
    expectStill("opened from Review");
    layouts.change(collapseColumn(layouts.read().layout, 2));
    expectStill("the entry folded");
  });

  it("Undo and Redo take the width back everywhere, and Reset does", () => {
    const shipped = STEPS.map(({ id }) => layouts.layoutFor(id));
    const now = () => STEPS.map(({ id }) => layouts.layoutFor(id));
    drag(0, 340);
    const wide = now();
    layouts.select("review");
    expect(layouts.read().changed).toBe(true);
    layouts.undo();
    expect(now()).toEqual(shipped);
    layouts.redo();
    expect(now()).toEqual(wide);
    layouts.select("theme");
    layouts.reset();
    expect(now()).toEqual(shipped);
    expect(layouts.read().changed).toBe(false);
    layouts.undo();
    expect(now()).toEqual(wide);
  });

  it("a panel moved in one step is that step's own, and the others keep still", () => {
    drag(0, 340);
    const others = () =>
      ["theme", "clues", "review"].map((id) => layouts.layoutFor(id));
    const before = others();
    layouts.change(
      dock(layouts.read().layout, "todo", { kind: "edge", side: "right" }),
    );
    expect(placeOf(layouts.read().layout, "todo")!.column).toBe(2);
    expect(others()).toEqual(before);
    // The list is as wide on the other side, and moving it is what Reset there takes back.
    expect(layouts.read().layout.cols[2]!.w).toBe(before[0]!.cols[0]!.w);
    layouts.select("clues");
    layouts.reset();
    expect(layouts.layoutFor("clues")).toEqual(presetById("clues")!.layout);
    expect(placeOf(layouts.layoutFor("fill"), "todo")!.column).toBe(2);
  });

  it("the other layouts keep sizes of their own", () => {
    drag(0, 340);
    const tools = presetById("allFillTools")!.layout;
    expect(layouts.layoutFor("allFillTools")).toEqual(tools);
    layouts.select("allFillTools");
    layouts.change(sizeColumn(tools, 0, 0.3));
    expect(layouts.layoutFor("fill").cols[0]!.w).toBeCloseTo(340 / 1440);
  });
});

describe("the tab in front", () => {
  const front = () => layouts.read().layout.cols[2]!.cells[0]!.on;
  it("is the step's own each time it is opened, and another is no change to the layout", () => {
    expect(front()).toBe("fill");
    layouts.front("clues");
    expect(front()).toBe("clues");
    expect(layouts.read()).toMatchObject({ changed: false, undoAt: null });
    layouts.select("review");
    expect(front()).toBe("clues");
    layouts.select("fill");
    expect(front()).toBe("fill");
    layouts.show("clues");
    layouts.select("fill");
    expect(front()).toBe("fill");
  });

  it("stays in front while a line is dragged, and when that is undone", () => {
    layouts.front("clues");
    drag(0, 340);
    expect(front()).toBe("clues");
    layouts.undo();
    expect(front()).toBe("clues");
  });
});
