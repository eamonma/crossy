// The colours on the back of a puzzle are the people's own (ui/identityRoster.ts), and stand off the black disc.
import { describe, expect, it } from "vitest";
import { NUMBERS } from "@crossy/long-player";
import { IDENTITY_ROSTER } from "../../../ui/identityRoster";

const parts = (hex: string): number[] =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const light = (hex: string): number =>
  parts(hex)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string): number =>
  (light(a) + 0.05) / (light(b) + 0.05);

describe.each([
  ["day", "light"],
  ["night", "dark"],
] as const)("the line by %s", (when, ground) => {
  const { people, disc, clay, ink } = NUMBERS.colours[when];
  it("has each person's colour, no further toward white than it takes to be seen on the disc", () => {
    IDENTITY_ROSTER.forEach((slot, i) => {
      const [own, on] = [slot[ground], people[i]!];
      if (contrast(own, disc) >= 3.1) return expect(on).toBe(own);
      expect(contrast(on, disc), slot.name).toBeLessThan(3.3);
      // The same share of the way to white in red, green and blue.
      const shares = parts(own).map((v, k) => (parts(on)[k]! - v) / (1 - v));
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThan(0.02);
      expect(Math.min(...shares)).toBeGreaterThan(-0.01);
    });
  });
  it("has nothing on it that is lost there, and words that are read off the clay", () => {
    for (const colour of people)
      expect(contrast(colour, disc)).toBeGreaterThan(2.95);
    expect(contrast(clay, ink)).toBeGreaterThan(7);
  });
});
