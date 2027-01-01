// The chord a show comes home on is the one the finish's piece lands on.
import { LANDS_AT } from "@crossy/finish-sound";
import { describe, expect, it } from "vitest";
import { landing } from "./load";

describe("the chord that a show comes home on", () => {
  it("is the piece from its landing to its end, and comes in without a click", () => {
    const rate = 1000;
    const piece = Float32Array.from({ length: 5200 }, (_, i) =>
      i < LANDS_AT ? 0.1 : 0.8,
    );
    const chord = landing(piece, rate);
    expect(chord).toHaveLength(5200 - LANDS_AT + 6);
    expect(chord[0]).toBe(0);
    expect(chord[6]).toBeCloseTo(0.8);
    expect(piece[LANDS_AT - 1]).toBeCloseTo(0.1);
  });
});
