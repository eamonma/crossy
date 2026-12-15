// One Crosstopher on a screen at a time: a milestone glance, a finish wake and the header's join
// blink never overlap; whichever comes second is dropped (the owner's ruling of 2026-12-14).
import { describe, expect, it } from "vitest";
import { createSpotlight } from "./spotlight";

describe("the spotlight", () => {
  it("the first moment takes it; a second while it plays is dropped", () => {
    const s = createSpotlight();
    expect(s.take(1_000, 1_000)).toBe(true);
    expect(s.take(1_500, 7_950)).toBe(false);
    expect(s.take(1_999, 1_000)).toBe(false);
  });

  it("is free again the moment the first ends, and a dropped moment never held it", () => {
    const s = createSpotlight();
    expect(s.take(0, 1_000)).toBe(true);
    expect(s.take(500, 7_950)).toBe(false);
    expect(s.take(1_000, 1_000)).toBe(true);
    expect(s.take(2_000, 1_000)).toBe(true);
  });
});
