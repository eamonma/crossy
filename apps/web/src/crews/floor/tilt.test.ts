import { describe, expect, it } from "vitest";
import { Tilt } from "./tilt";

const R = 170;
const settle = (tilt: Tilt, at = 1): void => {
  for (let i = 0; i < 400 && tilt.step(1 / 60, at, false); i += 1);
};

describe("a puzzle turned in the glass", () => {
  it("to the left its squares come off, all of them within a turn a thumb can make", () => {
    const tilt = new Tilt();
    tilt.take();
    expect(tilt.shows).toBeNull();
    tilt.drag(-R * 0.5, 0, R);
    expect(tilt.shows).toBeGreaterThan(0.2);
    expect(tilt.shows).toBeLessThan(0.8);
    tilt.drag(-R * 1.1, 0, R);
    expect(tilt.shows).toBe(0);
    tilt.letGo(0, R);
    // It waits for the squares, and comes round with them.
    tilt.step(1 / 60, 0.2, false);
    expect(tilt.a).toBeLessThan(-0.7);
    settle(tilt);
    expect(tilt.a).toBe(0);
  });

  it("to the right it goes over past half way, or when it is flicked, and comes back the same way", () => {
    const tilt = new Tilt();
    tilt.take();
    tilt.drag(R * 0.4, 0, R);
    tilt.letGo(0, R);
    expect(tilt.over).toBe(false);
    tilt.take();
    tilt.drag(R * 0.4, 0, R);
    tilt.letGo(900, R);
    settle(tilt);
    expect([tilt.over, tilt.backs, tilt.a]).toEqual([true, true, Math.PI]);
    expect(tilt.shows).toBeNull();
    tilt.take();
    tilt.drag(-R * 1.4, 0, R);
    tilt.letGo(0, R);
    settle(tilt);
    expect([tilt.over, tilt.a]).toEqual([false, 0]);
  });
});
