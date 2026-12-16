// Lifted, the shown word on the party TV (brand log 2026-12-15): the word rises out of the board in
// place, as large as a sofa needs, and never leaves its own squares, at the board's edges included.
import { describe, expect, it } from "vitest";
import { flight, lifted, onBoard, placeOf, square } from "./lifted";
import type { Place, Run } from "./lifted";

// The board's box in TV units, as boardBox gives a 15 by 15 and a 21 by 21: 50 by 50.
const BOX = { w: 50, h: 50 };

const span = (r: Run, len: number) => ({
  x0: r.x,
  y0: r.y,
  x1: r.x + (r.across ? len * r.size : r.size),
  y1: r.y + (r.across ? r.size : len * r.size),
});

/** The lifted word covers every one of its own squares and stays on the board. */
function expectInPlace(w: Place, cols: number, rows: number): void {
  const from = span(onBoard(w, cols, rows, BOX), w.len);
  const to = span(lifted(w, cols, rows, BOX), w.len);
  const eps = 1e-9;
  expect(to.x0).toBeLessThanOrEqual(from.x0 + eps);
  expect(to.y0).toBeLessThanOrEqual(from.y0 + eps);
  expect(to.x1).toBeGreaterThanOrEqual(from.x1 - eps);
  expect(to.y1).toBeGreaterThanOrEqual(from.y1 - eps);
  expect(to.x0).toBeGreaterThanOrEqual(-eps);
  expect(to.y0).toBeGreaterThanOrEqual(-eps);
  expect(to.x1).toBeLessThanOrEqual(BOX.w + eps);
  expect(to.y1).toBeLessThanOrEqual(BOX.h + eps);
}

describe("Lifted: the word rises out of the board in place", () => {
  it("rises to a scale a sofa can read: about 100 px a square at 1080p (16 px a unit)", () => {
    const r = lifted({ col: 2, row: 6, len: 4, across: true }, 15, 15, BOX);
    expect(r.size).toBeGreaterThan(BOX.w / 15);
    expect(r.size * 16).toBeGreaterThanOrEqual(96);
  });

  it("a long word lifts as large as the board's width allows", () => {
    const r = lifted({ col: 6, row: 18, len: 9, across: true }, 21, 21, BOX);
    expect(r.size * 9).toBeLessThanOrEqual(BOX.w);
    expect(r.size).toBeGreaterThan(BOX.w / 21);
  });

  it("a down word rises as a column", () => {
    const r = lifted({ col: 7, row: 2, len: 6, across: false }, 15, 15, BOX);
    expect(r.across).toBe(false);
  });

  it("stays over its own squares in the middle of the board", () => {
    expectInPlace({ col: 5, row: 6, len: 5, across: true }, 15, 15);
    expectInPlace({ col: 7, row: 4, len: 6, across: false }, 15, 15);
  });

  it("stays over its own squares at every edge and corner, never shifted off them", () => {
    for (const [cols, rows] of [
      [15, 15],
      [21, 21],
      [5, 5],
    ] as const) {
      for (const len of [3, 4, cols]) {
        // Across words along the top and bottom rows, flush left and flush right.
        for (const row of [0, rows - 1])
          for (const col of [0, cols - len])
            expectInPlace({ col, row, len, across: true }, cols, rows);
        // Down words along the left and right columns, flush top and flush bottom.
        for (const col of [0, cols - 1])
          for (const row of [0, rows - len])
            expectInPlace({ col, row, len, across: false }, cols, rows);
      }
    }
  });
});

describe("placeOf", () => {
  it("reads a word's first square, length and direction from its cells", () => {
    expect(placeOf([17, 18, 19], 15)).toEqual({
      col: 2,
      row: 1,
      len: 3,
      across: true,
    });
    expect(placeOf([2, 17, 32], 15)).toEqual({
      col: 2,
      row: 0,
      len: 3,
      across: false,
    });
  });
});

describe("the rise between the two", () => {
  it("starts on the board's square and lands on the lifted one", () => {
    const from = { x: 40, y: 20, size: 3, across: false };
    const to = { x: 30, y: 30, size: 10, across: false };
    expect(flight(from, to, 2, 5, 0)).toEqual(square(from, 2));
    expect(flight(from, to, 2, 5, 1)).toEqual(square(to, 2));
  });
});
