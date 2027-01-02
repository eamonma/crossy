// A maker's pattern laid on a grid: where each mark comes, what becomes one shape, and what the first board gives away.
import { describe, expect, it } from "vitest";
import type {
  LookPattern,
  Mark,
  PatternMark,
  Strip,
} from "@crossy/protocol/boards";
import { countOf, shapesAt } from "../drawing";
import { FIFTEEN } from "../grids.test-util";
import { cutStrip, overLimits, readStrip } from "../index";
import { edgeOf } from "./geometry";
import type { Grid } from "./geometry";
import { drawPattern } from "./pattern";

const grid = (...lines: readonly string[]): Grid => ({
  cols: lines[0]!.length,
  rows: lines.length,
  blocks: new Set(
    [...lines.join("")].flatMap((one, i) => (one === "#" ? [i] : [])),
  ),
});
const dot = (...n: number[]): PatternMark => ({ shape: "dot", color: 1, n });
const COLORS = ["#101010", "#aa0000", "#00bb00"];
const of = (
  every: PatternMark[],
  more: Partial<LookPattern> = {},
): LookPattern => ({
  ...more,
  parts: [{ id: "a", every }],
});
/** Every mark that is no group, with the groups opened. */
const inkOf = (marks: readonly Mark[]): readonly Mark[] =>
  marks.flatMap((mark) => (mark.marks ? inkOf(mark.marks) : [mark]));
/** The places of the marks of color 1, in squares. */
const placesIn = (pattern: LookPattern, on: Grid): readonly string[] =>
  inkOf(drawPattern(pattern, on).drawing.marks)
    .filter(({ color }) => color === 1)
    .flatMap(({ at = [] }) => at.map(([x, y]) => `${x / 100} ${y / 100}`));
const stripOf = (pattern: LookPattern, on: Grid): Strip => {
  const { drawing, ...made } = drawPattern(pattern, on);
  const frame = { x: 0, y: 0, w: on.cols, h: on.rows };
  const colors = { day: COLORS, night: COLORS };
  return {
    things: [{ id: "p", on: made.on, drawing }],
    boards: [
      { things: { p: { shown: 1, colors, frame } } },
      { ms: 2000, hold: 800, things: { p: { state: 1 } } },
    ],
  };
};

