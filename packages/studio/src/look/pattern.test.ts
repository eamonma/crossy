// What a maker does to a pattern by hand, and its colors by night.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { apart } from "@crossy/boards";
import type { Colors } from "@crossy/protocol/boards";
import type { Look, LookPattern } from "@crossy/protocol/studio";
import { Looks, apply, validate } from "../index";
import { draw } from "../testing";

const GRID = ["CAT", "O#E", "TEN"];
const OPEN_BY_NIGHT = "#303640";
const put = (k = 0): Look => Looks.putPattern(Looks.BARE, k, "p", "Dots");
const colorsOn = (look: Look, k: number): Colors =>
  Looks.readOf<Colors>(Looks.flatOf(look, k), "p", "colors");
/** A look with a second part, in colors 2 and 3. */
const withIvy = (): Look => {
  const look = put();
  const [thing] = look.things;
  const ivy = {
    id: "ivy",
    name: "Ivy",
    every: [
      {
        shape: "leaf",
        color: 2,
        n: [3, 11, 9, 3, 4],
        then: { color: 3 },
      },
    ],
  };
  return Looks.setOn(
    {
      ...look,
      things: [
        {
          ...thing!,
          pattern: {
            ...thing!.pattern!,
            parts: [...thing!.pattern!.parts, ivy],
          },
        },
      ],
    },
    0,
    {
      "p/colors": {
        day: ["#20303a", "#9fb2bd", "#3f9a3f", "#d2502e"],
        night: ["#10181d", "#6c7a83", "#2c6e2c", "#8a3620"],
      },
    },
  );
};

describe("a pattern by hand", () => {
  it("begins as dots on the black squares, and is a document's like any other thing", () => {
    for (const k of [0, 1]) {
      const look = put(k);
      const document = apply(draw({ grid: GRID }), { type: "setLook", look });
      expect(validate(document)).toEqual([]);
      expect(document.look).toEqual(look);
      expect(Looks.isThere(Looks.flatOf(look, 0), "p")).toBe(k === 0);
      const { things } = Looks.stripOf(look, document.grid);
      expect(things.map(({ on }) => on)).toEqual(["black"]);
    }
  });

  it("gives one part another color, and leaves every other color as it was", () => {
    const look = withIvy();
    const [thing] = look.things;
    const [, ivy] = thing!.pattern!.parts;
    expect(Looks.colorsOf(ivy!)).toEqual([2, 3]);
    const next = Looks.colorPattern(look, 0, thing!, 2, "#7755aa");
    expect(colorsOn(next, 0).day).toEqual([
      "#20303a",
      "#9fb2bd",
      "#7755aa",
      "#d2502e",
    ]);
    expect(next.things).toEqual(look.things);
  });

  it("colors a later board without the one before", () => {
    const look = withIvy();
    const next = Looks.colorPattern(look, 1, look.things[0]!, 2, "#7755aa");
    expect(colorsOn(next, 0)).toEqual(colorsOn(look, 0));
    expect(colorsOn(next, 1).day[2]).toBe("#7755aa");
  });

  it("names a part, and with no name has none", () => {
    const named = Looks.namePart(put(), "p", "dots", "Peas");
    expect(named.things[0]!.pattern!.parts[0]!.name).toBe("Peas");
    const nameless = Looks.namePart(named, "p", "dots", "");
    expect(nameless.things[0]!.pattern!.parts[0]).not.toHaveProperty("name");
  });

  it("takes a part off and leaves the others as they were", () => {
    const look = withIvy();
    const next = Looks.takePart(look, "p", "dots");
    expect(next.things[0]!.pattern!.parts).toEqual([
      look.things[0]!.pattern!.parts[1],
    ]);
    expect(next.boards).toEqual(look.boards);
    // With none left the black squares are one color.
    const bare = Looks.takePart(next, "p", "ivy");
    const document = draw({ grid: GRID, look: bare });
    expect(validate(document)).toEqual([]);
    expect(Looks.stripOf(bare, document.grid).things).toHaveLength(1);
  });
});

