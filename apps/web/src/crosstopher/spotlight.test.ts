// One Crosstopher on a screen at a time, ranked: finish > milestone glance > join blink. A finish
// that arrives while a glance or a blink is up cuts it short and plays in full; a glance or a blink
// that would land during a finish is dropped; between a glance and a blink the later one drops.
import { describe, expect, it, vi } from "vitest";
import { createSpotlight } from "./spotlight";

describe("the spotlight", () => {
  it("a join 0.5 s before the finish still gets the full finish wake, the blink cut short", () => {
    const s = createSpotlight();
    const cutBlink = vi.fn();
    expect(s.take(1_000, 1_000, "join", cutBlink)).toBe(true);
    expect(s.take(1_500, 7_950, "finish")).toBe(true);
    expect(cutBlink).toHaveBeenCalledTimes(1);
    // The finish holds its whole length.
    expect(s.take(9_449, 1_000, "milestone")).toBe(false);
    expect(s.take(9_450, 1_000, "milestone")).toBe(true);
  });

  it("a finish inside a glance cuts the glance short and plays in full", () => {
    const s = createSpotlight();
    const cutGlance = vi.fn();
    expect(s.take(0, 1_000, "milestone", cutGlance)).toBe(true);
    expect(s.take(400, 7_950, "finish")).toBe(true);
    expect(cutGlance).toHaveBeenCalledTimes(1);
    expect(s.take(8_349, 1_000, "join")).toBe(false);
  });

  it("a glance or a blink that would land during a finish is dropped", () => {
    const s = createSpotlight();
    const cutFinish = vi.fn();
    expect(s.take(0, 7_950, "finish", cutFinish)).toBe(true);
    expect(s.take(100, 1_000, "milestone")).toBe(false);
    expect(s.take(7_000, 1_000, "join")).toBe(false);
    expect(s.take(7_949, 7_950, "finish")).toBe(false);
    expect(cutFinish).not.toHaveBeenCalled();
  });

  it("between a glance and a blink the later one drops", () => {
    const s = createSpotlight();
    const cut = vi.fn();
    expect(s.take(0, 1_000, "milestone", cut)).toBe(true);
    expect(s.take(500, 1_000, "join")).toBe(false);
    expect(s.take(1_000, 1_000, "join", cut)).toBe(true);
    expect(s.take(1_500, 1_000, "milestone")).toBe(false);
    expect(cut).not.toHaveBeenCalled();
  });

  it("is free again the moment one ends; a dropped moment never held it", () => {
    const s = createSpotlight();
    expect(s.take(0, 1_000, "milestone")).toBe(true);
    expect(s.take(500, 1_000, "join")).toBe(false);
    expect(s.take(1_000, 1_000, "join")).toBe(true);
    expect(s.take(2_000, 1_000, "milestone")).toBe(true);
  });
});
