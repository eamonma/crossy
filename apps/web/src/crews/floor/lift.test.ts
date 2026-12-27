import { describe, expect, it } from "vitest";
import { NUMBERS, heldHalf, sidesOf } from "@crossy/long-player";
import { CAP, HIGH, MIDDLE } from "./glass";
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

describe("a puzzle's front seen through the crystal", () => {
  /** Where on the foot a ray comes down that leaves the eye this far off its middle: straight in at the dome. */
  const comesDown = (off: number, eyeFar: number): number => {
    const [z, long] = [eyeFar + MIDDLE, Math.hypot(1, off)];
    const [dx, dz] = [off / long, -1 / long];
    const over = z - CAP.z;
    const b = dz * over;
    const t = -b - Math.sqrt(b * b - over * over + CAP.r ** 2);
    const [x, y] = [dx * t, z + dz * t];
    const [nx, nz] = [x / CAP.r, (y - CAP.z) / CAP.r];
    const [bends, c] = [1 / 1.5, -(nx * dx + nz * dz)];
    const m = bends * c - Math.sqrt(1 - bends ** 2 * (1 - c * c));
    return x - ((bends * dx + m * nx) / (bends * dz + m * nz)) * y;
  };
  const seen = (onFoot: number, eyeFar: number): number => {
    let [low, high] = [0, 1.2 / eyeFar];
    for (let i = 0; i < 50; i += 1) {
      const off = (low + high) / 2;
      if (comesDown(off, eyeFar) < onFoot) low = off;
      else high = off;
    }
    return low * eyeFar;
  };
  it("is as large as the shared numbers say, from as near or far as a screen has it", () => {
    const { half, shows, middle } = NUMBERS.held;
    expect(MIDDLE).toBeCloseTo(middle, 9);
    for (const far of [8.5, 12, 16, 17.3, 30])
      for (const side of [0.3, 0.6, 0.8, 0.94, 1]) {
        const wanted = seen(Math.min(half, (half * side) / shows), far);
        const back = heldHalf(sidesOf(side, 1), far, Math.PI);
        const front = (back[1] * far) / (far - middle);
        expect(Math.abs(front / wanted - 1)).toBeLessThan(0.002);
      }
  });
});
