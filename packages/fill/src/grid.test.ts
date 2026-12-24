import { describe, expect, test } from "vitest";
import { readGrid, soundPattern, withPartners } from "./grid";

describe("readGrid", () => {
  test("slots run Across in reading order, then Down by column", () => {
    const g = readGrid(["AB#", "...", "#.."]);
    expect(
      g.slots.map((s) => `${s.dir} ${s.row},${s.col} ${s.letters}`),
    ).toEqual([
      "across 0,0 AB",
      "across 1,0 ...",
      "across 2,1 ..",
      "down 0,0 A.",
      "down 0,1 B..",
      "down 1,2 ..",
    ]);
    expect(g.slots[1]!.cross).toEqual([
      { p: 0, t: 3, q: 1, square: 3 },
      { p: 1, t: 4, q: 1, square: 4 },
      { p: 2, t: 5, q: 0, square: 5 },
    ]);
  });

  test("a rebus square holds several letters of both its words", () => {
    const g = readGrid(["H.T", ".#.", "..."], [[1, "EAR"]]);
    const across = g.slots[0]!;
    expect(across.letters).toBe("HEART");
    expect(across.offsets).toEqual([0, 1, 4]);
    expect(across.cross.map((x) => x.p)).toEqual([0, 4]);
  });

  test("no slot runs through a square no word can spell", () => {
    const g = readGrid(["A4.", "...", "..."]);
    expect(g.slots.map((s) => `${s.dir} ${s.row},${s.col}`)).toEqual([
      "across 1,0",
      "across 2,0",
      "down 0,0",
      "down 0,2",
    ]);
  });

  test("rows must be one length", () => {
    expect(() => readGrid(["..", "."])).toThrow();
    expect(() => readGrid([])).toThrow();
  });
});

test("partners by symmetry", () => {
  expect(withPartners(1, 5, 5, "none")).toEqual([1]);
  expect(withPartners(1, 5, 5, "rotational")).toEqual([1, 23]);
  expect(withPartners(1, 5, 5, "leftRight")).toEqual([1, 3]);
  expect(withPartners(1, 5, 5, "upDown")).toEqual([1, 21]);
  expect(withPartners(1, 5, 5, "quarterTurn")).toEqual([1, 9, 23, 15]);
  expect(withPartners(1, 5, 5, "diagonal")).toEqual([1, 5]);
  expect(withPartners(1, 5, 5, "antiDiagonal")).toEqual([1, 19]);
  expect(withPartners(12, 5, 5, "quarterTurn")).toEqual([12]);
  // On a grid that is not square, a quarter turn is a half turn and a diagonal is nothing.
  expect(withPartners(1, 3, 5, "quarterTurn")).toEqual([1, 13]);
  expect(withPartners(1, 3, 5, "diagonal")).toEqual([1]);
});

test("a sound pattern has runs of three both ways and one piece", () => {
  const check = (rows: string[], uncheckedAllowed = false) =>
    soundPattern(rows.join("").split(""), rows.length, rows[0]!.length, {
      min: 3,
      uncheckedAllowed,
    });
  expect(check(["...", "...", "..."])).toBe(true);
  expect(check(["..#", "...", "..."])).toBe(false);
  expect(check(["...#...", "...#...", "...#..."])).toBe(false);
  expect(check(["...", ".#.", "..."])).toBe(false);
  expect(check(["...", ".#.", "..."], true)).toBe(true);
});
