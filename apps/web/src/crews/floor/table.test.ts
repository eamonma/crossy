import { describe, expect, it } from "vitest";
import { PER_TURN, Table } from "./table";

const TAU = Math.PI * 2;
function table(count: number) {
  const it_ = new Table(() => count);
  const run = (seconds: number, still = false): void => {
    for (let t = 0; t < seconds; t += 1 / 120) it_.step(1 / 120, still);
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

describe("the table", () => {
  it("one turn back is twelve puzzles", () => {
    const { it: t, round } = table(30);
    expect(t.shown).toBe(30);
    round(-1);
    expect(t.shown).toBeCloseTo(30 - PER_TURN, 6);
    expect(t.away).toBe(true);
  });

  it("let go it waits, and then goes forward to today and stops", () => {
    const { it: t, run, round } = table(30);
    round(-1.5);
    t.letGo(0);
    run(0.5);
    expect(t.shown).toBeCloseTo(12, 1);
    run(6);
    expect([t.turn, t.shown]).toEqual([0, 30]);
    expect(t.step(1 / 60, false)).toBe(false);
  });

  it("let go fast it runs on, and never past the first puzzle", () => {
    const { it: t, run, round } = table(30);
    round(-0.5);
    const at = t.shown;
    t.letGo(-20);
    run(0.3);
    expect(t.shown).toBeLessThan(at - 5);
    run(1);
    expect(t.shown).toBeGreaterThanOrEqual(0);
    run(20);
    expect(t.shown).toBe(30);
  });

  it("past today there is nothing: it leans, and comes back", () => {
    const { it: t, run, round } = table(5);
    round(2);
    expect(t.shown).toBe(5);
    expect(t.turn).toBeLessThan(0.51);
    t.letGo(0);
    run(4);
    expect(t.turn).toBe(0);
  });

  it("is in one hand at a time, and the keyboard's is given up to a finger", () => {
    const { it: t, run } = table(30);
    t.hold(8);
    run(2);
    expect(t.shown).toBeCloseTo(8, 1);
    expect(t.take("a", 0)).toBe(true);
    expect(t.take("b", 0)).toBe(false);
  });

  it("with less motion it does not run on", () => {
    const { it: t, run, round } = table(30);
    round(-1);
    const at = t.shown;
    t.letGo(-20);
    run(0.3, true);
    expect(t.shown).toBeCloseTo(at, 2);
  });
});
