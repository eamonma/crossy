import { describe, expect, it } from "vitest";
import { RENDERS, wav } from "./render";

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
});
