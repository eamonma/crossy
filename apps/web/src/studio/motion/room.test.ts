import { describe, expect, it } from "vitest";
import { fitAbove, NO_FIT } from "./room";

describe("room for the bar under the grid", () => {
  it("leaves the grid alone with no bar, or with room to spare", () => {
    expect(fitAbove(800, { top: 0, height: 800 }, 0)).toEqual(NO_FIT);
    expect(fitAbove(800, { top: 100, height: 600 }, 60)).toEqual(NO_FIT);
  });
  it("moves it up into the space above it first", () => {
    expect(fitAbove(800, { top: 40, height: 720 }, 60)).toEqual({
      move: -20,
      scale: 1,
    });
  });
  it("then draws it smaller, and never under the bar", () => {
    const grid = { top: 10, height: 780 };
    const { move, scale } = fitAbove(800, grid, 60);
    expect(move).toBe(-10);
    expect(grid.top + move + grid.height * scale).toBeCloseTo(740);
  });
});
