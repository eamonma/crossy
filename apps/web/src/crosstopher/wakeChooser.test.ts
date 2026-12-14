// The finish wake's chooser: which black square opens its eyes, and whether one does at all.
import { describe, expect, it } from "vitest";
import { finishWake, wakeBlock } from "./wakeChooser";
import type { WakeBoard } from "./wakeChooser";

/** A board from rows of `.` (a square) and `#` (a block). */
function grid(...rows: string[]): WakeBoard {
  const blocks = new Set<number>();
  rows
    .join("")
    .split("")
    .forEach((c, i) => c === "#" && blocks.add(i));
  return { cols: rows[0]!.length, rows: rows.length, blocks };
}

describe("which black square wakes", () => {
  it("the block beside the last square filled", () => {
    // the last square is (1,1); its only neighbour block is (1,2)
    const b = grid("....", "..#.", "....");
    expect(wakeBlock(b, 5)).toBe(6);
  });

  it("beside means in the same row first, and on its left before its right, so he looks across at it as the icon does", () => {
    const b = grid(".#.", "#.#", ".#.");
    expect(wakeBlock(b, 4)).toBe(3);
    const noLeft = grid(".#.", "..#", ".#.");
    expect(noLeft.blocks.has(3)).toBe(false);
    expect(wakeBlock(noLeft, 4)).toBe(5);
    const column = grid(".#.", "...", ".#.");
    expect(wakeBlock(column, 4)).toBe(1);
  });

  it("the nearest block when none is next door", () => {
    const b = grid("#....", ".....", "....#");
    // (1,3): (2,4) is a diagonal step away, (0,0) is three columns off
    expect(wakeBlock(b, 8)).toBe(14);
    // (1,1): (0,0) is the diagonal neighbour
    expect(wakeBlock(b, 6)).toBe(0);
  });

  it("none on a board with no black square", () => {
    expect(wakeBlock(grid("...", "...", "..."), 4)).toBeNull();
  });
});

describe("whether he wakes at all (INV-3)", () => {
  const board = grid("....#", ".....", ".....");
  const live = { bloom: true, finalCell: 3, reduce: false, board };

  it("INV-3: on a live finish he wakes beside the finishing square and looks at it", () => {
    const w = finishWake(live);
    expect(w).not.toBeNull();
    expect(w!.block).toBe(4);
    expect(w!.cell).toBe(3);
    // the square is to his left, level with him
    expect(w!.gaze[0]).toBeLessThan(-0.5);
    expect(Math.abs(w!.gaze[1])).toBeLessThan(1e-9);
  });

  it("INV-3: never on a revisit, where the room opened finished", () => {
    expect(finishWake({ ...live, bloom: false })).toBeNull();
  });

  it("INV-3: never on a finish learned from a resync, which names no finishing square", () => {
    expect(finishWake({ ...live, finalCell: null })).toBeNull();
  });

  it("never on a board with no black square", () => {
    expect(
      finishWake({ ...live, board: grid("...", "...", "...") }),
    ).toBeNull();
  });

  it("never under Reduce Motion", () => {
    expect(finishWake({ ...live, reduce: true })).toBeNull();
  });

  it("looks up at a square above him, and down at one below", () => {
    const b = grid(".....", "..#..", ".....");
    const up = finishWake({ ...live, board: b, finalCell: 2 });
    expect(up!.block).toBe(7);
    expect(up!.gaze[1]).toBeGreaterThan(0.5);
    const down = finishWake({ ...live, board: b, finalCell: 12 });
    expect(down!.gaze[1]).toBeLessThan(-0.5);
  });
});
