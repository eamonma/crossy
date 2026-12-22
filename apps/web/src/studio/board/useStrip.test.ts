import { describe, expect, it } from "vitest";
import { stripScroll } from "./useStrip";

describe("where the strip stands", () => {
  const strip = { cell: 26, rows: 15, height: 130 };
  it("has the entry in the middle, and stops at the grid's edges", () => {
    expect(stripScroll({ ...strip, first: 7, last: 7, at: 7 })).toBe(130);
    expect(stripScroll({ ...strip, first: 0, last: 0, at: 0 })).toBe(0);
    expect(stripScroll({ ...strip, first: 14, last: 14, at: 14 })).toBe(260);
    expect(stripScroll({ ...strip, first: 5, last: 8, at: 5 })).toBe(117);
  });
  it("has the cursor in the middle when the entry is longer than the strip", () => {
    expect(stripScroll({ ...strip, first: 0, last: 14, at: 7 })).toBe(130);
    // But never shows less of the entry than it could.
    expect(stripScroll({ ...strip, first: 4, last: 12, at: 4 })).toBe(104);
    expect(stripScroll({ ...strip, first: 4, last: 12, at: 12 })).toBe(208);
  });
});
