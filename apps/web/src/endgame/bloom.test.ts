// Today's completion drawing on the endgame's board (owner note, round 3: "i still like the
// drawing of full colour upon game completion"). A live finish draws the room's own bloom in the
// board's place: ink, the sweep into full owner colour, the held peak. At its settle beat it lifts
// off the endgame's board. It plays once, only on a finish seen live, and gives way at once to
// anything the person starts on the board.
import { describe, expect, it } from "vitest";
import { bloomPlain, bloomStart, bloomStep } from "./bloom";

describe("the completion bloom on the board", () => {
  it("draws on a live finish and not on a room opened finished", () => {
    expect(bloomStart(true, true)).toBe("drawing");
    expect(bloomStart(false, true)).toBe("gone");
    expect(bloomStart(true, false)).toBe("gone");
  });

  it("holds through the sweep and the peak, and lifts at the settle beat", () => {
    let p = bloomStart(true, true);
    p = bloomStep(p, { kind: "beat", settled: false });
    expect(p).toBe("drawing");
    p = bloomStep(p, { kind: "beat", settled: true });
    expect(p).toBe("lifting");
    p = bloomStep(p, { kind: "lifted" });
    expect(p).toBe("gone");
  });

  it("gives way at once when the person plays or opens a word mid-bloom", () => {
    expect(bloomStep("drawing", { kind: "board" })).toBe("lifting");
  });

  it("never draws again once gone, whatever the mosaic reports", () => {
    expect(bloomStep("gone", { kind: "beat", settled: false })).toBe("gone");
    expect(bloomStep("gone", { kind: "board" })).toBe("gone");
    expect(bloomStep("lifting", { kind: "beat", settled: false })).toBe(
      "lifting",
    );
  });
});

describe("the quiet phone's bloom plays in no one's colour (ENDGAME.md ruling 52)", () => {
  it("is decided as the bloom starts: a live finish with a TV in the room", () => {
    expect(bloomPlain(null, true, true)).toBe(true);
    expect(bloomPlain(null, true, false)).toBe(false);
  });

  it("is not decided before the bloom draws", () => {
    expect(bloomPlain(null, false, true)).toBeNull();
  });

  it("holds what it started with, so it never changes colour while it plays", () => {
    expect(bloomPlain(true, true, false)).toBe(true);
    expect(bloomPlain(false, true, true)).toBe(false);
  });
});
