// The name tag on the reveal's board is never wider than the board: its names stay a row while the
// row fits, else stack one to a line at full size, and the tag slides inside the board's edges. A
// room-wide title in a big room names everyone, and its row ran past both edges of the board.
import { describe, expect, it } from "vitest";
import { tagFits, tagLeft, tagStacks, tagTop } from "./tagFit";

describe("the row or the stack", () => {
  it("keeps a row that fits the board", () => {
    expect(tagStacks(300, 351)).toBe(false);
    expect(tagStacks(351, 351)).toBe(false);
  });

  it("stacks a row a pixel too wide: eight names in a big room on a phone", () => {
    expect(tagStacks(352, 351)).toBe(true);
    expect(tagStacks(724, 351)).toBe(true);
  });

  it("never stacks before the board is measured", () => {
    expect(tagStacks(724, 0)).toBe(false);
    expect(tagStacks(0, 0)).toBe(false);
  });
});

describe("where the tag stands across the board", () => {
  it("is centred on its squares where the board has room", () => {
    expect(tagLeft(160, 120, 400)).toBe(100);
  });

  it("slides inside the board near either edge, never past it", () => {
    // A whole room of four on the slow cooker, near the left edge at 390 px: cut off before.
    expect(tagLeft(20, 120, 400)).toBe(0);
    expect(tagLeft(390, 120, 400)).toBe(280);
  });

  it("fills a board it is as wide as", () => {
    expect(tagLeft(300, 400, 400)).toBe(0);
  });
});

describe("where the tag stands down the board", () => {
  it("stands on its squares' row line however tall its stack", () => {
    expect(tagTop(180, false, 40, 6, -100)).toBe(134);
    expect(tagTop(180, false, 150, 6, -100)).toBe(24);
  });

  it("hangs from the row line under squares near the top", () => {
    expect(tagTop(90, true, 150, 6, -100)).toBe(96);
  });

  it("never rises past the stage's top", () => {
    expect(tagTop(90, false, 200, 6, -60)).toBe(-60);
  });
});

describe("a tag too tall for the room over its squares", () => {
  it("stays on the board while it fits", () => {
    expect(tagFits(180, false, 150, 6, -100, 400)).toBe(true);
    expect(tagFits(90, true, 150, 6, -100, 400)).toBe(true);
  });

  it("gives its names to the band: eight stacked under the bottom rows of a phone's board", () => {
    // The full house in the big room at 390 px: its line at 306 of a 351 px board, the band below.
    expect(tagFits(306, true, 216, 6, -170, 380)).toBe(false);
    expect(tagFits(180, false, 300, 6, -100, 400)).toBe(false);
  });
});
