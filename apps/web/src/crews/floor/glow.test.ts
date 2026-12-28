import { describe, expect, it } from "vitest";
import { Glow, PLAIN } from "./glow";
import type { V3 } from "./math";

describe("the light in the crystal", () => {
  const RED: V3 = [1, 0.4, 0.3];
  it("comes up once, reaches over the floor while it is asked to, takes a puzzle's colour, and is still", () => {
    const glow = new Glow();
    glow.light();
    const run = (seconds: number, wide: boolean, under: V3 | null): boolean => {
      let more = true;
      for (let t = 0; t < seconds; t += 1 / 60)
        more = glow.step(1 / 60, wide, under, false);
      return more;
    };
    run(1.5, true, null);
    expect(glow.reach).toBeGreaterThan(0.95);
    expect(run(4, false, RED)).toBe(false);
    expect([glow.strength, glow.reach, glow.tone]).toEqual([1, 0, RED]);
    run(3, false, null);
    expect(glow.tone).toEqual(PLAIN);
  });
  it("with less motion it is simply on", () => {
    const glow = new Glow();
    glow.light();
    glow.step(1 / 60, false, RED, true);
    expect([glow.strength, glow.tone]).toEqual([1, RED]);
    expect(glow.step(1 / 60, false, RED, true)).toBe(false);
  });
});
