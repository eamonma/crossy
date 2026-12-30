// The rink's wall as it shows itself at the edge of the screen. The iPhone's own, by the same names.
import { NUMBERS } from "@crossy/air-hockey";
import { describe, expect, it } from "vitest";
import { CELLS, Fence, around, outside } from "./fence";

const HALF = { x: 2, y: 4 };
const fence = (half = HALF): Fence => new Fence({ x: 0, y: 0 }, half);
const run = (one: Fence, seconds: number): void => {
  for (let t = 0; t < seconds; t += 1 / 120) one.step(1 / 120);
};

describe("the wall that answers", () => {
  it("raises a longer piece at each bounce, and is whole at the last, however unlucky", () => {
    for (const half of [HALF, { x: 7, y: 3 }]) {
      const one = fence(half);
      let was = 0;
      for (let k = 0; k < NUMBERS.door.pieces.length; k += 1) {
        expect(one.isWhole).toBe(false);
        one.raise({ x: half.x, y: 0.3 });
        expect(one.share).toBeGreaterThan(was);
        was = one.share;
      }
      expect(one.isWhole).toBe(true);
    }
  });

  it("is up where the glass is, and nowhere else", () => {
    const one = fence();
    one.raise({ x: 2, y: 1 });
    run(one, 1);
    const at = Math.round(around({ x: 2, y: 1 }, HALF) * CELLS);
    expect(one.heights[at]).toBe(1);
    expect(one.heights[(at + CELLS / 2) % CELLS]).toBe(0);
    expect(one.share).toBeCloseTo(NUMBERS.door.pieces[0]!, 1);
  });

  it("goes round once, from the near left corner, with no gap and no jump", () => {
    let was = around({ x: -2, y: 4 }, HALF);
    expect(was).toBeCloseTo(0);
    const corners = [
      [2, 4],
      [2, -4],
      [-2, -4],
      [-2, 3.99],
    ] as const;
    let from: readonly [number, number] = [-2, 4];
    for (const to of corners) {
      for (let k = 1; k <= 50; k += 1) {
        const at = around(
          {
            x: from[0] + ((to[0] - from[0]) * k) / 50,
            y: from[1] + ((to[1] - from[1]) * k) / 50,
          },
          HALF,
        );
        expect(at).toBeGreaterThan(was);
        expect(at - was).toBeLessThan(0.02);
        was = at;
      }
      from = to;
    }
    expect(was).toBeGreaterThan(0.99);
  });

  it("goes down again, all of it, from where it was last met", () => {
    const one = fence();
    one.raise({ x: 2, y: 1 });
    run(one, 1);
    expect(one.isDown).toBe(false);
    one.sink();
    run(one, 1.5);
    expect(one.isDown).toBe(true);
  });

  it("has no step in its top where a piece ends", () => {
    const one = fence();
    one.raise({ x: 2, y: 0 });
    run(one, 1);
    const { profile } = one;
    for (let i = 0; i < CELLS; i += 1)
      expect(Math.abs(profile[i]! - profile[(i + 1) % CELLS]!)).toBeLessThan(
        0.25,
      );
  });

  it("knows how far outside the edge the glass is, in the corners too", () => {
    const edge = { middle: { x: 1, y: 1 }, half: { x: 3, y: 2 }, corner: 0.6 };
    expect(outside(edge, { x: 1, y: 1 }, 0.3).far).toBeLessThan(-1);
    const right = outside(edge, { x: 4, y: 1 }, 0.3);
    expect(right.far).toBeCloseTo(0.3);
    expect(right.way).toEqual({ x: 1, y: 0 });
    const corner = outside(edge, { x: 4, y: 3 }, 0.3);
    expect(corner.far).toBeGreaterThan(0.3);
    expect(corner.way.x).toBeCloseTo(Math.SQRT1_2);
  });
});
