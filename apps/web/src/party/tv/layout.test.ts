// The TV's frame: the board in the middle at the largest size its aspect allows, and the QR only
// in the lobby.
import { describe, expect, it } from "vitest";
import {
  BOARD_MAX,
  OPEN,
  PAGE,
  boardBox,
  castFit,
  fitBox,
  joinShown,
  openCluesBox,
  pageBoard,
  rollBoard,
  textEms,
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

describe("the solve frame (owner rulings 2026-12-19 and 2026-12-20: Roll call, the open clues as a clue view)", () => {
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

  it("gives the open clues the whole frame under the clock: no board in that mode", () => {
    const box = openCluesBox(false);
    expect(box.x).toBe(3.5);
    expect(box.x + box.w).toBe(116.5);
    expect(box.y).toBeGreaterThanOrEqual(OPEN.headH);
    expect(box.y + box.h).toBeLessThanOrEqual(67.5 - 2.5);
  });

  it("with the join code on, the clues give up a rail on the right for its QR, clear of it", () => {
    const box = openCluesBox(true);
    expect(box.x + box.w + OPEN.railGap).toBe(116.5 - OPEN.rail);
    expect(OPEN.rail).toBeGreaterThanOrEqual(9);
  });

  it("fits any aspect within its box", () => {
    expect(fitBox(10, 20, { w: 30, h: 30 })).toEqual({ w: 15, h: 30 });
    expect(fitBox(20, 10, { w: 30, h: 30 })).toEqual({ w: 30, h: 15 });
  });
});

describe("the screening's Page (owner ruling 2026-12-19)", () => {
  const inside = (b: { x: number; y: number; w: number; h: number }) => {
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.w).toBeLessThanOrEqual(120);
    expect(b.y + b.h).toBeLessThanOrEqual(67.5);
  };

  it("the board on the left, Story's page beside it, the cast key along the foot, all in the frame", () => {
    for (const [cols, rows] of [
      [21, 21],
      [15, 15],
      [5, 5],
      [30, 10],
      [10, 20],
    ] as const) {
      const board = pageBoard(cols, rows);
      inside(board);
      inside(PAGE.column);
      inside(PAGE.cast);
      expect(board.x + board.w).toBeLessThan(PAGE.column.x);
      expect(board.y + board.h).toBeLessThan(PAGE.cast.y);
      expect(PAGE.column.y + PAGE.column.h).toBeLessThan(PAGE.cast.y);
    }
  });

  it("a square board as large as its room allows", () => {
    expect(pageBoard(21, 21)).toMatchObject({ w: 49, h: 49 });
  });

  it("the cast key stands clear of the row of controls' hint at the foot", () => {
    // Footlights.tsx's hint: 1.8 units of type, 1.3 units off the foot.
    const hintTop = 67.5 - 1.3 - 1.8 * 1.25;
    expect(PAGE.cast.y + PAGE.cast.h).toBeLessThanOrEqual(hintTop);
  });
});

describe("the cast key's form: every name whole, while two lines can hold them", () => {
  const all = (n: number, name: string) =>
    Array.from({ length: n }, () => name);
  it("a room of short names wears faces", () => {
    expect(castFit(all(6, "Mara"))).toEqual({ form: "faces", max: null });
  });

  it("six longer names give up their faces for dots", () => {
    expect(
      castFit([
        "Bartholomew",
        "Maximiliana",
        "Konstantinos",
        "Wilhelmina",
        "Christabelle",
        "Alessandro",
      ]),
    ).toEqual({ form: "dots", max: null });
  });

  it("a room too wide even for dots takes a second line, still whole", () => {
    expect(castFit(all(10, "Konstantinos"))).toEqual({
      form: "lines",
      max: null,
    });
  });

  it("past two lines a long name ends in an ellipsis, and a short one keeps its place", () => {
    const { form, max } = castFit([
      ...all(8, "Wilhelmina Cholmondeley-Featherstone"),
      "Ivo",
    ]);
    expect(form).toBe("lines");
    // Four to a line, with their dots and the gaps between.
    expect(max).toBeGreaterThan(15);
    expect(max).toBeLessThan(26);
  });

  it("a name in a script of wide letters is measured wide", () => {
    expect(textEms("山田太郎")).toBeGreaterThan(1.7 * textEms("abcd"));
    expect(textEms("👩‍👩‍👧")).toBeLessThan(1.5);
  });
});