describe("a pattern's colors by night", () => {
  const block = (color: number, ...n: number[]) => ({
    shape: "block",
    color,
    n,
  });
  /** Color 1 on a fifth of each square. */
  const SPARE: LookPattern = {
    parts: [{ id: "a", every: [block(1, 0, 0, 12, 0, 12, 2.4, 0, 2.4)] }],
  };
  const color = fc
    .integer({ min: 0, max: 0xffffff })
    .map((v) => `#${v.toString(16).padStart(6, "0")}`);

  const bright = (hex: string): number => Looks.contrast(hex, "#000000");
  /** How far a color is from gray, of 255. */
  const strength = (hex: string): number => {
    const all = [1, 3, 5].map((at) =>
      Number.parseInt(hex.slice(at, at + 2), 16),
    );
    return Math.max(...all) - Math.min(...all);
  };

  it("keep a black square apart from an open one: darker, or of a color of its own", () => {
    fc.assert(
      fc.property(color, (ground) => {
        const [night] = Looks.patternByNight([ground], { parts: [] });
        if (strength(night!) >= 60) return;
        expect(bright(night!)).toBeLessThan(bright(OPEN_BY_NIGHT));
        expect(Looks.contrast(night!, OPEN_BY_NIGHT)).toBeGreaterThanOrEqual(
          1.45,
        );
      }),
      { examples: [["#b9c4b5"]] },
    );
  });

  it("leave red bricks red, and the gaps between them darker than the bricks", () => {
    const [brick, gap] = Looks.patternByNight(["#a33628", "#2a1512"], SPARE);
    expect(strength(brick!)).toBeGreaterThanOrEqual(60);
    expect(bright(gap!)).toBeLessThan(bright(brick!));
  });

  it("lift iron off a ground that has gone too dark for it", () => {
    const [wall, iron] = Looks.patternByNight(["#b9c4b5", "#1c2226"], SPARE);
    expect(bright(iron!)).toBeGreaterThan(bright(wall!));
  });

  it("tell a fence from an open square from far away, where its bars are half of what is seen", () => {
    const bars = [
      block(1, 1, 0, 4, 0, 4, 12, 1, 12),
      block(1, 7, 0, 10, 0, 10, 12, 7, 12),
    ];
    for (const [wall, iron] of [
      ["#b9c4b5", "#1c2226"],
      ["#20303a", "#9fb2bd"],
    ] as const) {
      const [under, over] = Looks.patternByNight([wall, iron], {
        parts: [{ id: "a", every: bars }],
      });
      // Half of each, as the eye adds them up from there.
      const middle = bright(under!) / 2 + bright(over!) / 2;
      expect(bright(OPEN_BY_NIGHT) / middle).toBeGreaterThan(1.1);
      expect(Looks.contrast(under!, over!)).toBeGreaterThan(1.15);
    }
  });

  it("leave ivy green, and rain falling", () => {
    const leaves = [block(1, 0, 0, 12, 0, 12, 8, 0, 8)];
    const [, ivy] = Looks.patternByNight(["#b9c4bd", "#3f8f45"], {
      parts: [{ id: "a", every: leaves }],
    });
    expect(strength(ivy!)).toBeGreaterThanOrEqual(35);
    const streaks = [1, 4, 7, 10].map((x) =>
      block(1, x, 0, x + 1.2, 0, x + 1.2, 12, x, 12),
    );
    const [cloud, rain] = Looks.patternByNight(["#3f5f78", "#bfe3f5"], {
      parts: [{ id: "a", every: streaks }],
    });
    expect(Looks.contrast(cloud!, rain!)).toBeGreaterThanOrEqual(1.55);
  });

  it("show a mark on its ground that could be seen there by day", () => {
    fc.assert(
      fc.property(color, color, (ground, mark) => {
        fc.pre(Looks.contrast(ground, mark) >= 1.4);
        const [under, over] = Looks.patternByNight([ground, mark], SPARE);
        expect(Looks.contrast(under!, over!)).toBeGreaterThanOrEqual(1.4);
      }),
    );
  });
});

describe("a pattern under the letters", () => {
  const rgb = (hex: string) =>
    [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [
      number,
      number,
      number,
    ];
  const OPEN = { day: "#fdfdfc", night: OPEN_BY_NIGHT } as const;
  const overOpen = (day: string[]): { look: Look; shown: Colors } => {
    const look = Looks.putPattern(Looks.BARE, 1, "p", "Dots");
    const [thing] = look.things;
    const on: Look = {
      ...look,
      things: [{ ...thing!, pattern: { ...thing!.pattern!, over: "open" } }],
    };
    const colors = {
      day,
      night: Looks.patternByNight(day, { over: "open", parts: [] }),
    };
    const dressed = Looks.setOn(on, 1, { "p/colors": colors });
    const { boards } = Looks.stripOf(dressed, draw({ grid: GRID }).grid);
    return { look: dressed, shown: boards[1]!.things!["p"]!.colors! };
  };

  it("is near the open square in every color, by day and by night, whatever a maker chose", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc
            .integer({ min: 0, max: 0xffffff })
            .map((v) => `#${v.toString(16).padStart(6, "0")}`),
          { minLength: 2, maxLength: 2 },
        ),
        (day) => {
          const { shown } = overOpen(day);
          for (const light of ["day", "night"] as const)
            for (const color of shown[light])
              expect(apart(rgb(color), rgb(OPEN[light]))).toBeLessThanOrEqual(
                light === "day" ? 0.115 : 0.085,
              );
        },
      ),
      { examples: [[["#5a2d1a", "#d8402f"]]], numRuns: 50 },
    );
  });
  it("keeps the colors as they were chosen, and a pale one is drawn as it is", () => {
    const { look, shown } = overOpen(["#5a2d1a", "#fff3df"]);
    expect(colorsOn(look, 1).day).toEqual(["#5a2d1a", "#fff3df"]);
    expect(shown.day[1]).toBe("#fff3df");
    expect(shown.day[0]).not.toBe("#5a2d1a");
  });
});
