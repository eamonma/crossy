import { beforeEach, describe, expect, it, vi } from "vitest";
import { closePanel, dock, placeOf, sizeColumn } from "./format";
import { LAYOUTS_KEY, createLayoutStore } from "./layoutStore";
import { presetById } from "./presets";
import { BOOK } from "./testBook";

let kept: Map<string, string>;
let now: number;
beforeEach(() => {
  kept = new Map();
  now = 0;
});
const storage = {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
};
const open = (over: object = {}) => {
  let ids = 0;
  return createLayoutStore({
    puzzleId: "a",
    first: "theme",
    panels: BOOK,
    storage,
    now: () => (now += 5000),
    newId: () => `mine-${++ids}`,
    ...over,
  });
};
const FILL = presetById("fill")!.layout;

describe("a person's layouts", () => {
  it("open a new puzzle on the step it needs first, and a known one in the layout it was last used in", () => {
    const first = open();
    expect(first.read().current).toBe("theme");
    first.select("clues");
    expect(open().read().current).toBe("clues");
    const b = { puzzleId: "b", first: "fill" } as const;
    expect(open(b).read().current).toBe("fill");
    // Unless the maker has chosen one for new puzzles.
    first.setHome("allFillTools");
    expect(open(b).read().current).toBe("allFillTools");
    first.setHome(null);
    expect(open(b).read().current).toBe("fill");
  });

  it("keep a change to a preset as theirs, for every puzzle, without asking", () => {
    const layouts = open();
    layouts.select("fill");
    expect(layouts.read().changed).toBe(false);
    layouts.change(sizeColumn(FILL, 2, 0.4));
    expect(layouts.read().changed).toBe(true);
    const other = open({ puzzleId: "b" });
    other.select("fill");
    expect(other.read().layout.cols[2]!.w).toBe(0.4);
    expect(presetById("fill")!.layout.cols[2]!.w).toBeNull();
  });

  it("open with a panel still being made collapsed, so the grid has the room", () => {
    const panels = new Map(BOOK);
    panels.set("todo", { ...BOOK.get("todo")!, notReady: true });
    const layouts = open({ panels });
    layouts.select("fill");
    expect(layouts.read()).toMatchObject({ changed: false });
    expect(layouts.read().layout.cols[0]!.shut).toBe(true);
    layouts.show("todo");
    expect(layouts.read().layout.cols[0]!.shut).toBeUndefined();
  });

  it("reset to how they shipped, and Undo brings the change back", () => {
    const layouts = open();
    layouts.select("fill");
    layouts.change(sizeColumn(FILL, 2, 0.4));
    layouts.reset();
    expect(layouts.read()).toMatchObject({ changed: false, layout: FILL });
    layouts.undo();
    expect(layouts.read().layout.cols[2]!.w).toBe(0.4);
    layouts.undo();
    expect(layouts.read().changed).toBe(false);
    expect(layouts.read().undoAt).toBeNull();
    layouts.redo();
    expect(layouts.read().layout.cols[2]!.w).toBe(0.4);
  });

  it("are not changed once a panel is moved back by hand", () => {
    const layouts = open();
    layouts.select("fill");
    layouts.change(dock(FILL, "todo", { kind: "edge", side: "right" }));
    expect(layouts.read().changed).toBe(true);
    layouts.change(
      dock(layouts.read().layout, "todo", { kind: "edge", side: "left" }),
    );
    expect(layouts.read().changed).toBe(false);
  });

  it("count holding a key on a line as one step", () => {
    const layouts = open({ now: () => (now += 100) });
    layouts.select("fill");
    for (const w of [0.31, 0.32, 0.33])
      layouts.change(sizeColumn(FILL, 2, w), { join: "line" });
    layouts.undo();
    expect(layouts.read().layout).toEqual(FILL);
  });

  it("show a panel that is hidden, tabbed or collapsed, and leave a maximized one", () => {
    const layouts = open();
    layouts.select("fill");
    layouts.maximize("grid");
    layouts.show("statistics");
    expect(layouts.read().maximized).toBeNull();
    expect(placeOf(layouts.read().layout, "statistics")).not.toBeNull();
    layouts.close("statistics");
    expect(layouts.read().panels).not.toContain("statistics");
    layouts.maximize("fill");
    layouts.change(closePanel(layouts.read().layout, "fill"));
    expect(layouts.read().maximized).toBeNull();
  });

  it("can be saved under a name, which puts the preset back", () => {
    const layouts = open();
    layouts.select("fill");
    layouts.change(sizeColumn(FILL, 2, 0.4));
    expect(layouts.saveAs("Fill")).toBe(false);
    expect(layouts.saveAs(" Wide ")).toBe(true);
    expect(layouts.read()).toMatchObject({ current: "mine-1", changed: false });
    expect(layouts.layoutFor("fill")).toEqual(FILL);
    const again = open();
    expect(again.read().current).toBe("mine-1");
    expect(again.read().saved[0]!.name).toBe("Wide");
    again.change(sizeColumn(again.read().layout, 2, 0.5));
    expect(again.read().saved[0]!.layout.cols[2]!.w).toBe(0.5);
    // It is no step, so its sizes are its own.
    expect(again.layoutFor("fill")).toEqual(FILL);
    again.removeSaved("mine-1");
    expect(again.read()).toMatchObject({ current: "fill", saved: [] });
  });

  it("start from the presets when what was kept is damaged, or for a puzzle on a lost layout", () => {
    for (const damage of [
      "{",
      "7",
      '{"v":9}',
      '{"v":1,"yours":3,"saved":[1]}',
    ]) {
      kept.set(LAYOUTS_KEY, damage);
      expect(open().read()).toMatchObject({ current: "theme", saved: [] });
    }
    kept.set(LAYOUTS_KEY, '{"v":1,"perPuzzle":{"a":"lost"},"home":"lost"}');
    expect(open().read().current).toBe("theme");
  });

  it("do not write over a layout another tab changed meanwhile", () => {
    const [here, there] = [open(), open({ puzzleId: "b" })];
    here.select("fill");
    there.select("review");
    there.change(
      dock(there.read().layout, "problems", { kind: "edge", side: "right" }),
    );
    there.change(sizeColumn(there.read().layout, 1, 0.4));
    here.change(sizeColumn(FILL, 0, 0.35));
    const review = open().layoutFor("review");
    expect(placeOf(review, "problems")!.column).toBe(2);
    // Each side of the grid keeps the width it was last given, in whichever tab.
    expect(review.cols[1]!.w).toBe(0.4);
    expect(review.cols[2]!.w).toBe(0.35);
  });

  it("still work when the browser keeps nothing", () => {
    const refuses = {
      getItem: () => {
        throw new Error("no");
      },
      setItem: () => {
        throw new Error("no");
      },
    };
    const full = { getItem: () => null, setItem: refuses.setItem };
    for (const nothing of [null, refuses, full]) {
      const layouts = open({ storage: nothing });
      const told = vi.fn();
      layouts.subscribe(told);
      layouts.select("allFillTools");
      expect(told).toHaveBeenCalled();
      layouts.change(sizeColumn(layouts.read().layout, 2, 0.4));
      layouts.select("fill");
      layouts.change(sizeColumn(FILL, 2, 0.35));
      layouts.select("allFillTools");
      expect(layouts.read().layout.cols[2]!.w).toBe(0.4);
      expect(layouts.layoutFor("review").cols[2]!.w).toBe(0.35);
    }
  });
});
