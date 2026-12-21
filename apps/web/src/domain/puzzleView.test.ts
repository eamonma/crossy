// The game view's puzzle as every web board draws it: geometry from the grid, prose from the
// payload. A member's room and the party TV read the one ClientPuzzle through this one reader
// (INV-6: no solution field exists to read).
import { describe, expect, it } from "vitest";
import { puzzleOfView } from "./puzzleView";

describe("puzzleOfView", () => {
  it("numbers the grid from its geometry and attaches each clue's prose", () => {
    const p = puzzleOfView({
      rows: 3,
      cols: 3,
      blocks: [4],
      circles: [0],
      clues: {
        across: [{ number: 1, text: "Top", runs: [{ t: "Top" }] }],
        down: [{ number: 2, text: "Middle" }],
      },
    });
    expect(p.blocks.has(4)).toBe(true);
    expect(p.circles.has(0)).toBe(true);
    expect(p.numbers.get(0)).toBe(1);
    expect(p.acrossClues.find((c) => c.number === 1)?.text).toBe("Top");
    expect(p.acrossClues.find((c) => c.number === 1)?.runs).toEqual([
      { t: "Top" },
    ]);
    expect(p.downClues.find((c) => c.number === 2)?.text).toBe("Middle");
    expect(p.wrong.size).toBe(0);
  });

  it("draws a puzzle with no clue prose", () => {
    const p = puzzleOfView({ rows: 2, cols: 2, blocks: [] });
    expect(p.acrossClues.length).toBe(2);
    expect(p.circles.size).toBe(0);
    expect(p.shadedCircles?.size).toBe(0);
  });

  it("carries shaded circles beside the ringed ones (DESIGN.md section 7)", () => {
    const p = puzzleOfView({
      rows: 2,
      cols: 2,
      blocks: [],
      circles: [3],
      shadedCircles: [0, 1],
    });
    expect([...p.circles]).toEqual([3]);
    expect([...(p.shadedCircles ?? [])]).toEqual([0, 1]);
  });
});
