// What of a pattern is under a point: the part, for a maker who presses the board, and the color, for how a whole
// square looks from far away.
import type { Drawing, LookPattern } from "@crossy/protocol/boards";
import { shapesAt } from "../drawing";
import type { Matrix } from "../drawing";
import { COLORS_MAX } from "../limits";
import { wordsOf } from "../paths";
import { U } from "./geometry";
import type { Grid, Point } from "./geometry";
import { drawPattern } from "./pattern";

/** How many straight pieces a curve is taken for. */
const PIECES = 8;
/** The lines of a path, each from point to point. */
function linesOf(path: string): readonly (readonly Point[])[] {
  const lines: Point[][] = [];
  for (const [letter, ...v] of wordsOf(path) ?? []) {
    const line = lines.at(-1);
    if (letter === "M" || line === undefined) {
      lines.push([[v[0]!, v[1]!]]);
      continue;
    }
    const from = line.at(-1)!;
    if (letter === "Z") line.push(line[0]!);
    else if (letter === "L") line.push([v[0]!, v[1]!]);
    else
      for (let i = 1; i <= PIECES; i += 1) {
        const [t, s] = [i / PIECES, 1 - i / PIECES];
        const at = (k: 0 | 1): number =>
          letter === "Q"
            ? s * s * from[k] + 2 * s * t * v[k]! + t * t * v[2 + k]!
            : s ** 3 * from[k] +
              3 * s * s * t * v[k]! +
              3 * s * t * t * v[2 + k]! +
              t ** 3 * v[4 + k]!;
        line.push([at(0), at(1)]);
      }
  }
  return lines;
}
const sides = (line: readonly Point[]): readonly (readonly [Point, Point])[] =>
  line.slice(1).map((to, i) => [line[i]!, to] as const);
type Lines = readonly (readonly Point[])[];
/** By the nonzero rule, as every player fills. */
function isInside(lines: Lines, [x, y]: Point): boolean {
  let turns = 0;
  for (const line of lines)
    for (const [[x1, y1], [x2, y2]] of sides([...line, line[0]!])) {
      if (y1 <= y === y2 <= y) continue;
      if (x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) > x)
        turns += y2 > y1 ? 1 : -1;
    }
  return turns !== 0;
}
const isNear = (lines: Lines, [x, y]: Point, far: number): boolean =>
  lines.some((line) =>
    sides(line).some(([[x1, y1], [x2, y2]]) => {
      const [dx, dy] = [x2 - x1, y2 - y1];
      const long = dx * dx + dy * dy || 1;
      const t = Math.min(
        1,
        Math.max(0, ((x - x1) * dx + (y - y1) * dy) / long),
      );
      return Math.hypot(x - x1 - t * dx, y - y1 - t * dy) <= far;
    }),
  );
/** The point as it is before the matrix has moved it. */
function before([a, b, c, d, e, f]: Matrix, [x, y]: Point): Point {
  const by = a * d - b * c;
  return [(d * (x - e) - c * (y - f)) / by, (a * (y - f) - b * (x - e)) / by];
}

/** Each color is its own number, so that what is drawn says which one it is. */
const NUMBERED = Array.from(
  { length: COLORS_MAX },
  (_, i) => `#${i.toString(16).padStart(6, "0")}`,
);
/** Says the color of the topmost shape at a point, by number. Null where there is none. */
function inkOf(
  drawing: Drawing,
  state: number,
): (point: Point) => number | null {
  const lines = drawing.paths.map(linesOf);
  const shapes = shapesAt(drawing, state, NUMBERED);
  return (point) => {
    const top = shapes.findLast(({ path, line, m, inside }) => {
      if (path === undefined) return false;
      const at = before(m, point);
      const isInk =
        line === undefined
          ? isInside(lines[path]!, at)
          : isNear(lines[path]!, at, line / 2);
      return (
        isInk &&
        inside.every((cut) => isInside(lines[cut.path]!, before(cut.m, point)))
      );
    });
    return top === undefined ? null : Number.parseInt(top.color.slice(1), 16);
  };
}

/** The topmost part at a point, in squares, `state` of the way through its change. Null for the background. */
export function partAt(
  pattern: LookPattern,
  grid: Grid,
  [x, y]: Point,
  state: number,
): string | null {
  for (const part of [...pattern.parts].reverse()) {
    const { on, drawing } = drawPattern({ ...pattern, parts: [part] }, grid);
    // On the black squares the first mark is the background.
    const marks = on === "black" ? drawing.marks.slice(1) : drawing.marks;
    if (inkOf({ ...drawing, marks }, state)([x * U, y * U]) !== null)
      return part.id;
  }
  return null;
}

/** In the middle of a group, and alone. */
const PLACES: readonly {
  readonly grid: Grid;
  readonly cells: readonly Point[];
}[] = [
  {
    grid: { cols: 2, rows: 2, blocks: new Set([0, 1, 2, 3]) },
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
  },
  { grid: { cols: 3, rows: 3, blocks: new Set([4]) }, cells: [[1, 1]] },
];
/** A patch is a quarter of a square on a side: about what runs together for somebody who holds a small phone. */
const PATCHES = 4;
const POINTS = 3;
/** One patch: how much of it shows each color, by number. */
export type Patch = readonly number[];
/** What a black square shows, patch by patch: in a group and alone, before the change and after. */
export const patchesOf = (
  pattern: LookPattern,
): readonly (readonly Patch[])[] =>
  PLACES.flatMap(({ grid, cells }) => {
    const { drawing } = drawPattern(pattern, grid);
    return [0, 1].map((state) => {
      const inkAt = inkOf(drawing, state);
      const patch = (x: number, y: number): Patch => {
        const shares: number[] = [];
        for (let i = 0; i < POINTS * POINTS; i += 1) {
          const color =
            inkAt([
              (x + ((i % POINTS) + 0.5) / POINTS / PATCHES) * U,
              (y + (Math.floor(i / POINTS) + 0.5) / POINTS / PATCHES) * U,
            ]) ?? 0;
          shares[color] = (shares[color] ?? 0) + 1 / POINTS ** 2;
        }
        return Array.from(shares, (share) => share ?? 0);
      };
      return cells.flatMap(([col, row]) =>
        Array.from({ length: PATCHES * PATCHES }, (_, i) =>
          patch(
            col + (i % PATCHES) / PATCHES,
            row + Math.floor(i / PATCHES) / PATCHES,
          ),
        ),
      );
    });
  });
