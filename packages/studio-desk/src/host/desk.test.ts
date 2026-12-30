// What crosses between an app and the desk.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { drawn } from "../testing";
import { createDeskProgram } from "./desk";
import type { Ask, Press, Told } from "./desk";
import { createFillerProgram } from "./fillerProgram";
import { read, write } from "./json";

function setUp(rows: readonly string[], options: object = {}) {
  const told: [Told, string][] = [];
  let ids = 0;
  const desk = createDeskProgram({
    tell: (what, text) => void told.push([what, text]),
    now: () => 0,
    elapsed: () => 0,
    newId: () => `id-${++ids}`,
    newSeed: () => 1,
  });
  const document = drawn(rows, { themeEntries: ["cat"] });
  desk.open(write({ id: "p", document, ...options }));
  return {
    desk,
    told,
    press: (press: Press) =>
      JSON.parse(desk.press(write(press))) as {
        changed: boolean;
        refused: string | null;
      },
    read: (ask?: Ask) =>
      JSON.parse(desk.read(ask && write(ask))) as Record<string, unknown>,
  };
}
type Versions = NonNullable<Ask["have"]>;
const ALL = ["puzzle", "place", "hand", "says", "autofill", "words", "clues"];

const square = fc.integer({ min: 0, max: 8 });
const press: fc.Arbitrary<Press> = fc.oneof(
  fc.record({
    do: fc.constant("key" as const),
    key: fc.constantFrom("A", "C", "Backspace", ".", "Tab", " ", "ArrowDown"),
  }),
  fc.record({ do: fc.constant("square" as const), square }),
  fc.record({
    do: fc.constant("area" as const),
    anchor: square,
    focus: square,
  }),
  fc.record({
    do: fc.constant("draw" as const),
    adding: fc.boolean(),
    squares: fc.uniqueArray(square, { minLength: 1, maxLength: 3 }),
  }),
  fc.record({
    do: fc.constant("command" as const),
    id: fc.constantFrom(
      "history.undo",
      "history.redo",
      "tool.blackSquares",
      "tool.select",
      "fill.clearEntry",
      "locks.entry",
      "hand.place",
      "hand.turn",
      "hand.cancel",
      "select.squares",
      "words.exclude",
    ),
  }),
  fc.record({ do: fc.constant("lift" as const), letters: fc.constant("CAT") }),
  fc.record({ do: fc.constant("hold" as const), row: square, col: square }),
  fc.record({ do: fc.constant("entry" as const), entry: square }),
  fc.record({ do: fc.constant("nextEntry" as const), by: fc.constant(1) }),
  fc.record({ do: fc.constant("word" as const), word: fc.constant("CAT") }),
  fc.record({ do: fc.constant("tryWord" as const), word: fc.constant("ACE") }),
  fc.record({ do: fc.constant("listWords" as const), limit: fc.constant(9) }),
  fc.record({
    do: fc.constant("writeClue" as const),
    text: fc.constantFrom("Pet", "See 1-Across", " "),
  }),
  fc.record({ do: fc.constant("nameEntry" as const), caret: square }),
  fc.record({ do: fc.constant("leaveClue" as const) }),
) as fc.Arbitrary<Press>;

describe("what an app reads", () => {
  it("is only what has changed, and together that is all of it", () => {
    fc.assert(
      fc.property(fc.array(press, { maxLength: 25 }), (presses) => {
        const it = setUp(["CAT", "...", "..."]);
        const known: Record<string, unknown> = {};
        let have: Versions = {};
        const catchUp = () => {
          const { versions, ...parts } = it.read({ have });
          have = versions as Versions;
          Object.assign(known, parts);
        };
        catchUp();
        for (const one of presses) {
          it.press(one);
          catchUp();
        }
        const all = it.read();
        for (const part of ALL) expect(known[part], part).toEqual(all[part]);
        // What is remembered from one letter to the next is what a desk that remembers nothing finds.
        const { document } = it.desk;
        const fresh = setUp(["."]);
        fresh.desk.open(write({ id: "p", document: JSON.parse(document()) }));
        expect(all["puzzle"]).toEqual(fresh.read()["puzzle"]);
      }),
      { numRuns: 300 },
    );
  });

  it("leaves out what the app has, and typing a letter does not send the hand or the search again", () => {
    const it = setUp(["...", "..."]);
    const { versions } = it.read();
    it.press({ do: "key", key: "A" });
    const now = it.read({ have: versions as Versions });
    expect(Object.keys(now).sort()).not.toContain("hand");
    expect(now).toHaveProperty("puzzle");
    expect(now).toHaveProperty("place");
  });

  it("is told of once, until it is read", () => {
    const it = setUp(["...", "..."]);
    it.read();
    it.told.length = 0;
    it.press({ do: "key", key: "A" });
    it.press({ do: "key", key: "B" });
    const count = (what: Told) =>
      it.told.filter(([one]) => one === what).length;
    expect(count("changed")).toBe(1);
    expect(count("save")).toBe(2);
    it.read();
    it.press({ do: "key", key: "C" });
    expect(count("changed")).toBe(2);
  });
});