describe("a pattern on a grid", () => {
  it("puts a mark on each black square, and on no other", () => {
    expect(placesIn(of([dot(6, 6, 3)]), grid("#.#", "...", ".#."))).toEqual([
      "0 0",
      "2 0",
      "1 2",
    ]);
  });

  it("goes on from one square to the next: what is over an edge comes in beside it", () => {
    // Half of it is on the next square, so the first of the two also shows the one before.
    expect(placesIn(of([dot(12, 6, 3)]), grid("..##."))).toEqual([
      "1 0",
      "2 0",
      "3 0",
    ]);
  });

  it("comes round every two squares where it is that large", () => {
    expect(
      placesIn(of([dot(12, 12, 9)], { size: 2 }), grid("####", "####")),
    ).toEqual(["0 0", "2 0"]);
  });

  it("lies on the open squares instead, with no ground", () => {
    const { on, drawing } = drawPattern(
      of([dot(6, 6, 3)], { over: "open" }),
      grid("#.#"),
    );
    expect(on).toBe("open");
    expect(countOf(drawing.marks)).toBe(1);
  });

  it("draws the marks of one color that never change as one shape a square", () => {
    const marks = [dot(3, 3, 2), dot(9, 9, 2), dot(3, 9, 2)];
    const on = grid("#.#");
    expect(countOf(drawPattern(of(marks), on).drawing.marks)).toBe(1 + 2);
    const growing = marks.map((mark) => ({ ...mark, later: true as const }));
    expect(countOf(drawPattern(of(growing), on).drawing.marks)).toBe(1 + 6);
  });

  it("keeps the order marks are drawn in when colors take turns", () => {
    const marks = [dot(6, 6, 5), { ...dot(6, 6, 4), color: 2 }, dot(6, 6, 3)];
    expect(
      inkOf(drawPattern(of(marks), grid("#")).drawing.marks).map(
        ({ color }) => color,
      ),
    ).toEqual([undefined, 1, 2, 1]);
  });

  it("cuts no hole where two blocks lie over each other, whichever way each was said", () => {
    const one = { shape: "block", color: 1, n: [0, 0, 12, 0, 12, 12, 0, 12] };
    const other = { ...one, n: [0, 0, 0, 12, 12, 12, 12, 0] };
    const { paths } = drawPattern(of([one, other]), grid("#")).drawing;
    const [first, second] = paths.at(-1)!.split(" Z");
    expect(second!.trim()).toBe("M100 0 L100 100 L0 100 L0 0");
    expect(first).toBe("M0 0 L100 0 L100 100 L0 100");
  });

  it("has marks of its own on a square that stands alone, and nothing of its neighbors'", () => {
    const pattern: LookPattern = {
      parts: [
        {
          id: "a",
          every: [dot(0, 6, 3)],
          alone: [{ ...dot(6, 6, 5), color: 2 }],
        },
      ],
    };
    const on = grid("##..#");
    expect(placesIn(pattern, on)).toEqual(["0 0", "1 0", "2 0"]);
    const alone = inkOf(drawPattern(pattern, on).drawing.marks).filter(
      ({ color }) => color === 2,
    );
    expect(alone.map(({ at }) => at)).toEqual([[[400, 0]]]);
  });

  it("turns a side's marks to each side that meets an open square", () => {
    const pattern: LookPattern = { parts: [{ id: "a", side: [dot(6, 0, 2)] }] };
    const [, side] = inkOf(
      drawPattern(pattern, grid("...", ".##", "...")).drawing.marks,
    );
    // The second square meets the grid's edge on its right, where the group goes on.
    expect(side!.at!.map(([x, , turn]) => [x, turn])).toEqual([
      [150, 0],
      [150, 180],
      [150, 270],
      [250, 0],
      [250, 180],
    ]);
  });

  it("gives marks with the same share the same squares", () => {
    const some = (share: number, color: number): PatternMark => ({
      ...dot(6, 6, 2),
      color,
      some: share,
    });
    const at = (color: number): unknown =>
      inkOf(
        drawPattern(of([some(0.4, 1), some(0.4, 2), dot(1, 1, 1)]), FIFTEEN)
          .drawing.marks,
      ).find((mark) => mark.color === color)!.at;
    expect(at(1)).toEqual(at(2));
    const count = (at(1) as unknown[]).length / FIFTEEN.blocks.size;
    expect(count).toBeGreaterThan(0.2);
    expect(count).toBeLessThan(0.6);
  });

  it("changes square by square from where it is told to begin", () => {
    const pattern = of([{ ...dot(6, 6, 3), later: true }], { from: "left" });
    const { drawing, ms } = drawPattern(pattern, grid("#.#.#"));
    expect(ms).toBe(2000);
    const sizesAt = (state: number): readonly number[] =>
      shapesAt(drawing, state, COLORS)
        .filter(({ color }) => color === COLORS[1])
        .map(({ m }) => Math.round(m[0] * 100) / 100);
    expect(sizesAt(0)).toEqual([]);
    expect(sizesAt(0.3)).toHaveLength(1);
    expect(sizesAt(1)).toEqual([1, 1, 1]);
  });

  it("passes over a shape that nobody here knows", () => {
    const star = { shape: "star", color: 1, n: [6, 6, 3, 5] };
    expect(placesIn(of([star, dot(6, 6, 3)]), grid("#"))).toEqual(["0 0"]);
  });

  it("runs a line inside the group it follows", () => {
    expect(edgeOf(grid("...", ".#.", "..."), 0, 20)).toBe(
      "M120 120 Q120 120 120 120 L180 120 Q180 120 180 120 L180 180 Q180 180 180 180 L120 180 Q120 180 120 180 Z",
    );
  });
});

describe("a pattern in a room", () => {
  const everything: LookPattern = {
    size: 2,
    round: 4,
    from: "foot",
    parts: [
      {
        id: "a",
        name: "Bars",
        every: [
          { shape: "line", color: 1, n: [1.2, 3, 0, 3, 12, 6, 14] },
          { shape: "ring", color: 1, n: [18, 18, 4, 1.5, 180, 360] },
          { ...dot(6, 6, 3, 0, 90), then: { move: [2, 0], color: 2 } },
        ],
        side: [dot(6, 0, 2)],
        corner: [{ shape: "ring", color: 1, n: [3, 3, 3, 1] }],
        edge: [{ color: 1, at: 0.5, width: 1 }],
      },
      {
        id: "b",
        every: [{ shape: "leaf", color: 2, n: [3, 11, 9, 1, 4], later: true }],
      },
    ],
  };

  it("is read whole by whoever plays it, and is within what a room is sent", () => {
    const strip = stripOf(everything, FIFTEEN);
    const sent = JSON.parse(JSON.stringify(strip)) as unknown;
    expect(readStrip(sent)).toEqual(sent);
    expect(overLimits(strip)).toEqual([]);
  });

  it("INV-6: the board people solve says nothing of what comes later", () => {
    const { art, ending } = cutStrip(stripOf(everything, FIFTEEN));
    expect(ending).not.toBeNull();
    const plain = cutStrip(
      stripOf({ ...everything, parts: [everything.parts[0]!] }, FIFTEEN),
    );
    expect(art).toEqual(plain.art);
    expect(JSON.stringify(art)).not.toContain(COLORS[2]);
  });
});
