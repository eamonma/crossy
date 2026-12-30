import { describe, expect, it } from "vitest";
import { countStates, groupEntries, nextWithoutClue, step } from "./order";
import type { ClueState } from "@crossy/clues";
import { entriesOf } from "@crossy/clues/testing";

const entries = entriesOf(["ABC", "DEF", "GHI"], {
  DEF: { clues: [], themeEntry: true },
  ABC: { clues: [], themeEntry: true, revealer: true },
});
// 1A ABC, 4A DEF, 5A GHI, 1D ADG, 2D BEH, 3D CFI
const states: ClueState[] = [
  "final",
  "noClue",
  "draft",
  "warning",
  "noClue",
  "final",
];

describe("the orders", () => {
  it("go across then down by number", () => {
    expect(groupEntries(entries, states, "number")).toEqual([
      { id: "across", entries: [0, 1, 2] },
      { id: "down", entries: [3, 4, 5] },
    ]);
  });

  it("put the entries with the most left to do first", () => {
    expect(groupEntries(entries, states, "toWrite").map((g) => g.id)).toEqual([
      "noClue",
      "warning",
      "draft",
      "final",
    ]);
  });

  it("put theme entries first and the revealer after them", () => {
    expect(groupEntries(entries, states, "theme")[0]).toEqual({
      id: "theme",
      entries: [1, 0],
    });
  });
});

describe("moving on", () => {
  const groups = groupEntries(entries, states, "number");
  it("finds the next entry without a clue, and wraps round", () => {
    expect(nextWithoutClue(groups, states, 0)).toBe(1);
    expect(nextWithoutClue(groups, states, 4)).toBe(1);
    expect(nextWithoutClue(groups, Array(6).fill("draft"), 0)).toBeNull();
  });
  it("steps through the list and wraps round", () => {
    expect(step(groups, 5, 1)).toBe(0);
    expect(step(groups, 0, -1)).toBe(5);
  });
  it("counts every entry once", () => {
    const { total, ...rest } = countStates(states);
    expect(Object.values(rest).reduce((a, b) => a + b, 0)).toBe(total);
  });
});
