// The game view's puzzle as the TV draws it: geometry from the grid, prose from the payload. The
// TV reads the same ClientPuzzle a member reads (INV-6: no solution field exists to read).
import { describe, expect, it } from "vitest";
import { tvPuzzle } from "./tvPuzzle";

describe("tvPuzzle", () => {
  it("numbers the grid from its geometry and attaches each clue's prose", () => {
    const p = tvPuzzle({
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
    const p = tvPuzzle({ rows: 2, cols: 2, blocks: [] });
    expect(p.acrossClues.length).toBe(2);
    expect(p.circles.size).toBe(0);
  });
});
