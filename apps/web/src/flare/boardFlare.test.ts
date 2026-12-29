// What the board paints for the flare showing (design/solve/FLARE.md F8, F14): the wash in the
// newest caller's colour, each caller's square solid with their own initial.
import { describe, expect, it } from "vitest";
import { boardFlare } from "./boardFlare";
import { fixturePuzzle } from "./fixture";
import type { FlareShown } from "./model";
import { FLARE_INK, flareInk, solidFill, washFill } from "../ui/flareMarks";

const word = fixturePuzzle().acrossClues.find((c) => c.number === 4)!;
const shown: FlareShown = {
  key: 1,
  clue: word,
  callers: [
    {
      userId: "mara",
      name: "Mara",
      color: "#000000",
      avatarUrl: null,
      cell: 8,
    },
    { userId: "jun", name: "jun", color: "#000001", avatarUrl: null, cell: 9 },
  ],
  until: 5000,
  went: null,
};

describe("F8, F14 the board's marks", () => {
  it("F14: the wash takes the newest caller's colour", () => {
    // #000001 buckets to roster slot 1, orange: #F56C2A on the light board.
    expect(boardFlare(shown, "on", false).wash).toBe(
      washFill("#F56C2A", false),
    );
  });

  it("F8, F14: each caller's square is solid in their own colour with their initial", () => {
    const f = boardFlare(shown, "on", false);
    expect(f.word).toEqual([7, 8, 9]);
    expect(f.squares.get(8)).toEqual({
      userId: "mara",
      fill: solidFill("#8B68E8", false),
      ink: FLARE_INK[flareInk("#8B68E8", false)],
      initial: "M",
    });
    expect(f.squares.get(9)?.initial).toBe("J");
  });

  it("F10: fading is leaving", () => {
    expect(boardFlare(shown, "fading", true).leaving).toBe(true);
    expect(boardFlare(shown, "on", true).leaving).toBe(false);
  });
});
