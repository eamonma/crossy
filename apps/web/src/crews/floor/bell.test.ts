import { describe, expect, it } from "vitest";
import { Bell, TALL, bellAt } from "./bell";
import { fit, toScreen } from "./camera";
import type { Frame } from "./camera";
import { blank, laid, laidAs } from "./floor.test-util";
import { edgesOf, grainOf } from "./ground";
import { insetsFor } from "./insets";
import { plateAt } from "./plate";

const SCREENS = [
  [320, 568],
  [375, 667],
  [440, 956],
  [844, 390],
  [1440, 900],
] as const;
const frame = (w: number, h: number): Frame => ({
  w,
  h,
  inset: insetsFor(w, true),
});

describe("where the bell stands", () => {
  it.each(SCREENS)(
    "on %i by %i a thumb can press it, and it is on the screen",
    (w, h) => {
      const { x, y, r } = bellAt(frame(w, h));
      expect(2 * r).toBeGreaterThanOrEqual(44);
      expect(x + r).toBeLessThanOrEqual(w - 4);
      expect(y + r / 2).toBeLessThanOrEqual(h - 4);
    },
  );

  it.each(SCREENS)("on %i by %i it stands over no puzzle", (w, h) => {
    const minis = laidAs(Array.from({ length: 10 }, () => blank(5)));
    for (const { stones } of [1, 3, 10, 25, 200]
      .map((n) => laid(n))
      .concat(minis)) {
      const it_ = frame(w, h);
      const edges = edgesOf(stones!);
      const cam = fit(it_, edges, grainOf(stones!));
      const foot = toScreen(it_, cam, { x: edges.x1, y: edges.y1 });
      const { y, r } = bellAt(it_);
      expect(foot.y).toBeLessThan(y - r * TALL);
    }
  });

  it.each(SCREENS)("on %i by %i the card is never over it", (w, h) => {
    const bell = bellAt(frame(w, h));
    const { x0 } = bell.keeps;
    for (const foot of [h * 0.3, h * 0.6, h - 130, h])
      for (const wide of [120, 280, 360]) {
        const size = { w: Math.min(wide, w - 20), h: 72 };
        const by = { x: w / 2, top: 80, foot };
        const at = plateAt(
          { w, h, top: 50, keeps: bell.keeps },
          size,
          by,
          true,
        );
        const clear = at.x + size.w <= x0 || at.y + size.h <= bell.keeps.y0;
        expect(clear).toBe(true);
        expect(at.x).toBeGreaterThanOrEqual(10);
      }
  });
});

describe("the bell", () => {
  const settle = (bell: Bell): number => {
    let n = 0;
    while (bell.step(1 / 60, false) && n < 600) n += 1;
    return n / 60;
  };
  it("its button goes down under a finger and comes up, and then nothing moves", () => {
    const bell = new Bell(false);
    bell.pressed = true;
    settle(bell);
    expect(bell.down).toBe(1);
    bell.pressed = false;
    expect(settle(bell)).toBeLessThan(1);
    expect(bell.down).toBe(0);
  });
  it("rings when the sound comes on, and not when it goes off", () => {
    const bell = new Bell(false);
    bell.ring(true);
    expect(bell.sounds).toBe(true);
    bell.step(1 / 60, false);
    expect(Math.abs(bell.shivers)).toBeGreaterThan(0);
    settle(bell);
    expect(bell.shivers).toBe(0);
    bell.ring(false);
    bell.step(1 / 60, false);
    expect([bell.sounds, bell.shivers]).toEqual([false, 0]);
  });
});
