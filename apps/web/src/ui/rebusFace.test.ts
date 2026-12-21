// The rebus type ladder (design/solve/REBUS.md R20 to R23): how a square's letters sit at rest, as
// data, in the board's 36-unit square. One reader for every web surface that draws a square.
import { describe, expect, it } from "vitest";
import {
  CAP_ADVANCE,
  CAP_HEIGHT,
  INK_WIDTH,
  NARROW_INK_WIDTH,
  rebusFace,
  rebusScale,
} from "./rebusFace";

const MAX = "ABCDEFGHIJ";

describe("R20 the ladder: one line to four letters, two lines from five", () => {
  it("a single letter is today's glyph: 24 units on the 32 baseline", () => {
    const face = rebusFace("A");
    expect(face.lines).toEqual(["A"]);
    expect(face.size).toBe(24);
    expect(face.baselines).toEqual([32]);
  });

  it("two to four letters stay on one line, each step smaller", () => {
    const sizes = ["AB", "ABC", "ABCD"].map((v) => rebusFace(v));
    for (const f of sizes) expect(f.lines).toHaveLength(1);
    expect(sizes.map((f) => f.size)).toEqual([17, 14, 11.5]);
  });

  it("five to ten letters break onto two lines, the longer line on top", () => {
    expect(rebusFace("HEART").lines).toEqual(["HEA", "RT"]);
    expect(rebusFace("ABCDEF").lines).toEqual(["ABC", "DEF"]);
    expect(rebusFace("ABCDEFG").lines).toEqual(["ABCD", "EFG"]);
    expect(rebusFace(MAX).lines).toEqual(["ABCDE", "FGHIJ"]);
  });

  it("the sizes never grow as a value lengthens", () => {
    let last = Infinity;
    for (let n = 1; n <= 10; n++) {
      const size = rebusFace(MAX.slice(0, n)).size;
      expect(size).toBeLessThanOrEqual(last);
      last = size;
    }
  });

  it("ten letters stand at least 9 units tall: about a third of a single letter, never a speck", () => {
    expect(rebusFace(MAX).size).toBeGreaterThanOrEqual(9);
  });
});

describe("R21 every line fits the square, clear of the number and the frame", () => {
  for (let n = 1; n <= 10; n++) {
    const value = MAX.slice(0, n);
    it(`${n} letters fit the ink width`, () => {
      const face = rebusFace(value);
      for (const line of face.lines)
        expect(line.length * CAP_ADVANCE * face.size).toBeLessThanOrEqual(
          INK_WIDTH + 0.01,
        );
    });
    it(`${n} letters sit under the clue number and above the square's foot`, () => {
      const face = rebusFace(value);
      const top = face.baselines[0]! - CAP_HEIGHT * face.size;
      const bottom = face.baselines[face.baselines.length - 1]!;
      expect(top).toBeGreaterThanOrEqual(11);
      expect(bottom).toBeLessThanOrEqual(34);
    });
  }
});

describe("R22 a friend's puck narrows the ink, never covers it", () => {
  it("the narrow face fits the narrow width, shifted toward the start", () => {
    for (let n = 2; n <= 10; n++) {
      const face = rebusFace(MAX.slice(0, n), { narrow: true });
      for (const line of face.lines)
        expect(line.length * CAP_ADVANCE * face.size).toBeLessThanOrEqual(
          NARROW_INK_WIDTH + 0.01,
        );
      expect(face.x).toBeLessThan(18);
      // Clear of the puck, which begins at x 25.
      for (const line of face.lines)
        expect(
          face.x + (line.length * CAP_ADVANCE * face.size) / 2,
        ).toBeLessThanOrEqual(25 + 0.01);
    }
  });

  it("a single letter keeps its own size when narrow: the step aside is the caller's", () => {
    expect(rebusFace("A", { narrow: true }).size).toBe(24);
  });
});

describe("R24 small squares scale the same ladder", () => {
  it("rebusScale is a rung's size against the single glyph's", () => {
    expect(rebusScale("A")).toBe(1);
    expect(rebusScale("HEART")).toBeCloseTo(11 / 24);
    expect(rebusScale("")).toBe(1);
  });
});

describe("R23 empty and unknown values draw nothing", () => {
  it("an empty value has no lines", () => {
    expect(rebusFace("").lines).toEqual([]);
  });
});
