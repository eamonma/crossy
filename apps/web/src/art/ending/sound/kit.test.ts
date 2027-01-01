// The fourteen sounds of a show, as numbers: each is there, is as loud as it was set, ends in silence, and is at the
// pitch that was asked for. What they sound like is for ears.
import { STAGE_SOUNDS } from "@crossy/protocol/stage";
import { describe, expect, it } from "vitest";
import { channels, loudestRms, midi, peakOf } from "../../../party/sound/dsp";
import { KIT, makeSound } from "./kit";

const SR = 24_000;

describe("the sounds of a show", () => {
  for (const sound of STAGE_SOUNDS)
    it(`${sound}: as loud as it was set, under full, and ending in silence`, () => {
      const made = makeSound(SR, sound);
      for (const side of channels(made)) {
        expect(side.every(Number.isFinite)).toBe(true);
        expect(Math.abs(side[0]!)).toBeLessThan(0.05);
        expect(Math.abs(side.at(-1)!)).toBeLessThan(0.001);
        expect(side.length / SR).toBeLessThan(3);
      }
      expect(peakOf(made)).toBeLessThanOrEqual(0.9);
      expect(loudestRms(made, SR)).toBeGreaterThan(KIT[sound].level - 3);
      expect(loudestRms(made, SR)).toBeLessThan(KIT[sound].level + 0.1);
    });

  it("a show is made the same every time", () => {
    expect(makeSound(SR, "splash")).toEqual(makeSound(SR, "splash"));
  });

  it("the ones with a pitch are at the note that the show says", () => {
    const strength = (side: Float32Array, hz: number): number => {
      let [re, im] = [0, 0];
      side.forEach((v, i) => {
        re += v * Math.cos((2 * Math.PI * hz * i) / SR);
        im += v * Math.sin((2 * Math.PI * hz * i) / SR);
      });
      return Math.hypot(re, im);
    };
    for (const sound of ["pluck", "bell", "drone"] as const)
      for (const note of [55, 64, 79]) {
        const [side] = channels(makeSound(SR, sound, note));
        const at = (n: number) => strength(side!, midi(n));
        for (const off of [-2, -1, 1, 2])
          expect(at(note), `${sound} ${note}`).toBeGreaterThan(
            3 * at(note + off),
          );
      }
  });
});
