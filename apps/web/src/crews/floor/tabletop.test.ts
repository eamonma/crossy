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
    const top = new Tabletop(false);
    for (const s of [18, 38, 70, 158, 330])
      expect(top.radius(s, 440) * CHAIRS_REACH).toBeLessThanOrEqual(
        TABLE_ROOM + 1e-9,
      );
    // And is not lost where there is room for it.
    expect(top.radius(38, 440) * 38).toBeGreaterThan(18);
  });
  it("is smaller among minis", () => {
    const top = new Tabletop(false);
    expect(top.radius(158, 440, 1 / 3)).toBeLessThan(
      top.radius(158, 440) * 0.7,
    );
  });
  it("touched it comes up large enough to turn, and stays up while it is turned back", () => {
    const top = new Tabletop(false);
    top.raise(true);
    settle(top);
    expect(top.radius(38, 440) * 38).toBeGreaterThan(80);
    top.raise(false);
    settle(top, true);
    expect(top.up).toBe(1);
    settle(top);
    expect(top.up).toBe(0);
  });
  it("a mouse over it brings it up a little", () => {
    const top = new Tabletop(false);
    top.noticed = true;
    settle(top);
    expect(top.up).toBeGreaterThan(0.1);
    expect(top.up).toBeLessThan(0.5);
  });
});

describe("its bell", () => {
  const table = { at: [0, 0, 0], q: [0, 0, 0, 1], k: 1 } as const;
  /** How far its top is over its foot. */
  const tall = (top: Tabletop): number => {
    const { q } = top.bell(table, 0);
    return 1 - 2 * (q[0] ** 2 + q[1] ** 2);
  };
  it("stands while there is sound, rings once and stops, and lies down while there is none", () => {
    const top = new Tabletop(false);
    expect(tall(top)).toBeLessThan(0.1);
    top.ring(true);
    top.step(1 / 30, false, false);
    expect(settle(top)).toBeGreaterThan(0.4);
    expect(tall(top)).toBeCloseTo(1, 2);
    top.ring(false);
    expect(settle(top)).toBeLessThan(4);
    expect(tall(top)).toBeLessThan(0.1);
  });
  it("goes round with the table", () => {
    const top = new Tabletop(true);
    const [a, b] = [top.bell(table, 0).at, top.bell(table, Math.PI).at];
    expect(a[0]).toBeCloseTo(-b[0], 5);
  });
});
