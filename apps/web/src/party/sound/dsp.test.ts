import { describe, expect, it } from "vitest";
import {
  blank,
  filter,
  finish,
  loudestRms,
  midi,
  peakOf,
  puff,
  ring,
  rng,
  roomResponse,
} from "./dsp";

const SR = 44100;

describe("dsp", () => {
  it("a seeded source repeats itself and differs by seed (every build of a sound is the same sound)", () => {
    const a = rng(7);
    const b = rng(7);
    const c = rng(8);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    expect(c()).not.toBe(xs[0]);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it("midi 69 is A 440 and an octave doubles", () => {
    expect(midi(69)).toBe(440);
    expect(midi(81)).toBeCloseTo(880, 9);
  });

  it("a partial rings at its pitch and falls 60 dB over its t60", () => {
    const out = ring(blank(SR, 1), SR, [{ f: 1000, a: 1, t60: 0.5 }]);
    // Positive-going zero crossings over the first 100 ms: about 100 for 1 kHz.
    let crossings = 0;
    for (let i = 1; i < SR / 10; i++)
      if ((out[i - 1] as number) < 0 && (out[i] as number) >= 0) crossings++;
    expect(crossings).toBeGreaterThanOrEqual(99);
    expect(crossings).toBeLessThanOrEqual(101);
    const early = peakOf(out.slice(0, SR / 20));
    const at = Math.floor(SR * 0.5);
    const late = peakOf(out.slice(at, at + SR / 100));
    expect(20 * Math.log10(late / early)).toBeCloseTo(-60, 0);
  });

  it("a lowpass passes the low and stops the high", () => {
    const sine = (f: number) =>
      ring(blank(SR, 0.2), SR, [{ f, a: 1, t60: 1e6, attack: 0 }]);
    const low = filter(sine(200), SR, "lowpass", 2000);
    const high = filter(sine(12000), SR, "lowpass", 2000);
    const tail = (s: Float32Array) => peakOf(s.slice(SR / 10));
    expect(tail(low)).toBeGreaterThan(0.95);
    expect(tail(high)).toBeLessThan(0.05);
  });

  it("finish scales to the asked peak, trims the silence after and ends at zero", () => {
    const s = blank(SR, 2);
    ring(s, SR, [{ f: 800, a: 0.3, t60: 0.1 }]);
    const done = finish(s, SR, 0.9);
    expect(peakOf(done)).toBeCloseTo(0.9, 6);
    expect(done.length).toBeLessThan(SR * 0.2);
    expect(Math.abs(done[done.length - 1] as number)).toBe(0);
  });

  it("finish treats both ears as one sound: one gain, one length", () => {
    const l = ring(blank(SR, 1), SR, [{ f: 500, a: 1, t60: 0.2 }]);
    const r = ring(blank(SR, 1), SR, [{ f: 500, a: 0.5, t60: 0.4 }]);
    const done = finish({ l, r }, SR, 0.9);
    expect(done.l.length).toBe(done.r.length);
    expect(peakOf(done.l)).toBeCloseTo(0.9, 6);
    expect(peakOf(done.r)).toBeLessThan(0.9);
  });

  it("puff is the same breath for the same seed", () => {
    const o = { seconds: 0.05, t60: 0.02, lp: 1400, hp: 180 };
    expect(puff(SR, rng(3), o)).toEqual(puff(SR, rng(3), o));
  });

  it("a room's response has unit energy in its left ear", () => {
    const ir = roomResponse(SR, {
      t60: 0.42,
      lp: 6200,
      preDelay: 0.006,
      early: 0.5,
      seed: 1,
    });
    let e = 0;
    for (const v of ir.l) e += v * v;
    expect(e).toBeCloseTo(1, 5);
  });

  it("loudestRms reads a steady full-scale sine at -3 dBFS", () => {
    const s = ring(blank(SR, 1), SR, [{ f: 441, a: 1, t60: 1e6, attack: 0 }]);
    expect(loudestRms(s, SR)).toBeCloseTo(-3.01, 1);
  });
});
