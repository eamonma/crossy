// The collision rule's room on the page (design/post-game/ENDGAME-WEB-ROOM-PROTO.md, "Promoted";
// the iOS lab's EndgamePacing.slot): two at a time, the caption room is two fixed halves, so no
// caption changes size mid-read. The rule's timing is held in clock.test.ts.
import { describe, expect, it } from "vitest";
import {
  CAPTION_STEPS,
  HEADLINE_LINE,
  SLOT_GAP,
  captionLines,
  captionStep,
  slot,
} from "./collision";

describe("the caption room's slots", () => {
  it("one at a time it is the whole room", () => {
    expect(slot(0, 120, 1)).toEqual({ y: 0, height: 120 });
  });

  it("two at a time it is two fixed halves, SLOT_GAP (10 px, iOS's) between, 0 on top", () => {
    expect(SLOT_GAP).toBe(10);
    expect(slot(0, 120, 2)).toEqual({ y: 0, height: 55 });
    expect(slot(1, 120, 2)).toEqual({ y: 65, height: 55 });
  });
});

describe("the caption room's one type size", () => {
  it("is the largest step at which a headline's line fits a half, chosen from the room alone", () => {
    // A 390 x 844 phone: 25 px halves take a 20 px headline at 0.92 (23.6 px a line).
    expect(captionStep(25, false)).toBe(0.92);
    // A desktop half of 140 px takes the full size.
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

  it("never grows as the half shrinks", () => {
    let last = Infinity;
    for (let half = 200; half >= 10; half -= 1) {
      const step = captionStep(half, false);
      expect(step).toBeLessThanOrEqual(last);
      last = step;
    }
  });

  it("counts the headline lines a half holds at that size", () => {
    expect(captionLines(25, false)).toBe(1);
    expect(captionLines(140, true)).toBe(4);
  });
});
