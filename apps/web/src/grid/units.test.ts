import { describe, expect, it } from "vitest";
import {
  colOf,
  rowOf,
  scaleOf,
  squareAt,
  UNIT,
  viewBoxOf,
  xOf,
  yOf,
} from "./units";

/** 6 across and 5 down, drawn 600 by 500 at (10, 20): a square is 100 pixels. */
const shape = { cols: 6, rows: 5 };
const box = { left: 10, top: 20, width: 600, height: 500 };
const at = (x: number, y: number) => squareAt(shape, box, x, y)?.square ?? null;

describe("the unit system: a square is 36 units, row-major", () => {
  it("places a square by its column and row", () => {
    expect(UNIT).toBe(36);
    expect([colOf(shape, 13), rowOf(shape, 13)]).toEqual([1, 2]);
    expect([xOf(shape, 13), yOf(shape, 13)]).toEqual([36, 72]);
    expect(viewBoxOf(shape)).toBe("0 0 216 180");
  });

  it("the scale is screen pixels a unit", () => {
    expect(scaleOf(shape, box)).toBeCloseTo(100 / 36);
  });
});

describe("squareAt: the one hit test", () => {
  it("finds the square and the point inside it, in the square's units", () => {
    expect(squareAt(shape, box, 135, 295)).toEqual({
      square: 13,
      col: 1,
      row: 2,
      u: expect.closeTo(9) as number,
      v: expect.closeTo(27) as number,
    });
  });

  it("the grid's four corners: the first pixel is in, the pixel past the end is out", () => {
    expect(at(10, 20)).toBe(0);
    expect(at(609.99, 20)).toBe(5);
    expect(at(10, 519.99)).toBe(24);
    expect(at(609.99, 519.99)).toBe(29);
    expect(at(9.99, 20)).toBeNull();
    expect(at(10, 19.99)).toBeNull();
    expect(at(610, 100)).toBeNull();
    expect(at(100, 520)).toBeNull();
  });

  it("an edge between two squares belongs to the later one", () => {
    expect(at(109.99, 60)).toBe(0);
    expect(at(110, 60)).toBe(1);
    expect(at(60, 119.99)).toBe(0);
    expect(at(60, 120)).toBe(6);
  });

  it("a grid that is not drawn has no squares under any point", () => {
    const flat = { left: 0, top: 0, width: 0, height: 0 };
    expect(squareAt(shape, flat, 0, 0)).toBeNull();
  });
});
