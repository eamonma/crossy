// Layouts kept from before the steps shared one frame open without loss.
import { beforeEach, describe, expect, it } from "vitest";
import { BEFORE_STEPS } from "./beforeSteps.test-util";
import { panelsIn } from "./format";
import { LAYOUTS_KEY, createLayoutStore } from "./layoutStore";
import { STEPS, presetById } from "./presets";
import { BOOK } from "./testBook";

let kept: Map<string, string>;
const put = (value: object): void =>
  void kept.set(LAYOUTS_KEY, JSON.stringify(value));
beforeEach(() => {
  kept = new Map();
  put(BEFORE_STEPS);
});
const open = (puzzleId: string) =>
  createLayoutStore({
    puzzleId,
    first: "clues",
    panels: BOOK,
    storage: {
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
    },
    now: () => 0,
    newId: () => "new",
  });
const { yours } = BEFORE_STEPS;
/** Everything but where it came from, which can have gone. */
const looks = (layout: { cols: unknown }): unknown => layout.cols;

describe("layouts from before the steps", () => {
  it("every puzzle opens on the step of its layout's name, changed or not", () => {
    for (const [puzzle, step] of [
      ["in-theme", "theme"],
      ["in-fill", "fill"],
      ["in-todo", "fill"],
      ["in-clues", "clues"],
      ["in-review", "review"],
    ] as const)
      for (const was of [BEFORE_STEPS, { ...BEFORE_STEPS, yours: {} }]) {
        put(was);
        const state = open(puzzle).read();
        expect(state.current, puzzle).toBe(step);
        expect(panelsIn(state.layout)).toEqual(
          panelsIn(presetById(step)!.layout),
        );
      }
  });

  it("a changed Theme, Fill, Clues or Review is kept as it was, with the person's own", () => {
    const layouts = open("in-theme");
    for (const [name, was] of [
      ["Earlier Theme", yours.theme],
      ["Earlier Fill", yours.fill],
      ["Earlier Clues", yours.clues],
      ["Earlier Review", yours.review],
    ] as const) {
      const kept = layouts.read().saved.find((one) => one.name === name)!;
      layouts.select(kept.id);
      expect(looks(layouts.read().layout), name).toEqual(looks(was));
      expect(layouts.read().changed).toBe(false);
    }
    // The wide layout for clues is a preset of its own again.
    expect(layouts.layoutFor("allClueTools")).toEqual(
      presetById("allClueTools")!.layout,
    );
  });

  it("Fill and to do with other widths is the Fill step with those widths, and so is every step", () => {
    const layouts = open("in-todo");
    expect(layouts.read()).toMatchObject({ current: "fill", changed: true });
    for (const { id } of STEPS)
      expect(layouts.layoutFor(id).cols.map(({ w }) => w)).toEqual(
        yours.fillAndTodo.cols.map(({ w }) => w),
      );
    layouts.reset();
    for (const { id, layout } of STEPS)
      expect(layouts.layoutFor(id)).toEqual(layout);
  });

  it("Fill and to do with a panel moved is kept under its name", () => {
    const [todo, grid, fill] = yours.fillAndTodo.cols;
    const moved = { ...yours.fillAndTodo, cols: [grid, fill, todo] };
    put({ ...BEFORE_STEPS, yours: { fillAndTodo: moved } });
    const { saved, current } = open("in-todo").read();
    expect(current).toBe("fill");
    const old = saved.find(({ name }) => name === "Fill and to do")!;
    expect(looks(old.layout)).toEqual(looks(moved));
  });

  it("All fill tools, and a layout saved under a name, are as they were", () => {
    const tools = open("in-tools").read();
    expect(tools).toMatchObject({ current: "allFillTools", changed: true });
    expect(looks(tools.layout)).toEqual(looks(yours.allFillTools));
    const saved = open("in-saved");
    expect(saved.read().current).toBe("mine-1");
    expect(looks(saved.read().layout)).toEqual(
      looks(BEFORE_STEPS.saved[0]!.layout),
    );
    // It grew from a layout that has gone. Deleting it opens the one that took its place.
    saved.removeSaved("mine-1");
    expect(saved.read().current).toBe("fill");
  });

  it("a new puzzle opens on its first step, unless another layout was chosen for new puzzles", () => {
    // Theme is what every browser kept, chosen or not.
    expect(open("new").read().current).toBe("clues");
    put({ ...BEFORE_STEPS, home: "allFillTools" });
    expect(open("new").read().current).toBe("allFillTools");
    put({ ...BEFORE_STEPS, home: "review" });
    expect(open("new").read().current).toBe("review");
    put({ ...BEFORE_STEPS, home: "mine-1" });
    expect(open("new").read().current).toBe("mine-1");
  });

  it("nothing more happens the next time, and every panel is still somewhere", () => {
    const before = open("in-theme").read();
    open("in-theme").select("earlier-review");
    const again = open("in-theme").read();
    expect(again.saved).toEqual(before.saved);
    expect(again.current).toBe("earlier-review");
    open("in-theme").removeSaved("earlier-review");
    const { saved, current } = open("in-theme").read();
    expect(current).toBe("review");
    expect(saved.map(({ id }) => id)).toEqual([
      "mine-1",
      "earlier-theme",
      "earlier-fill",
      "earlier-clues",
    ]);
    for (const { layout } of again.saved)
      expect(panelsIn(layout)).toContain("grid");
  });
});
