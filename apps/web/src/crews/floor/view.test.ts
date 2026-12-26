import { describe, expect, it } from "vitest";
import { toScreen } from "./camera";
import type { Frame } from "./camera";
import { View } from "./view";

const frame = (w: number, h: number): Frame => ({
  w,
  h,
  inset: { l: 10, r: 10, t: 60, b: 90 },
});
const EDGES = { x0: -4, x1: 3, y0: -5, y1: 6 };
function view() {
  const it = new View();
  it.resize(frame(440, 956));
  it.refit(EDGES, 1);
  return it;
}
const settle = (it: View): void => {
  for (let i = 0; i < 90 && it.step(1 / 60, false); i += 1);
};

describe("the view", () => {
  it("follows the floor's edges while all of it is in sight, and stays put closer in", () => {
    const it = view();
    const all = it.cam.s;
    it.refit({ x0: -1, x1: 1, y0: -1, y1: 1 }, 1);
    expect(it.cam.s).toBeGreaterThan(all);
    it.zoomBy(2);
    const near = it.cam;
    it.refit(EDGES, 1);
    expect([it.near, it.cam]).toEqual([true, near]);
  });

  it("closer in, what was under the fingers stays there, and all the way out is the whole again", () => {
    const it = view();
    const held = it.floorAt(120, 500);
    it.look(it.cam.s * 2, 120, 500, held);
    const { x, y } = it.floorAt(120, 500);
    expect(x).toBeCloseTo(held.x, 1);
    expect(y).toBeCloseTo(held.y, 1);
    it.zoomBy(0.1);
    expect([it.near, it.cam]).toEqual([false, it.whole]);
  });

  it("glides back to the whole and stops; with less motion it is there at once", () => {
    for (const still of [false, true]) {
      const it = view();
      it.zoomBy(3);
      it.showAll();
      expect(it.step(1 / 60, still)).toBe(true);
      expect(it.cam.s === it.whole.s).toBe(still);
      settle(it);
      expect(it.cam).toEqual(it.whole);
      expect(it.step(1 / 60, still)).toBe(false);
    }
  });

  it("taken from its place in the page to the whole screen, nothing jumps", () => {
    const small = { ...frame(400, 300), inset: { l: 5, r: 5, t: 5, b: 5 } };
    const it = new View();
    it.resize(small);
    it.refit(EDGES);
    const puzzle = { x: 1.5, y: -2 };
    const was = toScreen(small, it.cam, puzzle);
    it.resize(frame(1440, 900), { x: 40, y: 200 });
    const now = toScreen(it.frame, it.cam, puzzle);
    // A larger canvas has its eye further off, so what is far from the middle leans a little less.
    expect(Math.abs(now.x - was.x - 40)).toBeLessThan(8);
    expect(Math.abs(now.y - was.y - 200)).toBeLessThan(8);
    settle(it);
    expect(it.cam).toEqual(it.whole);
  });
});
