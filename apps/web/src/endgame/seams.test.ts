// The endgame's open decisions, each one swappable thing (seams.ts). These pin the web's
// reference choices today, so a swap is a reviewed change to this file and not a drift.
import { describe, expect, it } from "vitest";
import { holdTheBoard } from "./collision";
import { COLLISION, OPENING, STORY_KEEPS_BAND } from "./seams";
import { splitOpening } from "./told";

describe("the open decisions, as the web has them today", () => {
  it("a collision holds the board", () => {
    expect(COLLISION).toBe(holdTheBoard);
  });

  it("the opening is the first placement, then the first word's sentence as its own row", () => {
    expect(OPENING).toBe(splitOpening);
  });

  it("the band keeps naming the open word while Story is open", () => {
    expect(STORY_KEEPS_BAND).toBe(true);
  });
});
