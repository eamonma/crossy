// Crosstopher on the TV, Bookends: the render greets in the lobby and sees the room out at the
// finish; between, the flat mark blinks when someone joins and dozes through a stall, waking on
// the letter that ends it. One Crosstopher per screen (brand.md).
import { describe, expect, it } from "vitest";
import {
  blinksOnJoin,
  crosstopherFor,
  DOZE_STILL,
  stallDim,
  wakes,
} from "./beats";
import { STALL_MS } from "./phase";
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
  it("shows the render at the bookends and the flat mark between", () => {
    expect(ALL.map((p) => [p, crosstopherFor(p)])).toEqual([
      ["lobby", "render"],
      ["solving", "mark"],
      ["vote", "mark"],
      ["stall", "mark"],
      ["finish", "render"],
      ["rest", "mark"],
    ]);
  });
});

describe("blinksOnJoin", () => {
  it("blinks only where the flat mark is on screen: the render cannot", () => {
    for (const p of ALL)
      expect(blinksOnJoin(p)).toBe(crosstopherFor(p) === "mark");
  });
});

describe("stallDim (the doze: the lights go down through a stall)", () => {
  it("is full light until the room stalls", () => {
    expect(stallDim(0, false)).toBe(1);
    expect(stallDim(STALL_MS - 1, false)).toBe(1);
    expect(stallDim(STALL_MS - 1, true)).toBe(1);
  });

  it("dims slowly over the next hundred seconds, to half", () => {
    expect(stallDim(STALL_MS, false)).toBe(1);
    expect(stallDim(STALL_MS + 50_000, false)).toBeCloseTo(0.75);
    expect(stallDim(STALL_MS + 100_000, false)).toBeCloseTo(0.5);
    expect(stallDim(STALL_MS + 900_000, false)).toBeCloseTo(0.5);
  });

  it("under Reduce Motion is one still level for the whole stall, no ramp", () => {
    expect(stallDim(STALL_MS, true)).toBe(DOZE_STILL);
    expect(stallDim(STALL_MS + 900_000, true)).toBe(DOZE_STILL);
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

  it("leaves a stall-ending finish to the render: the finish always wins", () => {
    expect(wakes("stall", "finish")).toBe(false);
  });
});
