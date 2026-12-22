import { describe, expect, it } from "vitest";
import { areaOf, numberGrid } from "./index";

// Numbering itself is pinned by vectors/v1/numbering (vectors.test.ts). This file holds what a
// vector cannot say.
describe("numberGrid", () => {
  it("INV-9: numbering a grid leaves the pattern untouched and answers the same twice", () => {
    const pattern = { cols: 3, rows: 3, blocks: new Set([4]) };
    const first = numberGrid(pattern);
    const second = numberGrid(pattern);
    expect([...pattern.blocks]).toEqual([4]);
    expect(second.numbers).toEqual(first.numbers);
    expect(second.across).toEqual(first.across);
    expect(second.down).toEqual(first.down);
  });
});

describe("areaOf", () => {
  const shape = { cols: 5 };

  it("lists the rectangle between two squares, row by row", () => {
    expect(areaOf(shape, 6, 13)).toEqual([6, 7, 8, 11, 12, 13]);
  });

  it("gives the same squares from any pair of opposite corners", () => {
    for (const [anchor, focus] of [
      [13, 6],
      [8, 11],
      [11, 8],
    ] as const)
      expect(areaOf(shape, anchor, focus)).toEqual([6, 7, 8, 11, 12, 13]);
  });

  it("is one square, one row or one column when the corners share them", () => {
    expect(areaOf(shape, 7, 7)).toEqual([7]);
    expect(areaOf(shape, 9, 5)).toEqual([5, 6, 7, 8, 9]);
    expect(areaOf(shape, 2, 12)).toEqual([2, 7, 12]);
  });
});
