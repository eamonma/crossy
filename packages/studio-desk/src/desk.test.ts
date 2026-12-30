// What a press goes through, over the real store and the real autofill session.
import fc from "fast-check";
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
import type { FillPort, FillResult } from "./contracts";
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

describe("Undo while autofill runs", () => {
  /** A search that says each thing when it is told to. */
  function scripted() {
    let say: ((result: IteratorResult<FillResult>) => void) | null = null;
    const answer = (value: FillResult) => say?.({ done: false, value });
    const autofill: FillPort["autofill"] = () => ({
      [Symbol.asyncIterator]: () => ({
        next: () => new Promise((heard) => (say = heard)),
      }),
    });
    return { autofill, answer };
  }
  const found: FillResult = {
    type: "result",
    requestId: "",
    ending: "filled",
    squares: Array.from({ length: 9 }, (_, i) => [i, "Z"] as const),
    filled: 6,
    entries: 6,
    trouble: null,
    hardest: [],
    ms: 1,
  };

  it("takes back what the maker sees last, whenever it comes, and nothing arrives after", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.tuple(
            fc.integer({ min: 0, max: 8 }),
            fc.constantFrom("A", "B", "C"),
          ),
          { minLength: 1, maxLength: 5 },
        ),
        // Undo comes before the answer, after it while the letters wait to be drawn, or once they are in.
        fc.constantFrom("searching", "waiting", "placed"),
        async (letters, when) => {
          const { autofill, answer } = scripted();
          const it = setUp(["...", "...", "..."], { autofill });
          let place = (): void => {};
          it.autofill.present((now) => {
            place = now;
          });
          await settled();
          const grids = [it.grid()];
          for (const [square, letter] of letters) {
            type(it, square, letter);
            if (it.grid().join() !== grids.at(-1)!.join())
              grids.push(it.grid());
          }
          it.autofill.start();
          await settled();
          if (when !== "searching") answer(found);
          await settled();
          if (when === "placed") place();
          it.studio.undo();
          // The letters that were found are a step, once they are found.
          const back = when === "searching" ? grids.at(-2) : grids.at(-1);
          expect(it.grid()).toEqual(back);
          answer(found);
          place();
          await settled();
          expect(it.grid()).toEqual(back);
          expect(it.autofill.run.read().status).toBe("ended");
        },
      ),
      { numRuns: 200 },
    );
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

describe("a theme entry that left the grid", () => {
  const two = (rows: string[]) => {
    const it = setUp(rows);
    for (const answer of ["cat", "dog"])
      it.studio.run({ type: "addThemeEntry", answer });
    return it;
  };

  it("is said with Undo for that step alone, and not once another is made", () => {
    const it = two(["CAT", "...", "DOG"]);
    type(it, 1, "U");
    expect(it.said()).toEqual(["news: CAT is no longer in the grid."]);
    type(it, 2, "B");
    // An Undo here would take the B, which is not what it says.
    expect(it.said()).toEqual([]);
    it.studio.undo();
    it.studio.undo();
    expect(it.grid()).toEqual(["CAT", "...", "DOG"]);
  });

  it("is said with the others that went with it", () => {
    const it = two(["CAT", "...", "DOG"]);
    it.studio.run({ type: "addBlock", squares: [0, 6], alone: true });
    expect(it.said()).toEqual(["news: CAT and DOG are no longer in the grid."]);
  });

  it("is not said when only the mark is taken off", () => {
    const it = two(["CAT", "...", "DOG"]);
    it.studio.run({ type: "removeThemeEntry", letters: "CAT" });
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
