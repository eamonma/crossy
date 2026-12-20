// Crosstopher on the TV: Front row, his render made for the TV, greets in the lobby in the board's
// cool light and sees the room out at the finish in its gold; between, the flat mark blinks when
// someone joins and dozes through a stall, waking on the letter that ends it. One Crosstopher per
// screen (brand.md).
import { describe, expect, it } from "vitest";
import {
  blinksOnJoin,
  crosstopherFor,
  DOZE_STILL,
  frontRowLight,
  stallDim,
  wakes,
} from "./beats";
import { BLOOM_UP_MS, stallMs } from "./phase";
import type { TvPhase } from "./phase";

const ALL: readonly TvPhase[] = [
  "lobby",
  "solving",
  "vote",
  "stall",
  "finish",
  "rest",
];

describe("crosstopherFor (one Crosstopher per screen)", () => {
  it("shows Front row at the bookends and the flat mark between", () => {
    expect(ALL.map((p) => [p, crosstopherFor(p)])).toEqual([
      ["lobby", "front-row"],
      ["solving", "mark"],
      ["vote", "mark"],
      ["stall", "mark"],
      ["finish", "front-row"],
      ["rest", "mark"],
    ]);
  });
});

describe("frontRowLight (the board is his only light: cool in the lobby, gold at the finish)", () => {
  it("is the board's cool light while the room gathers", () => {
    expect(frontRowLight("lobby", 0, false)).toBe("cool");
    expect(frontRowLight("lobby", 0, true)).toBe("cool");
  });

  it("turns gold as the finish bloom lands, once its rise is done", () => {
    expect(frontRowLight("finish", 0, false)).toBe("cool");
    expect(frontRowLight("finish", BLOOM_UP_MS - 1, false)).toBe("cool");
    expect(frontRowLight("finish", BLOOM_UP_MS, false)).toBe("gold");
    expect(frontRowLight("finish", 9_000, false)).toBe("gold");
  });

  it("under Reduce Motion is the gold still from the finish's first frame, no cross-fade", () => {
    expect(frontRowLight("finish", 0, true)).toBe("gold");
  });
});

describe("blinksOnJoin", () => {
  it("blinks only where the flat mark is on screen: Front row is a still and cannot", () => {
    for (const p of ALL)
      expect(blinksOnJoin(p)).toBe(crosstopherFor(p) === "mark");
  });
});

describe("stallDim (the doze: the lights go down through a stall)", () => {
  const STALL = stallMs(15, 15);

  it("is full light until the room stalls", () => {
    expect(stallDim(0, STALL, false)).toBe(1);
    expect(stallDim(STALL - 1, STALL, false)).toBe(1);
    expect(stallDim(STALL - 1, STALL, true)).toBe(1);
  });

  it("dims slowly over the next hundred seconds, to half", () => {
    expect(stallDim(STALL, STALL, false)).toBe(1);
    expect(stallDim(STALL + 50_000, STALL, false)).toBeCloseTo(0.75);
    expect(stallDim(STALL + 100_000, STALL, false)).toBeCloseTo(0.5);
    expect(stallDim(STALL + 900_000, STALL, false)).toBeCloseTo(0.5);
  });

  it("waits for the grid's own quiet: a mini dims sooner than a daily", () => {
    const mini = stallMs(5, 5);
    expect(stallDim(mini + 50_000, mini, false)).toBeCloseTo(0.75);
    expect(stallDim(mini + 50_000, STALL, false)).toBe(1);
  });

  it("under Reduce Motion is one still level for the whole stall, no ramp", () => {
    expect(stallDim(STALL, STALL, true)).toBe(DOZE_STILL);
    expect(stallDim(STALL + 900_000, STALL, true)).toBe(DOZE_STILL);
  });
});

describe("wakes (the letter that ends a stall wakes him)", () => {
  it("wakes when a stall gives way to solving", () => {
    expect(wakes("stall", "solving")).toBe(true);
  });

  it("does not wake for a letter in a room that was not stalled", () => {
    expect(wakes("solving", "solving")).toBe(false);
    expect(wakes("vote", "solving")).toBe(false);
  });

  it("leaves a stall-ending finish to Front row: the finish always wins", () => {
    expect(wakes("stall", "finish")).toBe(false);
  });
});
