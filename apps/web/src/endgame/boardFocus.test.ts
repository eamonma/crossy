// The keyboard's focus square on the finished board: the arrow keys move it one white square at a
// time, over black squares, and it stops at the board's edge.
//
//   0 1 #        # is square 2, a black square
//   3 # 5        and square 4
//   6 7 8
import { describe, expect, it } from "vitest";
import { focusStart, moveFocus } from "./boardFocus";

const grid = { cols: 3, rows: 3, blocks: new Set([2, 4]) };

describe("moveFocus", () => {
  it("moves one square in the arrow's direction", () => {
    expect(moveFocus(grid, 0, "ArrowRight")).toBe(1);
    expect(moveFocus(grid, 0, "ArrowDown")).toBe(3);
    expect(moveFocus(grid, 8, "ArrowLeft")).toBe(7);
    expect(moveFocus(grid, 8, "ArrowUp")).toBe(5);
  });

  it("goes over a black square to the next white one", () => {
    expect(moveFocus(grid, 3, "ArrowRight")).toBe(5);
    expect(moveFocus(grid, 1, "ArrowDown")).toBe(7);
  });

  it("stays put at the edge, or with only black squares ahead", () => {
    expect(moveFocus(grid, 0, "ArrowLeft")).toBe(0);
    expect(moveFocus(grid, 0, "ArrowUp")).toBe(0);
    expect(moveFocus(grid, 1, "ArrowRight")).toBe(1);
    expect(moveFocus(grid, 5, "ArrowUp")).toBe(5);
  });

  it("ignores other keys", () => {
    expect(moveFocus(grid, 3, "Enter")).toBe(3);
  });
});

describe("focusStart", () => {
  it("starts where the solve's cursor stood", () => {
    expect(focusStart(grid, 7)).toBe(7);
  });

  it("starts on the first white square without one, or on a black square", () => {
    expect(focusStart(grid, null)).toBe(0);
    expect(focusStart({ ...grid, blocks: new Set([0, 2, 4]) }, 4)).toBe(1);
  });
});
