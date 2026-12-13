// The endgame's open decisions, each one swappable thing (seams.ts). These pin the web's
// reference choices today, so a swap is a reviewed change to this file and not a drift.
import { describe, expect, it } from "vitest";
import { PAIR } from "./collision";
import { COLLISION, STORY_KEEPS_BAND } from "./seams";

describe("the open decisions, as the web has them today", () => {
  it("a collision is two at a time, then A (B+A, owner ruling 2026-12-13)", () => {
    expect(COLLISION).toBe(PAIR);
  });

  it("the band keeps naming the open word while Story is open", () => {
    expect(STORY_KEEPS_BAND).toBe(true);
  });
});
