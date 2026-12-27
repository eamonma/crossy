import { describe, expect, it } from "vitest";
import { plateAt } from "./plate";

const PHONE = { w: 440, h: 956, top: 64 };
const SIZE = { w: 200, h: 70 };

describe("where the words stand", () => {
  it("over a thing, or under it when they would rather be", () => {
    const by = { x: 220, top: 400, foot: 560 };
    expect(plateAt(PHONE, SIZE, by, false)).toEqual({ x: 120, y: 318 });
    expect(plateAt(PHONE, SIZE, by, true)).toEqual({ x: 120, y: 572 });
  });
  it("on the other side where there is no room, and clear of the page's own top", () => {
    const high = { x: 220, top: 90, foot: 300 };
    expect(plateAt(PHONE, SIZE, high, false).y).toBe(312);
    const low = { x: 220, top: 500, foot: 900 };
    expect(plateAt(PHONE, SIZE, low, true).y).toBe(418);
  });
  it("never off the screen, however long the name and wherever the thing is", () => {
    for (const x of [-300, 5, 435, 900])
      for (const [top, foot] of [
        [-500, 40],
        [20, 940],
        [930, 1400],
      ] as const)
        for (const under of [true, false]) {
          const at = plateAt(PHONE, SIZE, { x, top, foot }, under);
          expect(at.x).toBeGreaterThanOrEqual(10);
          expect(at.x + SIZE.w).toBeLessThanOrEqual(430);
          expect(at.y).toBeGreaterThanOrEqual(10);
          expect(at.y + SIZE.h).toBeLessThanOrEqual(946);
        }
  });
});
