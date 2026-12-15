// The TV's frame: the board in the middle at the largest size its aspect allows, and the QR only
// in the lobby.
import { describe, expect, it } from "vitest";
import { BOARD_MAX, boardBox, joinShown, spacedCode } from "./layout";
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
