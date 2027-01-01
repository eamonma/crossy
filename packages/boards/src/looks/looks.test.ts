// The two looks, on any grid: what they draw can be sent, and is the same each time.
import { describe, expect, it } from "vitest";
import {
  boardAt,
  cutStrip,
  overLimits,
  readStrip,
  shapesAt,
  timed,
} from "../index";
import { farthest } from "./geometry";
import { current, windowBox } from "./index";
import type { Grid } from "./index";
import { FIFTEEN, FIVE, PLAIN } from "../grids.test-util";

/** As many black squares as a grid of its size has, and more than any that is good to solve. */
const made = (cols: number, rows: number): Grid => ({
  cols,
  rows,
  blocks: new Set(
    Array.from({ length: cols * rows }, (_, i) => i).filter(
      (i) => (Math.floor(i / cols) * 7 + (i % cols) * 3) % 11 < 2,
    ),
  ),
});
const GRIDS: readonly Grid[] = [
  FIFTEEN,
  FIVE,
  PLAIN,
  made(21, 21),
  made(25, 25),
  made(25, 3),
  made(3, 25),
];

describe.each(Object.entries({ current, windowBox }))("%s", (_, look) => {
  it.each(GRIDS.map((grid) => [`${grid.cols} by ${grid.rows}`, grid] as const))(
    "%s: is within every limit, and nothing in it is lost on the way",
    (_, grid) => {
      const strip = timed(look(grid));
      expect(overLimits(strip)).toEqual([]);
      const { ending } = cutStrip(strip);
      if (grid.blocks.size > 0) expect(ending).not.toBeNull();
      if (ending !== null)
        expect(readStrip(JSON.parse(JSON.stringify(ending)))).toEqual(ending);
    },
  );
  it("is the same each time", () => {
    expect(JSON.stringify(look(FIFTEEN))).toBe(JSON.stringify(look(FIFTEEN)));
  });
});

describe("Current", () => {
  it("has flooded every square at the end, and none before", () => {
    const { things, boards } = current(FIFTEEN);
    const { colors } = boards[0]!.things!["river"]!;
    /** How far from the banks it reaches. */
    const flood = (state: number): number =>
      Math.max(
        0,
        ...shapesAt(things[0]!.drawing!, state, colors!.day)
          .filter(({ inside }) => inside.length === 0)
          .map(({ line = 0 }) => line / 2),
      );
    expect(flood(0)).toBe(0);
    expect(flood(1)).toBeGreaterThan(farthest(FIFTEEN));
  });
});

describe("Window Box", () => {
  it("INV-6: nobody is told of the bee before it comes", () => {
    const strip = windowBox(FIVE);
    expect(boardAt(strip, 0).things.map(({ id }) => id)).toEqual([
      "leaves",
      "flowers",
    ]);
    expect(JSON.stringify(cutStrip(strip).art)).not.toMatch(/bee|open/i);
  });
  it("is over the grid, and never over a letter", () => {
    for (const { frame } of boardAt(windowBox(FIFTEEN), 1).things.slice(1))
      expect(frame.y + frame.h).toBeCloseTo(0, 6);
  });
});
