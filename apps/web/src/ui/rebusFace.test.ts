// @vitest-environment happy-dom
// The rebus type ladder (design/solve/REBUS.md R20 to R24): how a square's letters sit at rest, as
// data, in the board's 36-unit square. One reader for every web surface that draws a square.
import { describe, expect, it } from "vitest";
import {
  ADVANCES,
  CAP_HEIGHT,
  INK_WIDTH,
  NARROW_INK_WIDTH,
  paintRebus,
  rebusAround,
  rebusFace,
  rebusScale,
} from "./rebusFace";
import type { RebusFace } from "./rebusFace";
import {
  BOARD_WEIGHTS,
  SQUARE_CHARS,
  schibstedAdvances,
} from "./schibsted.test-util";

const MAX = "ABCDEFGHIJ";
/** A narrow, even capital: every length of it reaches its rung's full size. */
const EVEN = "EEEEEEEEEE";
/** Values that stress the fit: wide capitals, digits, real rebus answers. */
const HARD = [
  "MOON",
  "WWWW",
  "WWWWWWWWWW",
  "MMMMM",
  "EIGHTY",
  "SEVENTY",
  "0123456789",
  "HEART",
  "QUEEN",
  "WATERMELON",
  MAX,
];
const EVERY_LENGTH = Array.from({ length: 10 }, (_, i) => MAX.slice(0, i + 1));

/** A line's ink in square units, measured by the shipped font: its letters and the tracking
 * between them. */
const inkOf = (line: string, face: RebusFace, weight: number): number =>
  [...line].reduce((sum, c) => sum + schibstedAdvances(weight)[c]!, 0) *
    face.size +
  (line.length - 1) * face.tracking;

describe("R20 the ladder: one line to four letters, two lines from five", () => {
  it("a single letter is today's glyph: 24 units on the 32 baseline, untracked", () => {
    for (const c of SQUARE_CHARS)
      expect(rebusFace(c)).toEqual({
        lines: [c],
        size: 24,
        baselines: [32],
        x: 18,
        tracking: 0,
      });
  });

  it("two to four letters stay on one line, each step smaller", () => {
    const faces = ["EE", "EEE", "EEEE"].map((v) => rebusFace(v));
    for (const f of faces) expect(f.lines).toHaveLength(1);
    expect(faces.map((f) => f.size)).toEqual([17, 14, 11.5]);
  });

  it("five to ten letters break onto two lines, the longer line on top", () => {
    expect(rebusFace("HEART").lines).toEqual(["HEA", "RT"]);
    expect(rebusFace("ABCDEF").lines).toEqual(["ABC", "DEF"]);
    expect(rebusFace("ABCDEFG").lines).toEqual(["ABCD", "EFG"]);
    expect(rebusFace(MAX).lines).toEqual(["ABCDE", "FGHIJ"]);
  });

  it("five to ten letters take their rungs", () => {
    const sizes = [5, 6, 7, 8, 9, 10].map(
      (n) => rebusFace(EVEN.slice(0, n)).size,
    );
    expect(sizes).toEqual([11, 11, 10, 10, 9.2, 9.2]);
  });

  it("the sizes never grow as a value lengthens", () => {
    let last = Infinity;
    for (let n = 1; n <= 10; n++) {
      const size = rebusFace(EVEN.slice(0, n)).size;
      expect(size).toBeLessThanOrEqual(last);
      last = size;
    }
  });

  it("ten letters stand about a third of a single letter, never a speck", () => {
    expect(rebusFace(EVEN).size).toBeGreaterThanOrEqual(9);
    expect(rebusFace(MAX).size).toBeGreaterThanOrEqual(8.5);
  });

  it("a wide line takes less than its rung; a value that fits keeps it", () => {
    expect(rebusFace("MOON").size).toBeLessThan(11.5);
    expect(rebusFace("WWWW").size).toBeLessThan(rebusFace("MOON").size);
    for (const [value, size] of [
      ["AB", 17],
      ["CAT", 14],
      ["TEN", 14],
      ["LEFT", 11.5],
      ["HEART", 11],
      ["EIGHTY", 11],
      ["SEVENTY", 10],
    ] as const)
      expect(rebusFace(value).size, value).toBe(size);
  });

  it("every rung shares the single glyph's visual centre", () => {
    const middle = (f: RebusFace) =>
      (f.baselines[0]! + f.baselines.at(-1)! - CAP_HEIGHT * f.size) / 2;
    const single = middle(rebusFace("A"));
    for (const value of [...EVERY_LENGTH, ...HARD])
      expect(middle(rebusFace(value)), value).toBeCloseTo(single);
  });

  it("small capitals take about 3% tracking", () => {
    for (const value of [...EVERY_LENGTH.slice(1), ...HARD]) {
      const face = rebusFace(value);
      expect(face.tracking, value).toBeCloseTo(face.size * 0.03);
    }
  });
});

