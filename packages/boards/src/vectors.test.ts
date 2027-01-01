// Every case of vectors/boards (PROTOCOL.md section 12, "A strip of boards").
import type { Drawing, Strip, Way } from "@crossy/protocol/boards";
import { describe, expect, it } from "vitest";
import {
  boardAt,
  cutStrip,
  lengthOf,
  lessMotionAt,
  momentAt,
  overLimits,
  readDrawing,
  readLayers,
  readStrip,
  shapesAt,
  squareAt,
  stepsTo,
} from "./index";
import type { GridSize } from "./index";
import { casesOf, expectLike } from "./vectors.test-util";

describe("vectors/boards/holds.json", () => {
  for (const { name, given, then } of casesOf<
    { strip: Strip },
    { boards: unknown[] }
  >("holds"))
    it(name, () => {
      expect(given.strip.boards).toHaveLength(then.boards.length);
      expectLike(
        given.strip.boards.map((_, k) => boardAt(given.strip, k)),
        then.boards,
      );
    });
});

describe("vectors/boards/squares.json", () => {
  for (const { name, given, then } of casesOf<
    { grid: GridSize; way: Way; p: number },
    [number, number, number][]
  >("squares"))
    it(name, () => {
      for (const [column, row, s] of then)
        expectLike(
          squareAt(given.grid, column, row, given.way, given.p),
          s,
          0.001,
          `column ${column}, row ${row}`,
        );
    });
});

describe("vectors/boards/moments.json", () => {
  for (const { name, given, then } of casesOf<
    { lessMotion?: true; grid: GridSize; strip: Strip },
    { length: number; at: unknown[] }
  >("moments"))
    it(name, () => {
      if (given.lessMotion) {
        for (const [ms, solid] of then.at as [number, number][])
          expectLike(lessMotionAt(ms), solid, 0.001, `${ms} ms`);
        return;
      }
      const strip = readStrip(given.strip)!;
      expect(lengthOf(strip)).toBe(then.length);
      for (const { ms, moment } of then.at as { ms: number; moment: unknown }[])
        expectLike(
          momentAt(strip, given.grid, ms),
          moment,
          0.001,
          `at ${ms} ms`,
        );
    });
});

describe("vectors/boards/drawings.json", () => {
  for (const { name, given, then } of casesOf<
    { drawing: Drawing; state: number; colors: string[] },
    unknown[]
  >("drawings"))
    it(name, () => {
      expectLike(
        shapesAt(readDrawing(given.drawing)!, given.state, given.colors),
        then,
        0.01,
      );
    });
});

describe("vectors/boards/reading.json", () => {
  const read = {
    strip: readStrip,
    drawing: readDrawing,
    layers: readLayers,
  } as const;
  for (const one of casesOf<unknown, unknown>("reading"))
    it(one.name, () => {
      const { as } = one as unknown as { as: keyof typeof read };
      expectLike(read[as](one.given), one.then);
    });
});

describe("vectors/boards/limits.json", () => {
  interface Much {
    readonly boards: number;
    readonly ms: number;
    readonly hold: number;
    readonly things: number;
    readonly shapes: number;
    readonly bytes: number;
  }
  const made = ({ boards, ms, hold, things, shapes, bytes }: Much): Strip => {
    const ids = Array.from({ length: things }, (_, i) => `t${i}`);
    const strip: Strip = {
      things: ids.map((id) => ({
        id,
        drawing: {
          box: [0, 0, 100, 100],
          paths: ["M0 0 L9 9"],
          marks: [
            { path: 0, at: Array.from({ length: shapes }, () => [0, 0]) },
          ],
        },
      })),
      boards: Array.from({ length: boards }, (_, k) =>
        k === 0
          ? {
              things: Object.fromEntries(
                ids.map((id) => [
                  id,
                  { shown: 1, frame: { x: 0, y: 0, w: 1, h: 1 } },
                ]),
              ),
            }
          : { ms, hold },
      ),
    };
    const more = bytes - JSON.stringify(strip).length;
    return more <= 0
      ? strip
      : {
          ...strip,
          things: strip.things.map((thing, i) =>
            i === 0
              ? {
                  id: thing.id,
                  drawing: {
                    ...thing.drawing!,
                    paths: [`M0 0${" L9 9".repeat(Math.round(more / 5))}`],
                  },
                }
              : thing,
          ),
        };
  };
  for (const { name, given, then } of casesOf<Much, string[]>("limits"))
    it(name, () => {
      const strip = made(given);
      expect(overLimits(strip)).toEqual(then);
      expect(readStrip(strip) === null).toBe(then.length > 0);
    });
});

describe("vectors/boards/steps.json", () => {
  for (const { name, given, then } of casesOf<
    { strip: Strip; k: number },
    unknown
  >("steps"))
    // Whole milliseconds are near enough.
    it(name, () => expectLike(stepsTo(given.strip, given.k), then, 0.5));
});

describe("vectors/boards/cut.json", () => {
  for (const { name, given, then } of casesOf<
    { strip: Strip; others: Strip[] },
    { art?: unknown; ending?: unknown }
  >("cut"))
    it(name, () => {
      const { art, ending } = cutStrip(given.strip);
      if ("art" in then) expectLike(art, then.art, 0.01);
      if ("ending" in then) expectLike(ending, then.ending, 0.01);
      for (const other of given.others)
        expect(JSON.stringify(cutStrip(other).art)).toBe(JSON.stringify(art));
    });
});
