// The TV's frame: the board in the middle at the largest size its aspect allows, and the QR only
// in the lobby.
import { describe, expect, it } from "vitest";
import {
  BOARD_MAX,
  OPEN,
  boardBox,
  fitBox,
  joinShown,
  openBoard,
  rollBoard,
  spacedCode,
} from "./layout";
import type { TvPhase } from "./phase";

describe("boardBox", () => {
  it("fills the height for a square board", () => {
    expect(boardBox(15, 15)).toEqual({ w: BOARD_MAX.h, h: BOARD_MAX.h });
  });

  it("keeps a wide board inside the middle column, its height following", () => {
    const box = boardBox(30, 10);
    expect(box.w).toBe(BOARD_MAX.w);
    expect(box.h).toBeCloseTo(BOARD_MAX.w / 3);
  });

  it("keeps a tall board's width to its aspect", () => {
    const box = boardBox(10, 20);
    expect(box.h).toBe(BOARD_MAX.h);
    expect(box.w).toBeCloseTo(BOARD_MAX.h / 2);
  });
});

describe("joinShown (the QR is the lobby's alone)", () => {
  it("shows the QR in the lobby only: a solved room never says Scan to join", () => {
    const phases: readonly TvPhase[] = [
      "lobby",
      "solving",
      "vote",
      "stall",
      "finish",
      "rest",
    ];
    expect(phases.filter(joinShown)).toEqual(["lobby"]);
  });
});

describe("spacedCode", () => {
  it("sets the room code in groups of four, the read-aloud form", () => {
    expect(spacedCode("K7MPX4QD")).toBe("K7MP X4QD");
    expect(spacedCode("ABC")).toBe("ABC");
  });
});

describe("the solve frame (owner ruling 2026-12-19: Roll call, open clues)", () => {
  it("seats a square board at 58 units on the right, beside the 51-unit roll", () => {
    expect(rollBoard(15, 15)).toEqual({ x: 58.5, y: 4.75, w: 58, h: 58 });
  });

  it("keeps a wide board inside the frame, right-aligned and centred down", () => {
    const b = rollBoard(21, 15);
    expect(b.w).toBe(58);
    expect(b.x + b.w).toBe(116.5);
    expect(b.h).toBeCloseTo((58 * 15) / 21);
    expect(b.y + b.h / 2).toBeCloseTo(4.75 + 29);
  });

  it("makes the board small beside the open clues, its right edge where the roll's board had it", () => {
    const b = openBoard(15, 15);
    expect(b.w).toBe(OPEN.side);
    expect(b.x + b.w).toBe(116.5);
    // The clue columns end a gap before the board's column.
    expect(OPEN.cluesX + OPEN.cluesW).toBeLessThan(b.x);
  });

  it("fits any aspect within its box", () => {
    expect(fitBox(10, 20, { w: 30, h: 30 })).toEqual({ w: 15, h: 30 });
    expect(fitBox(20, 10, { w: 30, h: 30 })).toEqual({ w: 30, h: 15 });
  });
});
