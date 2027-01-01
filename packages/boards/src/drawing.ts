// What a drawing paints at any point of its way: a flat list, in order, that a canvas fills and strokes.
import type { Drawing, Mark, Place, Track } from "@crossy/protocol/boards";
import { EASE, along, clamp, lerp, mixed } from "./numbers";

/** As SVG's `matrix`. Every one is a move, a turn and a size, so a circle stays round and a line even. */
export type Matrix = readonly [
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number,
];
export interface Shape {
  /** One of the drawing's paths, by number, or how far a glow goes. */
  readonly path?: number;
  readonly glow?: number;
  readonly m: Matrix;
  readonly color: string;
  readonly see: number;
  /** How wide a line along the path is, before `m`. Filled where there is none. */
  readonly line?: number;
  readonly cut?: true;
  /** What it is seen through, the outermost first. */
  readonly inside: readonly { readonly path: number; readonly m: Matrix }[];
}

/** A move, a turn in degrees and a size. */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  readonly size: number;
}
export const matrixOf = ({ x, y, turn, size }: Pose): Matrix => {
  const angle = (turn * Math.PI) / 180;
  const [c, s] = [Math.cos(angle) * size, Math.sin(angle) * size];
  return [c, s, -s, c, x, y];
};
export const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
export const WHERE_IT_IS: Matrix = [1, 0, 0, 1, 0, 0];
export const poseOf = ([x, y, turn = 0, size = 1]: Place): Pose => ({
  x,
  y,
  turn,
  size,
});

/** The two values a track is between, and how far. */
function between(track: Track, u: number): readonly [number, number, number] {
  if (typeof track === "number") return [track, track, 0];
  const last = track.length - 1;
  if (last === 0) return [track[0]!, track[0]!, 0];
  const i = clamp(Math.floor(u * last), 0, last - 1);
  return [track[i]!, track[i + 1]!, u * last - i];
}
export const valueAt = (track: Track | undefined, u: number, plain: number) =>
  track === undefined ? plain : lerp(...between(track, u));
/** Which colors a mark is between. It stops at the last. */
export function inkAt(
  track: Track | undefined,
  u: number,
): readonly [number, number, number] {
  const [a, b, t] = between(track ?? 0, u);
  return [a, b, clamp(t)];
}

/** How far a mark is on its own way, where its turn comes this `late`. */
export const wentTo = (
  { when = [0, 1], ease = "even" }: Mark,
  late: number,
  state: number,
): number => EASE[ease](along(state, [when[0] + late, when[1] + late]));
export const poseAt = ({ x, y, turn, size }: Mark, u: number): Pose => ({
  x: valueAt(x, u, 0),
  y: valueAt(y, u, 0),
  turn: valueAt(turn, u, 0),
  size: valueAt(size, u, 1),
});

export const ONE_PLACE: readonly Place[] = [[0, 0]];
/** Less than this nobody sees. */
export const NOTHING = 0.0005;

export function shapesAt(
  drawing: Drawing,
  state: number,
  colors: readonly string[],
): readonly Shape[] {
  const found: Shape[] = [];
  const paint = (
    marks: readonly Mark[],
    under: Matrix,
    seen: number,
    inside: Shape["inside"],
    before: number,
  ): void => {
    for (const mark of marks)
      for (const place of mark.at ?? ONE_PLACE) {
        const late = before + (place[4] ?? 0);
        const u = wentTo(mark, late, state);
        const pose = poseAt(mark, u);
        const spot = poseOf(place);
        const see = seen * clamp(valueAt(mark.see, u, 1));
        if (see <= NOTHING || pose.size <= NOTHING || spot.size <= NOTHING)
          continue;
        const here = times(under, matrixOf(spot));
        const m = times(here, matrixOf(pose));
        const cuts =
          mark.in === undefined
            ? inside
            : [...inside, { path: mark.in, m: here }];
        if (mark.marks !== undefined) {
          paint(mark.marks, m, see, cuts, late);
          continue;
        }
        const [a, b, t] = inkAt(mark.color, u);
        const [from, to] = [colors[a], colors[b]];
        if (from === undefined || to === undefined) continue;
        const ink = { m, color: mixed(from, to, t), see, inside: cuts };
        if (mark.glow !== undefined) {
          if (mark.glow > 0) found.push({ glow: mark.glow, ...ink });
          continue;
        }
        const line =
          mark.line === undefined ? undefined : valueAt(mark.line, u, 0);
        if (line !== undefined && line <= NOTHING) continue;
        found.push({
          path: mark.path,
          ...ink,
          ...(line !== undefined && { line }),
          ...(mark.cut && { cut: true }),
        });
      }
  };
  paint(drawing.marks, WHERE_IT_IS, 1, [], 0);
  return found;
}

/** How many shapes there are at most: each mark that is no group, once for each place it is drawn at. */
export const countOf = (marks: readonly Mark[]): number =>
  marks.reduce(
    (sum, mark) =>
      sum +
      (mark.at?.length ?? 1) *
        (mark.marks === undefined ? 1 : countOf(mark.marks)),
    0,
  );