describe("R21 every line fits the square, clear of the number and the frame", () => {
  it("the fit's widths cover the shipped font at every weight a board draws at", () => {
    for (const weight of BOARD_WEIGHTS)
      for (const c of SQUARE_CHARS) {
        const real = schibstedAdvances(weight)[c]!;
        const table = ADVANCES[c]![weight === 400 ? 0 : 1];
        expect(table, `${c} at ${weight}`).toBeGreaterThanOrEqual(real);
        expect(table, `${c} at ${weight}`).toBeLessThan(real + 0.03);
      }
  });

  for (const weight of BOARD_WEIGHTS)
    it(`every value fits the ink width at weight ${weight}`, () => {
      for (const value of [...EVERY_LENGTH.slice(1), ...HARD]) {
        const face = rebusFace(value, { weight });
        for (const line of face.lines)
          expect(
            inkOf(line, face, weight),
            `${value}: ${line}`,
          ).toBeLessThanOrEqual(INK_WIDTH);
      }
    });

  for (const value of new Set([...EVERY_LENGTH, ...HARD]))
    it(`${value} sits under the clue number and above the square's foot`, () => {
      const face = rebusFace(value);
      const top = face.baselines[0]! - CAP_HEIGHT * face.size;
      expect(top).toBeGreaterThanOrEqual(11);
      expect(face.baselines.at(-1)!).toBeLessThanOrEqual(34);
    });
});

describe("R22 a friend's puck narrows the ink, never covers it", () => {
  it("the narrow face fits the narrow width, shifted toward the start", () => {
    for (const value of [...EVERY_LENGTH.slice(1), ...HARD]) {
      const face = rebusFace(value, { narrow: true });
      expect(face.x).toBe(2 + NARROW_INK_WIDTH / 2);
      for (const line of face.lines) {
        const ink = inkOf(line, face, 400);
        expect(ink, `${value}: ${line}`).toBeLessThanOrEqual(NARROW_INK_WIDTH);
        // Clear of the puck, which begins at x 25.
        expect(face.x + ink / 2, `${value}: ${line}`).toBeLessThanOrEqual(25);
      }
    }
  });

  it("a value that fits beside the puck keeps its size", () => {
    expect(rebusFace("HEART", { narrow: true }).size).toBe(11);
    expect(rebusFace("LEFT", { narrow: true }).size).toBeCloseTo(8.71, 2);
  });

  it("a single letter keeps its own size when narrow: the step aside is the caller's", () => {
    expect(rebusFace("A", { narrow: true })).toEqual(rebusFace("A"));
  });
});

describe("R24 every square scales the same ladder", () => {
  it("rebusScale is a rung's size against the single glyph's", () => {
    expect(rebusScale("A")).toBe(1);
    expect(rebusScale("HEART")).toBeCloseTo(11 / 24);
    expect(rebusScale("")).toBe(1);
  });

  it("a square with its own single letter sets a rebus round that letter's centre", () => {
    const single = { size: 0.6, baseline: 0.89 };
    expect(rebusAround("A", single)).toEqual({
      lines: ["A"],
      size: 0.6,
      baselines: [0.89],
      tracking: 0,
    });
    const heart = rebusAround("HEART", single);
    expect(heart.lines).toEqual(["HEA", "RT"]);
    expect(heart.size).toBeCloseTo((0.6 * 11) / 24);
    expect(heart.tracking).toBeCloseTo(heart.size * 0.03);
    expect(
      (heart.baselines[0]! + heart.baselines[1]! - CAP_HEIGHT * heart.size) / 2,
    ).toBeCloseTo(0.89 - (CAP_HEIGHT * 0.6) / 2);
  });

  it("a square painted outside React takes the same tracking, and none for one letter", () => {
    const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
    paintRebus(text, "HEART", 36, 72);
    expect([...text.children].map((t) => t.textContent)).toEqual(["HEA", "RT"]);
    expect(Number(text.getAttribute("letter-spacing"))).toBeCloseTo(0.33);
    paintRebus(text, "A", 36, 72);
    expect(text.getAttribute("font-size")).toBe("24");
    expect(text.getAttribute("x")).toBe("54");
    expect(text.getAttribute("y")).toBe("104");
    expect(text.hasAttribute("letter-spacing")).toBe(false);
  });
});

describe("R23 empty and unknown values draw nothing", () => {
  it("an empty value has no lines", () => {
    expect(rebusFace("").lines).toEqual([]);
  });
});