describe("opening", () => {
  it("says why a puzzle cannot be opened", () => {
    const { desk } = setUp(["..."]);
    expect(desk.open(write({ id: "q", document: {} }))).toBe(
      '{"ok":false,"why":"damaged"}',
    );
    const document = { ...drawn(["..."]), schemaVersion: 99 };
    expect(desk.open(write({ id: "q", document }))).toBe(
      '{"ok":false,"why":"madeByNewer"}',
    );
  });

  it("goes on from what was kept: the steps, the cursor and the words left out for good", () => {
    const first = setUp(["CAT", "...", "..."]);
    first.press({ do: "entry", entry: 0 });
    first.press({ do: "command", id: "words.excludeAlways" });
    first.press({ do: "square", square: 4 });
    first.press({ do: "key", key: "B" });
    const kept = Object.fromEntries(
      first.told
        .filter(([what]) => what === "keep")
        .map(([, text]) => {
          const { key, value } = JSON.parse(text) as Record<string, string>;
          return [key, value];
        }),
    );
    const next = setUp(["..."]);
    next.desk.open(
      write({
        id: "p",
        document: JSON.parse(first.desk.document()),
        history: JSON.parse(first.desk.history()),
        cursor: 5,
        kept,
      }),
    );
    expect(next.read()).toMatchObject({ place: { cursor: 5 } });
    next.press({ do: "entry", entry: 0 });
    const [row] = next.read({ commands: ["words.exclude"] })["commands"] as {
      title: string;
    }[];
    expect(row!.title).toBe("Allow CAT");
    next.press({ do: "command", id: "history.undo" });
    expect(next.read()).toMatchObject({
      puzzle: { letters: ["C", "A", "T", "", "", "", "", "", ""] },
    });
  });

  it("takes the puzzle as another device left it, with nothing to undo", () => {
    const it = setUp(["CAT", "...", "..."]);
    it.press({ do: "key", key: "B" });
    it.desk.hear("document", write({ document: drawn(["DOG", "...", "..."]) }));
    expect(it.press({ do: "command", id: "history.undo" })).toEqual({
      changed: false,
      refused: "Nothing to undo",
    });
    it.desk.hear("editable", "false");
    expect(it.press({ do: "key", key: "B" }).refused).toBe(
      "Open in another tab",
    );
  });
});

describe("the filler", () => {
  it("is one for every puzzle that is opened, and hears of a choice about words", async () => {
    const it = setUp(["...", "..."]);
    const loads = () =>
      it.told.filter(
        ([what, text]) => what === "filler" && text.includes('"load"'),
      ).length;
    await Promise.resolve();
    it.desk.open(write({ id: "q", document: drawn(["..."]) }));
    await Promise.resolve();
    expect(loads()).toBe(1);
    expect(it.told.map(([what]) => what)).not.toContain("fillerEnds");
    it.desk.hear("choices", '{"crudeWords":true}');
    it.desk.close();
    // What was on its way when the puzzle closed goes nowhere.
    it.desk.hear("time", "1");
  });

  it("and typing goes by what the person chose", () => {
    const it = setUp(["CAT", "...", "..."], { cursor: 0 });
    it.desk.hear(
      "choices",
      write({
        typing: {
          skipFilledInWord: true,
          endOfWord: "first-blank",
          backspaceIntoPreviousWord: false,
          space: "switch-direction",
          skipFinishedClues: true,
        },
      }),
    );
    it.press({ do: "key", key: " " });
    expect(it.read()).toMatchObject({
      place: { cursor: 0, direction: "down" },
    });
  });
});

describe("a trace", () => {
  it("crosses as lists of numbers and comes back as it was", () => {
    const trace = { records: Int32Array.from([1, -2, 3]), words: ["CAT"] };
    expect(write({ trace })).toBe(
      '{"trace":{"records":{"i32":[1,-2,3]},"words":["CAT"]}}',
    );
    expect(read(write({ trace }))).toEqual({ trace });
  });

  it("is told as a story from the step an app has got to", async () => {
    const it = setUp(["...", "...", "..."], { draws: true });
    const later: (() => void)[] = [];
    let ticks = 0;
    const filler = createFillerProgram({
      send: (text) => it.desk.hear("filler", text),
      elapsed: () => (ticks += 1),
      later: (run) => void later.push(run),
    });
    filler.loadWords('{"CAT":60,"ORE":60,"WET":60,"COW":60,"ARE":60,"TET":60}');
    const settle = async () => {
      for (let i = 0; i < 400; i += 1) {
        await Promise.resolve();
        const at = it.told.findIndex(([what]) => what === "filler");
        if (at >= 0) filler.hear(it.told.splice(at, 1)[0]![1]);
        later.shift()?.();
      }
    };
    await settle();
    it.press({ do: "command", id: "autofill.grid" });
    await settle();
    interface Story {
      steps: number[];
      next: number;
      entries: number[][] | null;
      settled: number[] | null;
    }
    const whole = it.read({ parts: [], story: 0 })["story"] as Story;
    expect(whole.entries).toHaveLength(6);
    // Every square has the letter it ends with from some step on.
    expect(whole.settled!.every((step) => step >= 0)).toBe(true);
    expect(whole.next).toBeGreaterThan(0);
    const rest = it.read({ parts: [], story: whole.next })["story"] as Story;
    expect(rest).toMatchObject({ steps: [], next: whole.next, entries: null });
    // They are drawn, and then they are in the puzzle.
    expect(it.press({ do: "placed" }).changed).toBe(true);
  });
});
