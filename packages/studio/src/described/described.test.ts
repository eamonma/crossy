// A described look: read as though anybody had written it, laid on a puzzle, and changed where a maker points.
import { overLimits } from "@crossy/boards";
import type { Colors } from "@crossy/protocol/boards";
import type {
  DescribedLook,
  Look,
  PatternPart,
  StudioDocument,
} from "@crossy/protocol/studio";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Described, Looks, apply, validate } from "../index";
import { draw } from "../testing";

const ROWS = ["CATCH", "O#E#A", "TENET", "A#T#S", "SEEMS"];
const document = draw({ grid: ROWS });
const { grid } = document;
const FENCE: DescribedLook = {
  name: "Fence",
  pattern: {
    round: 1,
    parts: [
      {
        id: "p1",
        name: "bars",
        every: [{ shape: "line", color: 1, n: [1, 3, 0, 3, 12] }],
      },
      { id: "p2", name: "rim", edge: [{ color: 2, at: 0.5, width: 1 }] },
      {
        id: "p3",
        name: "ivy",
        every: [{ shape: "leaf", color: 3, n: [3, 11, 9, 3, 4], later: true }],
      },
    ],
  },
  colors: ["#b9c4b4", "#1d2326", "#8fa3ab", "#5fae4b"],
  tints: [{ color: "#fdf3d8", where: "beside" }],
  ending: {
    spread: { parts: ["p3"], strength: 0.6 },
    tints: [{ color: "#dff0c8", where: { rows: [2] } }],
    lines: ["HEAT HAZE", "TEA"],
    steps: [
      { what: "pattern", way: "foot", ms: 2000 },
      { what: "spread", way: "foot", ms: 1500, together: true },
      { what: "tints", way: "left", ms: 1000 },
      { what: "wait", ms: 500 },
      { what: "line", ms: 1000 },
    ],
  },
};
const lay = (
  next: DescribedLook,
  look?: Look,
  at?: Described.PointedAt,
): Look => Described.layDescribed(look, next, grid, at ?? null);
/** As a puzzle keeps it, and sound. */
const kept = (look: Look): StudioDocument => {
  const next = apply(document, { type: "setLook", look });
  expect(validate(next)).toEqual([]);
  expect(overLimits(Looks.stripOf(look, grid))).toEqual([]);
  return next;
};
/** What a maker did by hand: squares of their own, letters that light, and a drawing under another name. */
const byHand = (): Look =>
  Looks.setOn(
    Looks.putOn(
      Looks.putOn(
        Looks.BARE,
        0,
        { id: "mine1", drawn: "squares", name: "Hearts" },
        { "open/0/0": "#ff0000" },
      ),
      1,
      { id: "mine2", drawn: "flowers" },
      { state: 1 },
    ),
    1,
    { "board/lit": { line: "CAT" } },
  );
/** Everything of a look that no description made. */
const handsOf = (look: Look): unknown => ({
  things: look.things.filter((thing) => !thing.look),
  boards: look.boards.map(({ id, own = {} }) => ({
    id,
    own: Object.fromEntries(
      Object.entries(own).filter(([key]) => !key.startsWith("described-")),
    ),
  })),
});

