import { describe, expect, it } from "vitest";
import { CHAIRS_REACH, TABLE_ROOM } from "./measures";
import { Tabletop } from "./tabletop";

const settle = (top: Tabletop, turning = false, still = false): number => {
  let n = 0;
  while (top.step(1 / 60, turning, still) && n < 600) n += 1;
  return n / 60;
};

describe("the table among the puzzles", () => {
  it("down, its chairs keep to its own ground at every distance", () => {
    const top = new Tabletop();
    for (const s of [18, 38, 70, 158, 330])
      expect(top.radius(s, 440, 220) * CHAIRS_REACH).toBeLessThanOrEqual(
        TABLE_ROOM + 1e-9,
      );
    // And is not lost where there is room for it.
    expect(top.radius(38, 440, 220) * 38).toBeGreaterThan(18);
  });
  it("is smaller among minis", () => {
    const top = new Tabletop();
    expect(top.radius(158, 440, 220, 1 / 3)).toBeLessThan(
      top.radius(158, 440, 220) * 0.7,
    );
  });
  it("touched it comes up large enough to turn, and stays up while it is turned back", () => {
    const top = new Tabletop();
    top.raise(true);
    settle(top);
    expect(top.radius(38, 440, 220) * 38).toBeGreaterThan(80);
    top.raise(false);
    settle(top, true);
    expect(top.up).toBe(1);
    settle(top);
    expect(top.up).toBe(0);
  });
  it("beside its puzzles and not among them, it comes up no further than the screen's edge", () => {
    const top = new Tabletop();
    top.raise(true);
    settle(top);
    expect(top.radius(150, 440, 130) * 150 * CHAIRS_REACH).toBeLessThan(130);
  });
  it("a mouse over it brings it up a little", () => {
    const top = new Tabletop();
    top.noticed = true;
    settle(top);
    expect(top.up).toBeGreaterThan(0.1);
    expect(top.up).toBeLessThan(0.5);
  });
});
