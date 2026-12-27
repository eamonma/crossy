import { describe, expect, it } from "vitest";
import { spring } from "./motion";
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

describe("a puzzle's back in the light", () => {
  it("goes as far past flat one way as it does the other before it turns, so that its sheen can be played with", () => {
    const tilt = new Tilt();
    tilt.turnOver();
    settle(tilt);
    tilt.take();
    tilt.drag(R * 3, R * 3, R);
    expect(tilt.a - Math.PI).toBeCloseTo(0.7, 6);
    expect(tilt.b).toBeCloseTo(0.5, 6);
    tilt.letGo(0, R);
    settle(tilt);
    expect([tilt.over, tilt.a, tilt.b]).toEqual([true, Math.PI, 0]);
  });
});

describe("a puzzle on its way to the hand", () => {
  /** Step one until it rests, with how far it is up beside it, as the world has it. */
  const comes = (swings: boolean, still = false) => {
    const tilt = new Tilt();
    if (swings) tilt.arrives();
    let [up, v, t, most, at] = [0, 0, 0, 0, 0];
    for (let rest = 0; rest < 3;) {
      const more = tilt.step(1 / 60, 1, still);
      [up, v] = spring(up, v, 1, 3.2, still ? 1 : 0.78, 1 / 60);
      t += 1 / 60;
      if (tilt.a > most) [most, at] = [tilt.a, t];
      rest = more || Math.abs(v) + Math.abs(up - 1) > 0.006 ? 0 : rest + 1;
    }
    return { tilt, seconds: t, most: (most * 180) / Math.PI, at };
  };
  it("swings sixteen degrees past flat as it arrives, so that its other side is guessed at, and settles", () => {
    const { tilt, seconds, most, at } = comes(true);
    expect(most).toBeCloseTo(16, 0);
    // In the same movement: as it comes to the hand, and not after a pause there.
    expect(at).toBeGreaterThan(0.12);
    expect(at).toBeLessThan(0.36);
    expect(seconds - comes(false).seconds).toBeLessThan(0.5);
    expect([tilt.a, tilt.b, tilt.over]).toEqual([0, 0, false]);
  });
  it("with less motion it does not", () => {
    expect(comes(true, true).most).toBe(0);
  });
  it("a finger takes it over at any moment, from where it is", () => {
    for (let frames = 1; frames < 50; frames += 4) {
      const tilt = new Tilt();
      tilt.arrives();
      for (let i = 0; i < frames; i += 1) tilt.step(1 / 60, 1, false);
      const { a } = tilt;
      tilt.take();
      tilt.step(1 / 60, 1, false);
      expect(tilt.a).toBe(a);
      tilt.drag(17, 0, R);
      expect(tilt.a).toBeCloseTo(a + 17 / (R * 0.92), 9);
      tilt.letGo(0, R);
      settle(tilt);
      expect(tilt.a).toBe(0);
    }
  });
  it("put back or turned over before it has settled, it does that", () => {
    const tilt = new Tilt();
    tilt.arrives();
    for (let i = 0; i < 6; i += 1) tilt.step(1 / 60, 1, false);
    tilt.turnOver();
    settle(tilt);
    expect(tilt.a).toBe(Math.PI);
  });
});
