// A saved layout survives renamed and removed panels, newer versions and plain damage, and every
// change keeps the rules: one grid, alone in its cell and never collapsed; one main column; no
// more columns or cells than fit.
import { describe, expect, it } from "vitest";
import {
  MAX_CELLS,
  MAX_COLUMNS,
  addPanel,
  bringToFront,
  closePanel,
  collapseColumn,
  collapsePanel,
  dock,
  movesFor,
  panelsIn,
  placeOf,
  readLayout,
  resetSize,
  sizeColumn,
} from "./format";
import type { Layout } from "./format";
import { PRESETS, phoneTabs, presetById } from "./presets";
import { BOOK } from "./testBook";

const IDS = [...BOOK.keys()];
const layoutOf = (id: string): Layout => presetById(id)!.layout;
const FILL = layoutOf("fill");
const TOOLS = layoutOf("allFillTools");

function expectLegal(layout: Layout | null): asserts layout is Layout {
  expect(layout).not.toBeNull();
  const ids = panelsIn(layout!);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toContain("grid");
  expect(layout!.cols.filter((c) => c.main)).toHaveLength(1);
  expect(layout!.cols.length).toBeLessThanOrEqual(MAX_COLUMNS);
  for (const column of layout!.cols) {
    expect(column.cells.length).toBeGreaterThan(0);
    expect(column.cells.length).toBeLessThanOrEqual(MAX_CELLS);
    for (const cell of column.cells) {
      expect(cell.tabs).toContain(cell.on);
      if (cell.tabs.includes("grid")) {
        expect(cell.tabs).toHaveLength(1);
        expect(cell.shut).toBeUndefined();
        expect(column.shut).toBeUndefined();
      }
    }
  }
}

describe("reading a saved layout", () => {
  it("reads back what was saved", () => {
    for (const { layout } of PRESETS) {
      expectLegal(layout);
      expect(
        readLayout(JSON.parse(JSON.stringify(layout)), FILL, BOOK),
      ).toEqual(layout);
    }
  });

  it("follows a renamed panel, drops a removed one, and closes up its place", () => {
    const old = {
      v: 1,
      from: "allFillTools",
      cols: [
        { w: null, cells: [{ h: 0.5, tabs: ["gone"], on: "gone" }] },
        {
          w: null,
          main: true,
          cells: [{ h: null, tabs: ["grid"], on: "grid" }],
        },
        {
          w: 0.3,
          cells: [
            { h: null, tabs: ["gone", "figures", "fill"], on: "figures" },
          ],
        },
      ],
    };
    const read = readLayout(old, FILL, BOOK);
    expectLegal(read);
    expect(read.cols).toHaveLength(2);
    expect(read.cols[1]).toEqual({
      w: 0.3,
      cells: [{ h: null, tabs: ["statistics", "fill"], on: "statistics" }],
    });
  });

  it("falls back to the preset for a newer version, damage, or nothing", () => {
    for (const raw of [
      { v: 9, cols: [] },
      { v: 1 },
      "nonsense",
      null,
      undefined,
      7,
      [],
    ])
      expect(readLayout(raw, FILL, BOOK)).toEqual(FILL);
  });

  it("puts the grid back, alone and open, whatever was saved", () => {
    const lost = readLayout(
      { v: 1, from: "fill", cols: [{ w: 0.3, cells: [{ tabs: ["todo"] }] }] },
      FILL,
      BOOK,
    );
    expectLegal(lost);
    const buried = readLayout(
      {
        v: 1,
        cols: [
          null,
          { cells: 4 },
          { cells: [null, { tabs: [] }, { tabs: [3] }] },
          {
            w: 7,
            shut: true,
            cells: [{ h: -2, tabs: ["grid", "fill", "fill"], shut: true }],
          },
          { cells: [{ tabs: ["todo"] }] },
          { cells: [{ tabs: ["problems"] }] },
          { cells: [{ tabs: ["clues"] }] },
          { cells: [{ tabs: ["themeEntries"] }, { tabs: ["statistics"] }] },
        ],
      },
      FILL,
      BOOK,
    );
    expectLegal(buried);
    expect(panelsIn(buried)).toHaveLength(7);
    expect(readLayout(buried, FILL, BOOK)).toEqual(buried);
  });
});

