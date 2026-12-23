import { describe, expect, it } from "vitest";
import { gridTasks, gridValue, maskOf, putsInWords } from "./grids";

describe("the builder's list of tries", () => {
  const sets = [
    ["GLAZE", "BRINE"],
    ["PIGPEN", "TROUGH"],
  ].map((entries) => ({
    entries,
    leaveOut: [],
  }));
  it("gives each thread its own seeds, and the same ones for the same seed", () => {
    const tasks = gridTasks({ size: 9, sets, seed: 7 }, 2);
    expect(tasks).toHaveLength(2);
    const seeds = tasks.flat().map((t) => t.seed);
    expect(new Set(seeds).size).toBe(seeds.length);
    expect(gridTasks({ size: 9, sets, seed: 7 }, 2)).toEqual(tasks);
    expect(gridTasks({ size: 9, sets, seed: 8 }, 2)).not.toEqual(tasks);
  });
  it("goes round every set", () => {
    const [first] = gridTasks({ size: 9, sets, seed: 7 }, 1);
    expect(new Set(first!.slice(0, 4).map((t) => t.set))).toEqual(
      new Set([0, 1]),
    );
  });
});

const GOOD = [
  "ABC#DEF",
  "GHI#JKL",
  "MNO#PQR",
  "STUVWXY",
  "ZAB#CDE",
  "FGH#IJK",
  "LMN#OPQ",
];

describe("what a grid is worth", () => {
  it("INV-6: a pattern of what was tried has no letter in it", () => {
    expect(maskOf(GOOD).join("")).toMatch(/^[.#]+$/);
    expect(maskOf(GOOD)[3]).toBe(".......");
  });
  it("better words are worth more, and a word nobody knows costs the most", () => {
    const at = (quality: number, odd?: number) =>
      gridValue(GOOD, new Set(), (w) =>
        w === "ABC" && odd !== undefined ? odd : quality,
      );
    expect(at(0.9)).toBeGreaterThan(at(0.6));
    expect(at(0.9, 0.1)).toBeLessThan(at(0.86));
  });
  it("a block of black squares costs", () => {
    const clumped = ["AB##CDE", "FG##HIJ", ...GOOD.slice(2)];
    expect(gridValue(clumped, new Set(), () => 1)).toBeLessThan(
      gridValue(GOOD, new Set(), () => 1),
    );
  });
  it("a side half eaten by black squares costs more than an ordinary corner", () => {
    const square = (first: string) => [
      first,
      ...Array.from({ length: 8 }, () => "ABCDEFGHI"),
    ];
    const at = (first: string) => gridValue(square(first), new Set(), () => 1);
    expect(at("ABC##DEFG") - at("AB####CDE")).toBeGreaterThan(0.3);
  });
  it("INV-6: a grid with an ordinary answer that a shown line gives is known", () => {
    expect(
      putsInWords(["OVEN#A", "######"], ["The Oven Door"], new Set()),
    ).toBe(true);
    expect(
      putsInWords(["OVEN#A", "######"], ["The Oven Door"], new Set(["OVEN"])),
    ).toBe(false);
    expect(putsInWords(["OVE#AB", "######"], ["One Ove"], new Set())).toBe(
      false,
    );
  });
});
