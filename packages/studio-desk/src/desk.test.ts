// What a press goes through, over the real store and the real autofill session.
import { describe, expect, it } from "vitest";
import { createDesk } from "./desk";
import { createOwnWords } from "./kept/ownWords";
import { createSearchedPuzzles } from "./kept/searched";
import {
  drawing,
  drawn,
  fakeChoices,
  fakeFill,
  fakeStudio,
  testClock,
} from "./testing";
import type { FillPort } from "./contracts";
import type { Undoable } from "./actions/timeline";
import { createListeners } from "./store/listeners";

function setUp(
  rows: readonly string[],
  over: Partial<FillPort> = {},
  also: readonly Undoable[] = [],
) {
  let now = 0;
  const store = fakeStudio(drawn(rows), { now: () => (now += 100) });
  const desk = createDesk({
    store,
    also,
    fill: { ...fakeFill(), ...over },
    searched: createSearchedPuzzles(null),
    preferences: fakeChoices(),
    ownWords: createOwnWords(null),
    clock: testClock(),
    newSeed: () => 1,
  });
  desk.open();
  return {
    ...desk,
    store,
    grid: () => drawing(store.read().document),
    said: () => desk.says.read().map(({ kind, text }) => `${kind}: ${text}`),
  };
}
/** A search that never answers. */
const forever: Partial<FillPort> = {
  autofill: () => ({
    [Symbol.asyncIterator]: () => ({ next: () => new Promise(() => {}) }),
  }),
};
const settled = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};
const type = (
  { studio }: ReturnType<typeof setUp>,
  square: number,
  letter: string,
) => studio.run({ type: "fill", squares: [square], values: [letter] });

describe("Undo", () => {
  it("ends a search first, then takes back the last step, and nothing arrives after", async () => {
    const it = setUp(["...", "..."], forever);
    await settled();
    type(it, 0, "A");
    it.autofill.start();
    expect(it.autofill.run.read().status).toBe("working");
    it.studio.undo();
    expect(it.autofill.run.read().status).toBe("ended");
    expect(it.grid()).toEqual(["...", "..."]);
    await settled();
    expect(it.grid()).toEqual(["...", "..."]);
  });

  it("can end a search when there is no step to take back, and leaves Redo be", async () => {
    const it = setUp(["..."], forever);
    await settled();
    type(it, 0, "A");
    it.studio.undo();
    it.autofill.start();
    expect(it.timeline.canUndo()).toBe(true);
    expect(it.timeline.canRedo()).toBe(true);
    it.studio.undo();
    expect(it.timeline.canUndo()).toBe(false);
    it.studio.redo();
    expect(it.grid()).toEqual(["A.."]);
  });

  it("in news takes back the step it is about, or is not there", () => {
    const it = setUp(["CAT"]);
    it.studio.run({ type: "addThemeEntry", answer: "cat" });
    it.studio.run({ type: "clear", squares: [1] });
    expect(it.said()).toEqual(["news: CAT is no longer in the grid."]);
    type(it, 1, "O");
    expect(it.said()).toEqual([]);
    it.studio.undo();
    // Undo was asked for, so what it takes out is not news.
    it.studio.undo();
    it.studio.undo();
    it.studio.redo();
    it.studio.redo();
    expect(it.said()).toEqual([]);
    it.studio.undo();
    it.studio.run({ type: "clear", squares: [1] });
    it.says.read()[0]!.way!.run();
    expect(it.grid()).toEqual(["CAT"]);
  });

  it("takes back a step of something else, and that is a step news can be about", () => {
    const listeners = createListeners();
    let moved = false;
    const layout: Undoable = {
      undoAt: () => (moved ? 1e9 : null),
      redoAt: () => null,
      undo() {
        moved = false;
        listeners.tell();
      },
      redo: () => {},
      step: () => "moved",
      subscribe: listeners.subscribe,
    };
    const it = setUp(["..."], {}, [layout]);
    moved = true;
    listeners.tell();
    it.says.news({ text: "A panel closed.", undo: true });
    expect(it.said()).toEqual(["news: A panel closed."]);
    it.says.read()[0]!.way!.run();
    expect(moved).toBe(false);
    expect(it.said()).toEqual([]);
  });
});

describe("what left the grid", () => {
  it("is what the whole step took out, however many commands it was", () => {
    const it = setUp(["CAT"]);
    it.studio.run({ type: "addThemeEntry", answer: "cat" });
    const join = "one";
    it.studio.run({ type: "clear", squares: [0] }, { join });
    it.studio.run({ type: "clear", squares: [1] }, { join });
    expect(it.said()).toEqual(["news: CAT is no longer in the grid."]);
    it.studio.undo();
    it.studio.run({ type: "clear", squares: [0] }, { join: "two" });
    it.studio.run(
      { type: "fill", squares: [0], values: ["C"] },
      { join: "two" },
    );
    expect(it.said()).toEqual([]);
  });
});

describe("a change that a lock keeps out", () => {
  it("is refused with a way on, and the refusal goes at the next press", () => {
    const it = setUp(["CAT"]);
    it.studio.run({ type: "lock", squares: [0] });
    type(it, 0, "B");
    expect(it.said()).toEqual(["refusal: That square is locked."]);
    // A save is not a press.
    it.store.setSave({ status: "saving" });
    expect(it.said()).toHaveLength(1);
    it.says.read()[0]!.way!.run();
    expect(it.said()).toEqual([]);
    type(it, 0, "B");
    expect(it.grid()).toEqual(["BAT"]);
  });

  it("and any change is refused while the puzzle is open elsewhere", () => {
    const it = setUp(["CAT"]);
    it.store.setEditable(false);
    type(it, 0, "B");
    expect(it.said()).toEqual(["refusal: Open in another tab"]);
  });
});
