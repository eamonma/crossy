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
  it("a changed Theme, Fill or Review is kept under its name, and its puzzles open in it", () => {
    for (const [puzzle, name, was] of [
      ["in-theme", "Earlier Theme", yours.theme],
      ["in-fill", "Earlier Fill", yours.fill],
      ["in-review", "Earlier Review", yours.review],
    ] as const) {
      const state = open(puzzle).read();
      expect(looks(state.layout), name).toEqual(looks(was));
      expect(state.saved.find(({ id }) => id === state.current)?.name).toBe(
        name,
      );
      expect(state.changed).toBe(false);
    }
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
    const { layout, saved, current } = open("in-todo").read();
    expect(looks(layout)).toEqual(looks(moved));
    expect(saved.find(({ id }) => id === current)?.name).toBe("Fill and to do");
  });

  it("the wide layout for clues is All clue tools now, with the person's changes", () => {
    const { current, layout, changed } = open("in-clues").read();
    expect([current, changed]).toEqual(["allClueTools", true]);
    expect(looks(layout)).toEqual(looks(yours.clues));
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

  it("a layout nobody changed is the step of its name, or the one that took its place", () => {
    put({ ...BEFORE_STEPS, yours: {} });
    for (const [puzzle, step] of [
      ["in-theme", "theme"],
      ["in-todo", "fill"],
      ["in-clues", "clues"],
      ["in-review", "review"],
    ] as const)
      expect(open(puzzle).read()).toMatchObject({
        current: step,
        layout: presetById(step)!.layout,
        changed: false,
      });
  });

  it("a new puzzle opens on its first step, unless another layout was chosen for new puzzles", () => {
    // Theme is what every browser kept, chosen or not.
    expect(open("new").read().current).toBe("clues");
    put({ ...BEFORE_STEPS, home: "allFillTools" });
    expect(open("new").read().current).toBe("allFillTools");
    put({ ...BEFORE_STEPS, home: "review" });
    expect(open("new").read().current).toBe("earlier-review");
  });

  it("nothing more happens the next time, and every panel is still somewhere", () => {
    const before = open("in-theme").read();
    open("in-theme").select("review");
    const again = open("in-review").read();
    expect(again.saved).toEqual(before.saved);
    expect(again.current).toBe("earlier-review");
    open("in-review").removeSaved("earlier-review");
    expect(
      open("in-review")
        .read()
        .saved.map(({ id }) => id),
    ).toEqual(["mine-1", "earlier-theme", "earlier-fill"]);
    for (const { layout } of again.saved)
      expect(panelsIn(layout)).toContain("grid");
  });
});
