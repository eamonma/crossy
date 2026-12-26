// The kiln's colour rules (kilnColor.ts): the deep glaze a figure's shading runs to, the amber
// guard, the board's thin glaze and the parse every colour goes through before the canvas.
import { describe, expect, it } from "vitest";
import {
  BONE,
  UMBER,
  deepOf,
  guardOf,
  hexOf,
  mixOklch,
  parseRgb,
  thinOf,
} from "./kilnColor";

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

describe("the deep glaze (Fable's post.deep)", () => {
  it("is darker and stays in sRGB", () => {
    const teal = parseRgb("#16C2A5")!;
    const d = deepOf(teal);
    for (const x of d) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
    }
    const lum = (c: readonly number[]) =>
      0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    expect(lum(d)).toBeLessThan(lum(teal) * 0.6);
  });

  it("matches the prototype's numbers for the orange it was drawn in", () => {
    // post.py deep("#FF7A50"), rounded to the byte.
    expect(hexOf(deepOf(parseRgb("#FF7A50")!))).toBe("#79020c");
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
