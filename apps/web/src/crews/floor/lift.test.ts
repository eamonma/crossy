import { describe, expect, it } from "vitest";
import { HIGH } from "./glass";
import { lifted } from "./lift";
import { Eye, LEVEL, add, spin } from "./math";
import type { Pose } from "./math";

const eye = new Eye();
[eye.w, eye.h, eye.f] = [440, 956, 3250];
eye.look([0, -12, 40], [0, -0.29, 0.96], [0, 1, 0]);
const low: Pose = { at: [1, -2, 0], q: LEVEL, k: 0.5 };
const hand = { x: 220, y: 480, r: 180 };

describe("on its way to the hand", () => {
  it("starts from where it lies", () => {
    expect(lifted(eye, low, hand, 0, { a: 0, b: 0 })).toBe(low);
    const { x, y } = eye.see(lifted(eye, low, hand, 0.01, { a: 0, b: 0 }).at);
    const was = eye.see(low.at);
    expect(Math.hypot(x - was.x, y - was.y)).toBeLessThan(6);
  });
  it("is in the middle of the hand and as large as that, however it is turned", () => {
    for (const a of [0, -0.9, Math.PI]) {
      const { at, q, k } = lifted(eye, low, hand, 1, { a, b: 0.2 });
      const middle = eye.see(add(at, spin(q, [0, 0, HIGH * 0.42 * k])));
      expect(middle.x).toBeCloseTo(hand.x, 3);
      expect(middle.y).toBeCloseTo(hand.y, 3);
      expect(k * middle.s).toBeCloseTo(hand.r, 3);
    }
  });
});