describe("changing a layout", () => {
  it("keeps every rule through any two moves from any layout", () => {
    for (const { layout } of PRESETS)
      for (const id of IDS)
        for (const { next } of movesFor(layout, id)) {
          expectLegal(next);
          expect(placeOf(next, id)).not.toBeNull();
          for (const second of IDS.slice(0, 3))
            for (const move of movesFor(next, second)) expectLegal(move.next);
        }
  });

  it("adds a hidden panel beside its own kind, and closes any but the grid", () => {
    for (const { layout } of PRESETS)
      for (const id of IDS) {
        if (id === "grid") expect(closePanel(layout, id)).toBeNull();
        else if (placeOf(layout, id) !== null) {
          const closed = closePanel(layout, id);
          expectLegal(closed);
          expect(placeOf(closed, id)).toBeNull();
        } else {
          const added = addPanel(layout, id, BOOK);
          expectLegal(added);
          expect(placeOf(added, id)).not.toBeNull();
        }
      }
    expect(addPanel(FILL, "statistics", BOOK)!.cols[1]!.cells).toHaveLength(2);
  });

  it("never tabs or collapses the grid", () => {
    expect(dock(FILL, "fill", { kind: "tab", ref: "grid" })).toBeNull();
    expect(dock(FILL, "grid", { kind: "tab", ref: "fill" })).toBeNull();
    expect(collapsePanel(FILL, "grid")).toBeNull();
    expect(collapseColumn(FILL, 0)).toBeNull();
  });

  it("does not offer the place a panel is already in", () => {
    expect(dock(FILL, "fill", { kind: "edge", side: "right" })).toBeNull();
  });

  it("folds a column to a rail once all its panels are collapsed, and opens one again", () => {
    const one = collapsePanel(TOOLS, "todo");
    expectLegal(one);
    expect(one.cols[0]!.cells[0]!.shut).toBe(true);
    const both = collapsePanel(one, "wordList");
    expectLegal(both);
    expect(both.cols[0]!.shut).toBe(true);
    const open = bringToFront(both, "wordList");
    expectLegal(open);
    expect(open.cols[0]!.shut).toBeUndefined();
  });

  it("resets a size, once there is one to reset", () => {
    expect(resetSize(TOOLS, "todo")).toBeNull();
    const wide = sizeColumn(TOOLS, 0, 0.4)!;
    expect(resetSize(wide, "todo")).toEqual(TOOLS);
  });

  it("changes nothing it was given", () => {
    const before = JSON.stringify(TOOLS);
    for (const id of IDS) {
      movesFor(TOOLS, id);
      closePanel(TOOLS, id);
      collapsePanel(TOOLS, id);
    }
    expect(JSON.stringify(TOOLS)).toBe(before);
  });
});

describe("the tabs on a phone", () => {
  it("are the preset's own, in its order, without panels a phone does not show", () => {
    expect(phoneTabs(TOOLS, BOOK)).toEqual(["fill", "statistics", "todo"]);
    expect(phoneTabs(layoutOf("review"), BOOK)).toEqual([
      "problems",
      "fill",
      "clues",
    ]);
  });

  it("stay when a panel is closed on a computer, and gain one that is added", () => {
    const closed = closePanel(TOOLS, "todo")!;
    expect(phoneTabs(closed, BOOK)).toContain("todo");
    const added = addPanel(FILL, "statistics", BOOK)!;
    expect(phoneTabs(added, BOOK)).toEqual(["fill", "statistics"]);
  });
});
