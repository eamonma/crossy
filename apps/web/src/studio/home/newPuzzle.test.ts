import { describe, expect, it } from "vitest";
import { fakeRules } from "../contracts/fakes";
import { makePuzzle, readSide, tooLong } from "./newPuzzle";

const puzzle = {
  cols: 15,
  rows: 15,
  symmetry: "rotational",
  theme: "",
} as const;

describe("a new puzzle", () => {
  it("has the size, the symmetry and the usual limit for its size", () => {
    const daily = makePuzzle(fakeRules, puzzle);
    expect(daily.grid.squares).toHaveLength(225);
    expect(daily.rules).toMatchObject({
      preset: "american",
      symmetry: "rotational",
      maxWordCount: 78,
    });
    const sunday = makePuzzle(fakeRules, { ...puzzle, cols: 21, rows: 21 });
    expect(sunday.rules.maxWordCount).toBe(140);
    const mini = makePuzzle(fakeRules, {
      ...puzzle,
      cols: 5,
      rows: 5,
      symmetry: "none",
    });
    expect(mini.rules).toMatchObject({
      preset: "mini",
      symmetry: "none",
      maxWordCount: null,
    });
  });

  it("holds the theme entries as written, before any is in the grid", () => {
    const { answers } = makePuzzle(fakeRules, {
      ...puzzle,
      theme: " ice cream \n\nX\nSUNDAE",
    });
    expect(Object.keys(answers)).toEqual(["ICECREAM", "SUNDAE"]);
    expect(answers["ICECREAM"]).toMatchObject({
      answer: "ice cream",
      themeEntry: true,
    });
  });

  it("names a theme entry with no room", () => {
    expect(tooLong({ ...puzzle, theme: "a circadian rhythm" })).toBe(
      "a circadian rhythm",
    );
    expect(tooLong({ ...puzzle, theme: "circadian rhythm" })).toBeNull();
    expect(tooLong({ ...puzzle, rows: 21, theme: "a circadian rhythm" })).toBe(
      null,
    );
  });

  it("takes a side from 3 to 25", () => {
    expect(
      ["3", " 25 ", "2", "26", "", "1e1", "7.5", "-5"].map(readSide),
    ).toEqual([3, 25, null, null, null, null, null, null]);
  });
});
