// What a maker does to a pattern by hand, and its colors by night.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Colors } from "@crossy/protocol/boards";
import type { Look } from "@crossy/protocol/studio";
import { Looks, apply, validate } from "../index";
import { draw } from "../testing";

const GRID = ["CAT", "O#E", "TEN"];
const OPEN_BY_NIGHT = "#303640";
const put = (k = 0): Look => Looks.putPattern(Looks.BARE, k, "p");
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
    expect(Looks.namePart(named, "p", "dots", "")).toEqual(put());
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
        const [night] = Looks.patternByNight([ground], undefined);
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
    const [brick, gap] = Looks.patternByNight(
      ["#a33628", "#2a1512"],
      undefined,
    );
    expect(strength(brick!)).toBeGreaterThanOrEqual(60);
    expect(bright(gap!)).toBeLessThan(bright(brick!));
  });

  it("lift iron off a ground that has gone too dark for it", () => {
    const [wall, iron] = Looks.patternByNight(
      ["#b9c4b5", "#1c2226"],
      undefined,
    );
    expect(bright(iron!)).toBeGreaterThan(bright(wall!));
  });

  it("show a mark on its ground that could be seen there by day", () => {
    fc.assert(
      fc.property(color, color, (ground, mark) => {
        fc.pre(Looks.contrast(ground, mark) >= 1.4);
        const [under, over] = Looks.patternByNight([ground, mark], undefined);
        expect(Looks.contrast(under!, over!)).toBeGreaterThanOrEqual(1.4);
      }),
    );
  });
});
