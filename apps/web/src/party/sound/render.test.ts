import { describe, expect, it } from "vitest";
import { EVENING, loudness, RENDERS, wav } from "./render";

describe("render", () => {
  it("wav is 16-bit stereo PCM with the RIFF header a player reads", () => {
    const l = new Float32Array([0, 0.5, -1, 2]);
    const r = new Float32Array([0, -0.5, 1, -2]);
    const bytes = wav(l, r, 44100);
    const view = new DataView(bytes.buffer);
    const text = (at: number, n: number) =>
      String.fromCharCode(...bytes.subarray(at, at + n));
    expect(text(0, 4)).toBe("RIFF");
    expect(text(8, 8)).toBe("WAVEfmt ");
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(34, true)).toBe(16);
    expect(text(36, 4)).toBe("data");
    expect(view.getUint32(40, true)).toBe(16);
    // Interleaved, clipped at full scale.
    expect([1, 2, 3].map((i) => view.getInt16(44 + i * 4, true))).toEqual([
      16383, -32767, 32767,
    ]);
    expect(view.getInt16(46 + 4, true)).toBe(-16383);
  });

  it("renders every moment the TV sounds, each under its own name", () => {
    const kinds = new Set(RENDERS.flatMap((r) => r.moments.map((m) => m.m.k)));
    for (const k of [
      "arrive",
      "leave",
      "key",
      "doze",
      "wake",
      "voteOpen",
      "ballot",
      "votePass",
      "mark",
      "finish",
    ])
      expect(kinds).toContain(k);
    const names = RENDERS.map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("loudness reads EBU Tech 3341's first case: a stereo 1 kHz sine at -23 dBFS is -23 LUFS", () => {
    const sr = 48000;
    const sine = (amp: number, seconds: number) =>
      Float32Array.from(
        { length: sr * seconds },
        (_, i) => amp * Math.sin((2 * Math.PI * 1000 * i) / sr),
      );
    const s = sine(10 ** (-23 / 20), 20);
    expect(loudness(s, s, sr)).toBeCloseTo(-23, 1);
    // Gating: ten seconds of silence after it leaves the reading where it was.
    const padded = new Float32Array(sr * 30);
    padded.set(s);
    expect(loudness(padded, padded, sr)).toBeCloseTo(-23, 1);
    // Ungated, the silence counts: two thirds of the clip is silence, so 1.76 dB lower.
    expect(loudness(padded, padded, sr, false)).toBeCloseTo(
      -23 + 10 * Math.log10(2 / 3),
      1,
    );
  });

  it("the evening is a minute to a minute and a half of every moment the TV sounds", () => {
    const last = Math.max(...EVENING.moments.map((m) => m.delay));
    // The render rings on seven seconds past the last moment.
    expect(last + 7).toBeGreaterThanOrEqual(60);
    expect(last + 7).toBeLessThanOrEqual(90);
    const kinds = new Set(EVENING.moments.map((m) => m.m.k));
    for (const k of [
      "arrive",
      "leave",
      "key",
      "doze",
      "wake",
      "voteOpen",
      "ballot",
      "votePass",
      "mark",
      "finish",
    ])
      expect(kinds).toContain(k);
    const delays = EVENING.moments.map((m) => m.delay);
    expect([...delays].sort((a, b) => a - b)).toEqual(delays);
  });
});
