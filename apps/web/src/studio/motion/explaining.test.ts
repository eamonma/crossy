import { describe, expect, it } from "vitest";
import { STEP_MS, Explaining } from "./explaining";
import { recordedRun } from "./recorded/runs.test-util";

const open = (playing: boolean) =>
  new Explaining(recordedRun("small"), { playing });
const run = (it: Explaining, ms: number) => {
  for (let t = 0; t < ms; t += 16) it.tick(16);
};
const letters = ({ scene }: Explaining) =>
  [...scene.letter].filter((code) => code !== 0).length;

describe("how autofill works", () => {
  it("plays its six steps in twenty seconds and rests on the filled grid", () => {
    const it = open(true);
    let ms = 0;
    for (; it.state.read().playing && ms < 60_000; ms += 16) it.tick(16);
    expect(it.state.read().step).toBe(5);
    expect(ms).toBeGreaterThan(18_000);
    expect(ms).toBeLessThan(22_000);
    expect(letters(it)).toBe(21);
  });

  it("shows what each step says, from the recorded run", () => {
    const it = open(false);
    run(it, 1000);
    expect(letters(it)).toBe(0);
    expect(Math.max(...it.scene.heat)).toBeGreaterThan(0.1);
    it.go(1);
    run(it, 600);
    expect(Math.max(...it.scene.light)).toBeGreaterThan(0.5);
    expect(letters(it)).toBe(0);
    it.go(2);
    run(it, 3000);
    expect(letters(it)).toBeGreaterThan(0);
    it.go(4);
    run(it, 3000);
    expect(Math.max(...it.scene.cross)).toBeGreaterThan(0.5);
    it.go(5);
    run(it, 4000);
    expect(letters(it)).toBe(21);
  });

  it("goes back as well as on, and stops at the ends", () => {
    const it = open(false);
    it.go(5);
    run(it, 4000);
    it.go(0);
    expect(letters(it)).toBe(0);
    it.go(-1);
    expect(it.state.read().step).toBe(0);
    it.go(9);
    expect(it.state.read().step).toBe(5);
  });

  it("begins again when it is played from the end", () => {
    const it = open(false);
    it.go(5);
    it.play();
    expect(it.state.read()).toEqual({ step: 0, playing: true });
    run(it, STEP_MS + 100);
    expect(it.state.read().step).toBe(1);
    it.pause();
    run(it, STEP_MS * 2);
    expect(it.state.read()).toEqual({ step: 1, playing: false });
  });
});
