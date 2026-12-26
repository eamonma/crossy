import { describe, expect, it } from "vitest";
import {
  colourAtRest,
  edgesOf,
  fit,
  inView,
  moveTo,
  toFloor,
  toScreen,
} from "./camera";
import type { Frame } from "./camera";

const PHONE: Frame = { w: 440, h: 590, inset: { l: 10, r: 10, t: 14, b: 130 } };
const WIDE: Frame = { w: 800, h: 900, inset: { l: 40, r: 40, t: 40, b: 130 } };
const square = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    x: (i % 15) - 7,
    y: Math.floor(i / 15) - 6,
  }));

describe("the camera", () => {
  it("a point of the floor and its point on the screen lead to each other", () => {
    const cam = { x: 1.5, y: -2, s: 70 };
    for (const at of [
      { x: 0, y: 0 },
      { x: -4, y: 3.25 },
    ]) {
      const p = toScreen(PHONE, cam, at);
      const back = toFloor(PHONE, cam, p.x, p.y);
      expect(back.x).toBeCloseTo(at.x, 6);
      expect(back.y).toBeCloseTo(at.y, 6);
    }
  });

  it.each([1, 3, 10, 25, 50, 200])(
    "all of %i are in sight, clear of what stands over the edges",
    (n) => {
      const places = n < 5 ? square(200).slice(97, 97 + n) : square(n);
      for (const frame of [PHONE, WIDE]) {
        const edges = edgesOf(places);
        const cam = fit(frame, edges);
        for (const x of [edges.x0, edges.x1])
          for (const y of [edges.y0, edges.y1]) {
            const p = toScreen(frame, cam, { x, y });
            expect(p.x).toBeGreaterThanOrEqual(frame.inset.l - 1);
            expect(p.x).toBeLessThanOrEqual(frame.w - frame.inset.r + 1);
            expect(p.y).toBeGreaterThanOrEqual(frame.inset.t - 1);
            expect(p.y).toBeLessThanOrEqual(frame.h - frame.inset.b + 1);
          }
      }
    },
  );

  it("coming closer keeps the point under the finger, and going back ends at the whole", () => {
    const edges = edgesOf(square(200));
    const whole = fit(PHONE, edges);
    const held = toFloor(PHONE, whole, 200, 250);
    const near = moveTo(PHONE, whole, whole, edges, 120, 200, 250, held);
    expect(near.s).toBe(120);
    const p = toScreen(PHONE, near, held);
    expect(p.x).toBeCloseTo(200, 3);
    expect(p.y).toBeCloseTo(250, 3);
    expect(moveTo(PHONE, near, whole, edges, 1, 90, 90, held)).toEqual(whole);
    // Pulled far aside, some of it is still in sight.
    const away = moveTo(PHONE, near, whole, edges, 120, -5000, 250, held);
    expect(away.x).toBeLessThan(edges.x1 + 0.3);
  });

  it("thirty in view are in full colour, and past fifty a breath of it is left", () => {
    expect(colourAtRest(1)).toBe(1);
    expect(colourAtRest(30)).toBe(1);
    expect(colourAtRest(56)).toBeCloseTo(0.06, 6);
    expect(colourAtRest(200)).toBeCloseTo(0.06, 6);
    expect(inView(PHONE, { x: 0, y: 0, s: 60 }, 200)).toBeLessThan(56);
  });
});
