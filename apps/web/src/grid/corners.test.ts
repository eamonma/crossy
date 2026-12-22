// The corner rule (design/studio/GRID.md section 7): one glyph a corner, the highest rank wins,
// type gives way to shape when squares are small. The glyphs here are the test's own: the rule
// knows no board's marks.
import { describe, expect, it } from "vitest";
import { crowded, PLACE, resolveCorners, TYPE_FLOOR_PX } from "./corners";
import type { Claim, GlyphDef } from "./corners";
import { UNIT } from "./units";

type Kind = "number" | "cross" | "dot" | "count" | "notch" | "badge" | "puck";
const draw = () => null;
const glyphs: Record<Kind, GlyphDef<Kind>> = {
  number: { corner: "number", rank: 1, draw },
  cross: { corner: "signal", rank: 5, draw },
  dot: { corner: "signal", rank: 4, draw },
  count: {
    corner: "signal",
    rank: 2,
    type: 8,
    fallback: (claim) => (Number(claim.text) <= 3 ? "dot" : undefined),
    draw,
  },
  notch: { corner: "tip", rank: 1, draw },
  badge: { corner: "people", rank: 2, draw },
  puck: { corner: "people", rank: 1, draw },
};
/** Large enough that an 8-unit count reaches the floor exactly. */
const LARGE = TYPE_FLOOR_PX / 8;
const drawn = (claims: Claim<Kind>[], scale = LARGE) =>
  resolveCorners(claims, glyphs, scale).map((c) => `${c.square}:${c.kind}`);

describe("the corner rule", () => {
  it("draws one glyph a corner, the highest rank, whichever claimed first", () => {
    const cross = { square: 4, kind: "cross" } as const;
    const count = { square: 4, kind: "count", text: "9" } as const;
    expect(drawn([count, cross])).toEqual(["4:cross"]);
    expect(drawn([cross, count])).toEqual(["4:cross"]);
  });

  it("corners do not compete with each other, and squares do not either", () => {
    expect(
      drawn([
        { square: 7, kind: "puck" },
        { square: 4, kind: "puck" },
        { square: 4, kind: "notch" },
        { square: 4, kind: "cross" },
        { square: 4, kind: "number", text: "12" },
      ]),
    ).toEqual(["4:number", "4:cross", "4:notch", "4:puck", "7:puck"]);
  });

  it("the first of two equal claims keeps the corner", () => {
    const [kept] = resolveCorners(
      [
        { square: 0, kind: "puck", text: "A" },
        { square: 0, kind: "puck", text: "B" },
      ],
      glyphs,
      LARGE,
    );
    expect(kept?.text).toBe("A");
  });

  it("the order is stable whatever order the features claim in", () => {
    const claims: Claim<Kind>[] = [
      { square: 1, kind: "notch" },
      { square: 0, kind: "badge" },
      { square: 0, kind: "number", text: "1" },
    ];
    expect(drawn([...claims].reverse())).toEqual(drawn(claims));
  });
});

describe("type gives way to shape when squares are small", () => {
  const few: Claim<Kind> = { square: 0, kind: "count", text: "3" };
  const many: Claim<Kind> = { square: 1, kind: "count", text: "4" };

  it("digits draw from 8 pixels", () => {
    expect(drawn([few, many], LARGE)).toEqual(["0:count", "1:count"]);
  });

  it("below that a count that is a warning keeps its dot and any other is not drawn", () => {
    expect(drawn([few, many], LARGE - 0.01)).toEqual(["0:dot"]);
  });

  it("a fallback stands at its own rank", () => {
    const cross: Claim<Kind> = { square: 0, kind: "cross" };
    expect(drawn([few, cross], 0.1)).toEqual(["0:cross"]);
  });

  it("the number is exempt, as on every crossword", () => {
    expect(drawn([{ square: 0, kind: "number", text: "101" }], 0.1)).toEqual([
      "0:number",
    ]);
  });
});

describe("the letter steps aside for the people corner alone (DESIGN.md section 10, REBUS.md R22)", () => {
  it("crowded names the squares whose people corner is taken", () => {
    const settled = resolveCorners(
      [
        { square: 2, kind: "badge" },
        { square: 3, kind: "cross" },
        { square: 5, kind: "puck" },
      ],
      glyphs,
      LARGE,
    );
    expect([...crowded(settled, glyphs)]).toEqual([2, 5]);
  });
});

describe("the shared placements are DESIGN.md section 10's", () => {
  it("the number top left, the arrow top right, people bottom right", () => {
    expect([PLACE.number.x, PLACE.number.y]).toEqual([2, 10]);
    expect([PLACE.arrow.x, PLACE.arrow.y, PLACE.arrow.scale * 12]).toEqual([
      27, 3, 7,
    ]);
    expect([PLACE.puck.center, PLACE.puck.radius]).toEqual([30, 5]);
    expect([PLACE.photo.center, PLACE.photo.radius]).toEqual([29, 7]);
    expect([PLACE.badge.center, PLACE.badge.radius]).toEqual([29, 7]);
  });

  it("every people mark stays inside its square", () => {
    for (const { center, radius } of [PLACE.puck, PLACE.photo, PLACE.badge])
      expect(center + radius).toBeLessThanOrEqual(UNIT);
  });
});
