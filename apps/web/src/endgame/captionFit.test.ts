// Where a moment's words fit (ENDGAME-SURFACE.md 2.5 and 2.8): on a desktop one caption has the
// caption room, at one type step chosen from the room's height; on a phone a moment is one line
// in a strip under the board, at the largest size that fits, two lines at the smallest when
// nothing does. Never clipped.
import { describe, expect, it } from "vitest";
import {
  CAPTION_STEPS,
  HEADLINE_LINE,
  STRIP_MOST,
  STRIP_SIZES,
  captionLines,
  captionStep,
  stripFit,
  stripHeight,
} from "./captionFit";

describe("the phone's strip", () => {
  /** A line of text `at17` px wide at 17 px, scaling with its size. */
  const text = (at17: number) => (size: number) => (at17 * size) / 17;

  it("sets a moment in one line at the largest size from 17 px down to 15 px that fits the width", () => {
    expect(STRIP_SIZES).toEqual([17, 16, 15]);
    expect(stripFit(text(300), 340)).toEqual({ size: 17, lines: 1 });
    expect(stripFit(text(350), 340)).toEqual({ size: 16, lines: 1 });
    expect(stripFit(text(380), 340)).toEqual({ size: 15, lines: 1 });
  });

  it("when no size fits one line, takes two lines at 15 px rather than clip", () => {
    expect(stripFit(text(500), 340)).toEqual({ size: 15, lines: 2 });
  });

  it("stays under 56 px tall, two lines and all", () => {
    expect(STRIP_MOST).toBe(56);
    for (const size of STRIP_SIZES)
      for (const lines of [1, 2] as const)
        expect(stripHeight(size, lines)).toBeLessThanOrEqual(STRIP_MOST);
  });
});

describe("the caption room's one type size", () => {
  it("is the largest step at which a headline's line fits the room, chosen from the room alone", () => {
    // A desktop room of 140 px takes the full size.
    expect(captionStep(140, true)).toBe(1);
    for (const desktop of [false, true])
      for (let half = 10; half <= 200; half += 0.5) {
        const step = captionStep(half, desktop);
        expect(CAPTION_STEPS).toContain(step);
        const line = HEADLINE_LINE[desktop ? "desktop" : "phone"];
        const larger = CAPTION_STEPS.filter((s) => s > step);
        if (step * line <= half)
          for (const s of larger) expect(s * line).toBeGreaterThan(half);
        // Too short for any step: the smallest, clipped as a last resort.
        else expect(step).toBe(CAPTION_STEPS[CAPTION_STEPS.length - 1]);
      }
  });

  it("never grows as the room shrinks", () => {
    let last = Infinity;
    for (let half = 200; half >= 10; half -= 1) {
      const step = captionStep(half, false);
      expect(step).toBeLessThanOrEqual(last);
      last = step;
    }
  });

  it("counts the headline lines the room holds at that size", () => {
    expect(captionLines(25, false)).toBe(1);
    expect(captionLines(140, true)).toBe(4);
  });
});
