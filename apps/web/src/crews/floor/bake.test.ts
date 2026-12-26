// A puzzle as the numbers the shader reads. INV-6: whose square and when, and nothing of what is in it.
import { describe, expect, it } from "vitest";
import {
  BLOCKS,
  FIELD,
  NO_SLOT,
  blocksOf,
  fieldOf,
  fillOf,
  squaresOf,
} from "./bake";
import type { Rgb } from "./bake";
import { tile } from "./floor.test-util";

const RED: Rgb = [1, 0, 0];
const BLUE: Rgb = [0, 0, 1];
const colours = Array.from({ length: 13 }, (_, i): Rgb =>
  i === 2 ? RED : i === 7 ? BLUE : [0, 1, 0],
);
const strip = tile({
  mask: ["..#.."],
  people: [
    { userId: "maya", slot: 2 },
    { userId: null, slot: null },
  ],
  squares: [0, 1, null, 0, null],
  order: [3, 0, 1],
});

describe("a puzzle's squares", () => {
  it("INV-6: each is whose colour, who, and when, a black one is black, and one nobody placed is nobody's", () => {
    const at = squaresOf(strip);
    const square = (i: number) => [...at.slice(i * 4, i * 4 + 4)];
    expect(square(0)).toEqual([2, 0, 0, 1]);
    // Somebody whose colour nobody remembers has the one after the roster's.
    expect(square(1)).toEqual([NO_SLOT, 1, 0, 2]);
    expect(square(2)[0]).toBe(255);
    expect(square(3)).toEqual([2, 0, 0, 0]);
    expect(square(4)[0]).toBe(254);
  });

  it("counts past 255", () => {
    const long = tile({
      mask: Array.from({ length: 21 }, () => ".".repeat(21)),
      squares: new Array<number>(441).fill(0),
      order: Array.from({ length: 441 }, (_, i) => i),
    });
    expect([...squaresOf(long).slice(440 * 4 + 2)]).toEqual([1, 184]);
  });
});

describe("its colours run together", () => {
  const field = fieldOf(
    tile({
      mask: ["....#....", "....#....", "....#...."],
      squares: [
        ...[0, 0, 0, 0, null, 1, 1, 1, 1],
        ...[0, 0, 0, 0, null, 1, 1, 1, 1],
        ...[0, 0, 0, 0, null, 1, 1, 1, 1],
      ],
      order: [],
    }),
    colours,
  );
  const at = (x: number) => {
    const i = (Math.floor(FIELD / 2) * FIELD + Math.floor(x * FIELD)) * 4;
    return [...field.slice(i, i + 4)];
  };

  it("each side is its person's, and beside the black squares no less so", () => {
    expect(at(0.1)).toEqual([255, 0, 0, 255]);
    expect(at(0.9)).toEqual([0, 0, 255, 255]);
    const [r, , b, a] = at(0.42);
    expect(r).toBeGreaterThan(200);
    expect(b).toBeLessThan(40);
    expect(a).toBeGreaterThan(230);
  });

  it("where nobody is known there is no colour", () => {
    const blank = fieldOf(
      tile({
        mask: ["..."],
        people: [],
        squares: [null, null, null],
        order: [],
      }),
      colours,
    );
    expect(Math.max(...blank)).toBe(0);
  });
});

describe("its black squares", () => {
  it.each([
    [["#.", ".#"], 0.5],
    [["#..", "...", "..#"], 2 / 9],
    [["#...............", "................"], 1 / 32],
  ])("cover exactly what they cover, whatever the grid", (mask, share) => {
    const all = blocksOf(tile({ mask, squares: [], order: [] }));
    const mean = all.reduce((a, b) => a + b, 0) / 255 / BLOCKS ** 2;
    expect(mean).toBeCloseTo(share, 2);
  });
});

it("a daily fills its slab, and a mini is set into it", () => {
  expect(fillOf(15)).toBe(1);
  expect(fillOf(21)).toBe(1);
  expect(fillOf(5)).toBeLessThan(0.5);
});
