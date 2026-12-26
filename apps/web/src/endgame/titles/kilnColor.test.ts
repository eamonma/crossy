// The kiln's colour rules (kilnColor.ts): the amber guard, the board's thin glaze and the parse
// every colour goes through before the canvas.
import { describe, expect, it } from "vitest";
import { BONE, UMBER, guardOf, mixOklch, parseRgb, thinOf } from "./kilnColor";

const dist = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((x, i) => Math.abs(x - b[i]!)));

describe("parseRgb", () => {
  it("reads hex and the rgb() a computed style gives", () => {
    expect(parseRgb("#ff8000")).toEqual([1, 128 / 255, 0]);
    expect(parseRgb("rgb(255, 128, 0)")).toEqual([1, 128 / 255, 0]);
    expect(parseRgb("rgba(0, 0, 255, 0.5)")).toEqual([0, 0, 1]);
    expect(parseRgb("var(--x)")).toBeNull();
  });
});

describe("the amber guard", () => {
  it("fires the gold player's colour toward umber, so its glaze never reads as the house gold", () => {
    const gold = parseRgb("#E9B12C")!;
    const g = guardOf(gold);
    expect(g).not.toEqual(gold);
    expect(dist(g, mixOklch(gold, parseRgb(UMBER)!, 0.68))).toBeLessThan(1e-9);
    expect(guardOf(parseRgb("#C29C0C")!)).not.toEqual(parseRgb("#C29C0C"));
  });

  it("leaves every other colour alone", () => {
    const teal = parseRgb("#16C2A5")!;
    expect(guardOf(teal)).toEqual(teal);
  });
});

describe("the board's thin glaze", () => {
  it("is the colour thinned over the bone body", () => {
    const orange = parseRgb("#FF7C00")!;
    expect(dist(thinOf(orange), mixOklch(orange, parseRgb(BONE)!, 0.6))).toBe(
      0,
    );
  });

  it("a mix at one end is that end", () => {
    const a = parseRgb("#8B68E8")!;
    const b = parseRgb("#EDEAE2")!;
    expect(dist(mixOklch(a, b, 1), a)).toBeLessThan(1e-6);
    expect(dist(mixOklch(a, b, 0), b)).toBeLessThan(1e-6);
  });
});