describe("reading a described look", () => {
  it("takes what is sound, whole", () => {
    expect(Described.readDescribed(FENCE)).toEqual(FENCE);
    expect(Described.readDescribed(JSON.parse(JSON.stringify(FENCE)))).toEqual(
      FENCE,
    );
  });
  it("takes nothing it does not know: no code, no address, no other field", () => {
    const more = {
      ...FENCE,
      onload: "alert(1)",
      picture: "https://example.com/a.png",
      ending: {
        ...FENCE.ending,
        html: "<b>",
        lines: ["<b>", "x".repeat(200), 7],
      },
    };
    const { lines: _lines, ...ending } = FENCE.ending!;
    void _lines;
    expect(Described.readDescribed(more)).toEqual({ ...FENCE, ending });
  });
  it("gives no name that is not one whole word, and never one name to two parts", () => {
    const names = (given: readonly unknown[]) =>
      Described.readDescribed({
        ...FENCE,
        pattern: {
          parts: given.map((name, i) => ({ id: `p${i}`, name, every: [] })),
        },
        ending: undefined,
      })!.pattern!.parts.map(({ name }) => name);
    expect(
      names([
        "chairs",
        "Chairs",
        "deck chairs",
        "<i>",
        "averyveryverylongname",
      ]),
    ).toEqual(["chairs", undefined, undefined, undefined, undefined]);
  });
  it("is nothing where nothing could be drawn", () => {
    for (const value of [
      null,
      "",
      [],
      {},
      { pattern: {} },
      { colors: ["red"], pattern: FENCE.pattern },
    ])
      expect(Described.readDescribed(value)).toBeNull();
  });
  it("never throws, and what it gives is always sound on a puzzle", () => {
    const junk = fc.jsonValue({ maxDepth: 3 });
    const keys = ["name", "pattern", "colors", "tints", "ending"] as const;
    fc.assert(
      fc.property(
        fc.constantFrom(...keys),
        junk,
        fc.constantFrom(
          "parts",
          "round",
          "ground",
          "spread",
          "tints",
          "steps",
          "line",
        ),
        junk,
        (key, value, inner, other) => {
          const near = { ...FENCE, [key]: value } as Record<string, unknown>;
          for (const of of ["pattern", "ending"])
            if (key !== of)
              near[of] = {
                ...(FENCE[of as "pattern"] as object),
                [inner]: other,
              };
          const read = Described.readDescribed(near);
          if (read !== null) kept(lay(read));
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("laying a described look", () => {
  it("dresses both boards, and says the same again when asked what was described", () => {
    const look = lay(FENCE);
    kept(look);
    expect(look.things.every((thing) => thing.look === true)).toBe(true);
    const said = Described.describedOf(look, grid)!;
    expect(said.pattern!.parts).toEqual(FENCE.pattern!.parts);
    expect([
      said.name,
      said.colors,
      said.ending!.lines?.[0],
      said.ending!.spread,
    ]).toEqual([FENCE.name, FENCE.colors, "TEA", FENCE.ending!.spread]);
    expect(said.ending!.steps).toEqual(FENCE.ending!.steps);
    expect(said.ending!.tints).toEqual([
      {
        color: "#dff0c8",
        where: { squares: ["2/0", "2/1", "2/2", "2/3", "2/4"] },
      },
    ]);
    // Said and laid again, nothing is different.
    expect(lay(Described.readDescribed(said)!, look)).toEqual(look);
  });
  it("leaves everything a maker made by hand as it was, to the byte", () => {
    const hand = byHand();
    const { ending: _ending, ...bare } = FENCE;
    void _ending;
    const dressed = lay(bare, hand);
    kept(dressed);
    expect(JSON.stringify(handsOf(dressed))).toBe(
      JSON.stringify(handsOf(hand)),
    );
    // And once more, when another look takes its place.
    const again = lay(
      { ...bare, colors: ["#000000", "#ffffff", "#ff0000", "#00ff00"] },
      dressed,
    );
    expect(JSON.stringify(handsOf(again))).toBe(JSON.stringify(handsOf(hand)));
    // With none, the maker's own is all there is.
    expect(JSON.stringify(handsOf(Looks.undress(again)))).toBe(
      JSON.stringify(handsOf(hand)),
    );
  });
  it("takes the place of a ready-made look", () => {
    const look = lay(FENCE, Looks.dress(undefined, "current"));
    expect(look.wears).toBeUndefined();
    expect(look.things.map(({ drawn }) => drawn)).not.toContain("river");
  });
  it("lights the first line that the grid can spell, and with none has no line and no time for one", () => {
    const lit = (lines: string[]) =>
      lay({
        ...FENCE,
        ending: {
          lines,
          steps: [
            { what: "pattern", ms: 2000 },
            { what: "line", ms: 3000 },
          ],
        },
      });
    const some = lit(["QUIZ NIGHT", "TEN CATS", "TEA"]);
    expect(Looks.litOf(Looks.flatOf(some, 1))!.line).toBe("TEN CATS");
    expect(some.boards[1]!.ms).toBe(5000);
    const none = lit(["QUIZ NIGHT"]);
    expect(Looks.litOf(Looks.flatOf(none, 1))).toBeNull();
    expect(none.boards[1]!.ms).toBe(2000);
  });
  it("makes a light the maker's own once they set it, and never takes that back", () => {
    const lit = lay({
      ...FENCE,
      ending: { dark: true, lines: ["TEA"], steps: [] },
    });
    const own = Looks.setOn(lit, 1, { "board/dark": 0.5 });
    const after = Looks.flatOf(
      lay({ ...FENCE, ending: { steps: [] } }, own),
      1,
    );
    expect(Looks.readOf(after, "board", "dark")).toBe(0.5);
    expect(Looks.litOf(after)).toBeNull();
  });
  it("takes back the lights and the line that came with the last ending", () => {
    const before = lay({
      ...FENCE,
      ending: { dark: true, lines: ["TEA"], steps: [] },
    });
    const after = lay({ ...FENCE, ending: { steps: [] } }, before);
    expect(Looks.litOf(Looks.flatOf(after, 1))).toBeNull();
    expect(Looks.readOf(Looks.flatOf(after, 1), "board", "dark")).toBe(0);
  });
  it("puts as much over the open squares as a room is sent", () => {
    const wide = draw({
      grid: Array.from({ length: 21 }, (_, r) =>
        r % 4 === 3 ? "ABCDE#FGHIJ#KLMNO#PQR" : "ABCDEFGHIJKLMNOPQRSTU",
      ),
    });
    const leaf = (i: number) => ({
      shape: "leaf",
      color: 1,
      n: [i, 9, i + 4, 2, 2],
      later: true as const,
    });
    const heavy: DescribedLook = {
      pattern: {
        parts: ["p1", "p2", "p3"].map((id, n) => ({
          id,
          every: [leaf(n), leaf(n + 3)],
        })),
      },
      colors: ["#123456", "#55aa55"],
      ending: {
        spread: { parts: ["p1", "p2", "p3"], strength: 0.5 },
        steps: [],
      },
    };
    const look = Described.layDescribed(undefined, heavy, wide.grid);
    expect(overLimits(Looks.stripOf(look, wide.grid))).toEqual([]);
    const over = look.things.find(({ pattern }) => pattern?.over === "open")!;
    expect(over.pattern!.parts.map(({ id }) => id)).toEqual(["p3"]);
  });
  it("finds the squares of an answer the maker named", () => {
    const look = lay({
      pattern: null,
      colors: [],
      ending: {
        tints: [{ color: "#ffd75e", where: { answer: "TENET" } }],
        steps: [],
      },
    });
    expect(
      Object.keys(look.boards[1]!.own!).filter((key) => key.includes("/open/")),
    ).toEqual([0, 1, 2, 3, 4].map((col) => `described-after/open/2/${col}`));
  });
});

describe("what is pointed at", () => {
  const partOf = (look: Look, id: string): PatternPart =>
    look.things
      .find((thing) => thing.pattern)!
      .pattern!.parts.find((part) => part.id === id)!;
  const colorsOn = (look: Look, k: number): Colors =>
    Looks.readOf<Colors>(Looks.flatOf(look, k), "described-pattern", "colors");

  it("is the only part that changes, whatever else comes back", () => {
    const look = Looks.putOn(lay(FENCE, byHand()), 1, {
      id: "mine3",
      drawn: "bee",
    });
    const thinner: DescribedLook = {
      // Everything is different here, and only the bars were asked about.
      name: "Hedge",
      pattern: {
        size: 2,
        parts: [
          {
            id: "p1",
            name: "bars",
            every: [
              { shape: "line", color: 1, n: [0.5, 3, 0, 3, 12] },
              { shape: "dot", color: 4, n: [3, 2, 1] },
            ],
          },
          { id: "p2", name: "rim", edge: [{ color: 2, at: 2, width: 3 }] },
        ],
      },
      colors: ["#ffffff", "#444444", "#ff00ff", "#00ffff", "#ffcc00"],
      ending: { dark: true, lines: ["HAT"], steps: [] },
    };
    const next = lay(thinner, look, { part: "p1" });
    kept(next);
    const without = (one: Look): string => {
      const copy = JSON.parse(JSON.stringify(one)) as Look;
      const mine = new Set([1, 4]);
      for (const thing of copy.things)
        if (thing.pattern)
          thing.pattern.parts = thing.pattern.parts.filter(
            ({ id }) => id !== "p1",
          );
      for (const { own } of copy.boards)
        for (const value of Object.values(own ?? {}))
          if (typeof value === "object" && value !== null && "day" in value)
            for (const light of ["day", "night"] as const)
              (value as { day: string[]; night: string[] })[light] = value[
                light
              ].filter((_, i) => !mine.has(i));
      return JSON.stringify(copy);
    };
    expect(without(next)).toBe(without(look));
    const bars = partOf(next, "p1").every!;
    expect(bars[0]!.n[0]).toBe(0.5);
    expect(bars.map(({ color }) => colorsOn(next, 0).day[color])).toEqual([
      "#444444",
      "#ffcc00",
    ]);
  });
  it("can go altogether", () => {
    const look = lay(FENCE);
    const next = lay({ ...FENCE, pattern: { parts: [] } }, look, {
      part: "p2",
    });
    expect(partOf(next, "p2")).toBeUndefined();
    expect([partOf(next, "p1"), partOf(next, "p3")]).toEqual([
      partOf(look, "p1"),
      partOf(look, "p3"),
    ]);
  });
  it("is nothing where the part is the maker's own or is not there", () => {
    const hand = Looks.putPattern(byHand(), 0, "mine4", "Dots");
    expect(lay(FENCE, hand, { part: "dots" })).toBe(hand);
  });
  it("is the only squares that change color", () => {
    const look = lay(FENCE, byHand());
    const red: DescribedLook = {
      pattern: null,
      colors: [],
      tints: [{ color: "#ffb0a0", where: "every" }],
    };
    const next = lay(red, look, { squares: ["2/0", "2/1"] });
    kept(next);
    const gone = (one: Look): string => {
      const copy = JSON.parse(JSON.stringify(one)) as Look;
      for (const { own } of copy.boards)
        for (const key of Object.keys(own ?? {}))
          if (/^described-(squares|after)\/open\/2\/[01]$/.test(key))
            delete own![key];
      return JSON.stringify(copy);
    };
    expect(gone(next)).toBe(gone(look));
    const before = Looks.flatOf(next, 0);
    expect(Looks.read(before, "described-squares/open/2/0")).toBe("#ffb0a0");
    expect(JSON.stringify(handsOf(next))).toBe(JSON.stringify(handsOf(look)));
  });
});
