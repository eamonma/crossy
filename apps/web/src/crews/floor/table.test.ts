import { describe, expect, it } from "vitest";
import { PER_TURN, Table } from "./table";

const TAU = Math.PI * 2;
function table(count: number) {
  const it_ = new Table(() => count);
  it_.recount();
  /** Every number of puzzles there were on the way. */
  const run = (seconds: number, still = false): number[] => {
    const were: number[] = [];
    for (let t = 0; t < seconds; t += 1 / 120) {
      it_.step(1 / 120, still);
      were.push(it_.there);
    }
    return were;
  };
  /** A finger round it, a little at a time. */
  const round = (turns: number): void => {
    it_.take("a", 0);
    for (let i = 1; i <= 200; i += 1) {
      const a = (turns * TAU * i) / 200;
      it_.drag(Math.atan2(Math.sin(a), Math.cos(a)));
    }
  };
  return { it: it_, run, round };
}
/** How often a list changes, and whether it ever turns round. */
const steps = (were: readonly number[]) =>
  were.slice(1).flatMap((n, i) => (n === were[i] ? [] : [n - were[i]!]));

describe("the table", () => {
  it("one turn back is twelve puzzles", () => {
    const { it: t, round } = table(30);
    expect(t.there).toBe(30);
    round(-1);
    expect(t.there).toBe(30 - PER_TURN);
    expect(t.away).toBe(true);
  });

  it("let go it waits, and then goes forward to today in one sweep and stops", () => {
    for (const count of [1, 3, 30, 200]) {
      const { it: t, run, round } = table(count);
      round(-Math.min(6, count / PER_TURN));
      const left = t.there;
      t.letGo(0);
      run(0.5);
      expect(t.there).toBe(left);
      const turns: number[] = [];
      for (let i = 0; i < 700; i += 1) {
        t.step(1 / 120, false);
        turns.push(t.turn);
      }
      expect([t.turn, t.there]).toEqual([0, count]);
      expect(t.step(1 / 60, false)).toBe(false);
      // It gathers speed and loses it, once.
      const speeds = turns.slice(1).map((v, i) => v - turns[i]!);
      const most = speeds.indexOf(Math.max(...speeds));
      expect(speeds.every((v) => v >= -1e-9)).toBe(true);
      const eased = (a: number, b: number, up: boolean): boolean =>
        speeds
          .slice(a, b)
          .every((v, i, all) =>
            i === 0
              ? true
              : up
                ? v >= all[i - 1]! - 1e-6
                : v <= all[i - 1]! + 1e-6,
          );
      expect(eased(0, most, true)).toBe(true);
      expect(eased(most, speeds.length, false)).toBe(true);
    }
  });

  it("the puzzles land one after another on the way", () => {
    const { it: t, run, round } = table(30);
    round(-2);
    t.letGo(0);
    const came = steps(run(6));
    expect(came).toHaveLength(24);
    expect(new Set(came)).toEqual(new Set([1]));
  });

  it("let go fast it runs on, slows evenly, and never goes past the first puzzle", () => {
    const { it: t, run, round } = table(60);
    round(-0.5);
    const at = t.there;
    t.letGo(-14);
    let last = Math.abs(t.speed);
    for (let i = 0; i < 600 && t.speed !== 0; i += 1) {
      t.step(1 / 120, false);
      const now = Math.abs(t.speed);
      expect(now).toBeLessThanOrEqual(last);
      expect(last - now).toBeLessThan(0.35);
      last = now;
    }
    expect(t.there).toBeLessThan(at - 10);
    t.letGo(-26);
    run(2);
    expect(t.there).toBeGreaterThanOrEqual(0);
    run(20);
    expect(t.there).toBe(60);
  });

  it("past today there is nothing: it leans, and comes back", () => {
    const { it: t, run, round } = table(5);
    round(2);
    expect(t.there).toBe(5);
    expect(t.turn).toBeLessThan(0.51);
    t.letGo(0);
    run(4);
    expect(t.turn).toBe(0);
  });

  it("is in one hand at a time, and the keyboard's is given up to a finger", () => {
    const { it: t, run } = table(30);
    t.hold(8);
    run(2);
    expect(t.there).toBe(8);
    expect(t.take("a", 0)).toBe(true);
    expect(t.take("b", 0)).toBe(false);
  });

  it("with less motion it does not run on", () => {
    const { it: t, run, round } = table(30);
    round(-1);
    const at = t.there;
    t.letGo(-20);
    run(0.3, true);
    expect(t.there).toBe(at);
  });
});

describe("a puzzle is there or it is not", () => {
  it("goes two thirds of the way to the one before, and comes back a third from there", () => {
    const { it: t } = table(10);
    const one = TAU / PER_TURN;
    t.take("a", 0);
    const to = (puzzles: number): number => {
      const now = t.turn / one;
      t.take("a", 0);
      t.letGo(0);
      t.take("a", 0);
      t.drag((puzzles - now) * one);
      return t.there;
    };
    expect([to(-0.6), to(-0.7), to(-0.4), to(-0.3)]).toEqual([10, 9, 9, 10]);
  });
  it("a finger that rests between two never makes one tremble", () => {
    const { it: t } = table(10);
    const one = TAU / PER_TURN;
    for (let rest = 0; rest < 3; rest += 0.05) {
      t.letGo(0);
      t.take("a", 0);
      t.drag(-rest * one - t.turn);
      const were: number[] = [];
      for (let i = 0; i < 60; i += 1) {
        t.drag((i % 2 === 0 ? 0.01 : 0) - rest * one);
        were.push(t.there);
      }
      expect(steps(were).length).toBeLessThanOrEqual(1);
      t.letGo(0);
    }
  });
});

describe("the rim rocks, for whoever has not turned it", () => {
  it("ten degrees back and home in six tenths of a second, and no puzzle goes", () => {
    for (const count of [1, 3, 200]) {
      const { it: t } = table(count);
      t.rock();
      expect(t.rocks).toBe(true);
      let [least, seconds] = [0, 0];
      const speeds: number[] = [];
      while (t.rocks) {
        const was = t.turn;
        t.step(1 / 120, false);
        seconds += 1 / 120;
        speeds.push(Math.abs(t.turn - was) * 120);
        least = Math.min(least, t.turn);
        expect(t.there).toBe(count);
      }
      expect((-least * 180) / Math.PI).toBeCloseTo(10, 1);
      expect(seconds).toBeCloseTo(0.6, 1);
      expect(t.turn).toBe(0);
      // It sets off and comes to rest without a jolt.
      expect(speeds[0]).toBeLessThan(0.1);
      expect(speeds.at(-1)).toBeLessThan(0.1);
    }
  });
  it("a hand on it is the end of that, from where it is", () => {
    const { it: t, run } = table(10);
    t.rock();
    run(0.25);
    const { turn } = t;
    expect(turn).toBeLessThan(-0.05);
    t.take("a", 1);
    t.step(1 / 120, false);
    expect([t.turn, t.rocks]).toEqual([turn, false]);
    t.drag(1);
    expect(t.turn).toBeCloseTo(turn, 9);
  });
  it("not while it is turned already", () => {
    const { it: t, round } = table(10);
    round(-0.3);
    t.rock();
    expect(t.rocks).toBe(false);
  });
});
