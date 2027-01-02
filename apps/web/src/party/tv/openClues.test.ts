// Open clues (owner ruling 2026-12-19): during the TV's stall, or while the room's option is on,
// the clues with an empty square take the screen. Pure.
import { describe, expect, it } from "vitest";
import type { Clue } from "../../domain/types";
import { openClues, solveMode } from "./openClues";

const clue = (
  number: number,
  direction: Clue["direction"],
  cells: number[],
): Clue => ({ number, direction, cells, text: "x" });

const PUZZLE = {
  acrossClues: [clue(1, "across", [0, 1]), clue(3, "across", [2, 3])],
  downClues: [clue(1, "down", [0, 2]), clue(2, "down", [1, 3])],
};

describe("openClues", () => {
  it("lists only clues with an empty square, Across then Down, in number order", () => {
    const fills = new Map([
      [0, "A"],
      [1, "B"],
      [2, "C"],
    ]);
    expect(
      openClues(PUZZLE, fills).map((c) => `${c.number}${c.direction}`),
    ).toEqual(["3across", "2down"]);
  });

  it("shrinks to nothing as the room fills the board", () => {
    const fills = new Map([0, 1, 2, 3].map((i) => [i, "A"] as const));
    expect(openClues(PUZZLE, fills)).toEqual([]);
  });
});

describe("solveMode", () => {
  it("keeps the board where it is full, which has no open clue to show", () => {
    for (const phase of ["solving", "stall"] as const)
      expect(solveMode(phase, true, true)).toBe("roll");
  });

  it("is the roll while the room types and the option is off", () => {
    expect(solveMode("solving", false)).toBe("roll");
  });

  it("hands the screen to the open clues through a stall, and back once the room is solving again", () => {
    expect(solveMode("stall", false)).toBe("open");
    expect(solveMode("solving", false)).toBe("roll");
  });

  it("keeps the open clues while the room's option is on, whatever the room does", () => {
    expect(solveMode("solving", true)).toBe("open");
    expect(solveMode("stall", true)).toBe("open");
  });

  it("gives a vote the roll: its faces are the ballot", () => {
    expect(solveMode("vote", true)).toBe("roll");
  });

  it("has no solve mode outside the solve", () => {
    for (const phase of ["lobby", "finish", "rest"] as const)
      expect(solveMode(phase, true)).toBeNull();
  });
});
