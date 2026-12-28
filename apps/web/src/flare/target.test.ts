// What a call sends and who may send one (design/solve/FLARE.md F2, F4), on the shared 5 by 4
// fixture with black squares 2, 6 and 13 (PROTOCOL.md section 13):
//
//    0  1  #  3  4
//    5  #  7  8  9
//   10 11 12  # 14
//   15 16 17 18 19
//
// Square 5 has no across word (a run of one), only 1 Down; square 18 has no down word, only
// 15 Across's row.
import { describe, expect, it } from "vitest";
import { clueTarget, flareTarget, flareWord, mayFlare } from "./target";
import { fixturePuzzle } from "./fixture";

const puzzle = fixturePuzzle();

describe("F4 what a call sends", () => {
  it("F4: the cursor's square and direction, when a word runs that way", () => {
    expect(flareTarget(puzzle, { cell: 8, direction: "across" })).toEqual({
      cell: 8,
      direction: "across",
    });
    expect(flareTarget(puzzle, { cell: 8, direction: "down" })).toEqual({
      cell: 8,
      direction: "down",
    });
  });

  it("F4: the other direction when no word runs through the square the cursor's way", () => {
    expect(flareTarget(puzzle, { cell: 5, direction: "across" })).toEqual({
      cell: 5,
      direction: "down",
    });
    expect(flareTarget(puzzle, { cell: 18, direction: "down" })).toEqual({
      cell: 18,
      direction: "across",
    });
  });

  it("F4: nothing from a black square or a square off the board", () => {
    expect(flareTarget(puzzle, { cell: 6, direction: "across" })).toBeNull();
    expect(flareTarget(puzzle, { cell: 20, direction: "across" })).toBeNull();
    expect(flareTarget(puzzle, { cell: -1, direction: "down" })).toBeNull();
  });

  it("F4: the word a square and direction name, falling back the same way on receipt", () => {
    expect(flareWord(puzzle, 8, "across")?.cells).toEqual([7, 8, 9]);
    expect(flareWord(puzzle, 8, "down")?.cells).toEqual([3, 8]);
    expect(flareWord(puzzle, 5, "across")?.cells).toEqual([0, 5, 10, 15]);
    expect(flareWord(puzzle, 13, "across")).toBeNull();
  });
});

describe("F2 who has the button", () => {
  it("F2: a host or a solver, in an ongoing game the client has synced", () => {
    for (const role of ["host", "solver"] as const)
      expect(mayFlare({ role, status: "ongoing", sync: "live" })).toBe(true);
  });

  it("F2: never a spectator", () => {
    expect(
      mayFlare({ role: "spectator", status: "ongoing", sync: "live" }),
    ).toBe(false);
  });

  it("F2: gone the moment the game completes or ends", () => {
    for (const status of ["completed", "abandoned"] as const)
      expect(mayFlare({ role: "solver", status, sync: "live" })).toBe(false);
  });

  it("F2: not before the first snapshot, when the store would refuse it", () => {
    expect(
      mayFlare({ role: "solver", status: "ongoing", sync: "connecting" }),
    ).toBe(false);
  });
});

describe("ASKING A7 what the menu of a held clue sends", () => {
  const across4 = puzzle.acrossClues.find((c) => c.number === 4)!;

  it("A7: the sender's own square, when the held clue's word holds it, with the clue's direction", () => {
    expect(
      clueTarget(across4, { cell: 8, direction: "down" }, new Set()),
    ).toEqual({ cell: 8, direction: "across" });
  });

  it("A7: for a clue that is not current, the word's first empty square", () => {
    expect(
      clueTarget(across4, { cell: 0, direction: "across" }, new Set([7, 9])),
    ).toEqual({ cell: 8, direction: "across" });
  });

  it("A7: and its first square when none is empty", () => {
    expect(
      clueTarget(across4, { cell: 0, direction: "across" }, new Set([7, 8, 9])),
    ).toEqual({ cell: 7, direction: "across" });
  });
});
