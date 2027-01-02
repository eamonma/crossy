// Which part of a pattern is under a point, for a maker who presses the board.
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
/** By the nonzero rule, as every player fills. */
function isInside(path: string, [x, y]: Point): boolean {
  let turns = 0;
  for (const line of linesOf(path))
    for (const [[x1, y1], [x2, y2]] of sides([...line, line[0]!])) {
      if (y1 <= y === y2 <= y) continue;
      if (x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) > x)
        turns += y2 > y1 ? 1 : -1;
    }
  return turns !== 0;
}
const isNear = (path: string, [x, y]: Point, far: number): boolean =>
  linesOf(path).some((line) =>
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

const ANY = Array.from({ length: COLORS_MAX }, () => "#000000");
const hasInk = (drawing: Drawing, state: number, point: Point): boolean =>
  shapesAt(drawing, state, ANY).some(({ path, line, m, inside }) => {
    if (path === undefined) return false;
    const d = drawing.paths[path]!;
    const at = before(m, point);
    return (
      inside.every((cut) =>
        isInside(drawing.paths[cut.path]!, before(cut.m, point)),
      ) && (line === undefined ? isInside(d, at) : isNear(d, at, line / 2))
    );
  });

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
    if (hasInk({ ...drawing, marks }, state, [x * U, y * U])) return part.id;
  }
  return null;
}
