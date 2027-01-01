// A drawing at one point of its way, as if it had never been drawn to move (INV-6). What everybody is sent is made
// here, and a reader of it should learn nothing that is not on the board: not how large a thing will be, nor
// that there is a color, a path or a mark that is not seen yet.
import type {
  Colors,
  Drawing,
  Mark,
  Place,
  StillMark,
} from "@crossy/protocol/boards";
import {
  NOTHING,
  ONE_PLACE,
  WHERE_IT_IS,
  inkAt,
  matrixOf,
  poseAt,
  poseOf,
  times,
  valueAt,
  wentTo,
} from "./drawing";
import type { Matrix, Pose } from "./drawing";
import { clamp, mixed } from "./numbers";
import { pathOf, pointsOf, tenth, wordsOf } from "./paths";
import type { Word } from "./paths";

interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
const overlap = (a: Box, b: Box): Box => ({
  x0: Math.max(a.x0, b.x0),
  y0: Math.max(a.y0, b.y0),
  x1: Math.min(a.x1, b.x1),
  y1: Math.min(a.y1, b.y1),
});
const around = (a: Box, b: Box): Box => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});
/** To whole units, so that a box says no more than what is in it does. */
const outward = ({ x0, y0, x1, y1 }: Box): Box => ({
  x0: Math.floor(x0 + 1e-6),
  y0: Math.floor(y0 + 1e-6),
  x1: Math.ceil(x1 - 1e-6),
  y1: Math.ceil(y1 - 1e-6),
});
/** A filled path with no width is nothing, and a line always has some. */
const isEmpty = ({ x0, y0, x1, y1 }: Box): boolean => x1 <= x0 || y1 <= y0;
/** What these points cover once they are moved, and as far round them as a line is wide. */
function boxOf(
  points: readonly (readonly [number, number])[],
  [a, b, c, d, e, f]: Matrix,
  round = 0,
): Box {
  const by = round * Math.hypot(a, b);
  const xs = points.map(([x, y]) => a * x + c * y + e);
  const ys = points.map(([x, y]) => b * x + d * y + f);
  return {
    x0: xs.reduce((m, v) => Math.min(m, v), Infinity) - by,
    y0: ys.reduce((m, v) => Math.min(m, v), Infinity) - by,
    x1: xs.reduce((m, v) => Math.max(m, v), -Infinity) + by,
    y1: ys.reduce((m, v) => Math.max(m, v), -Infinity) + by,
  };
}

/** One move, turn and size after another, as one. */
function joined(a: Pose, b: Pose): Pose {
  const [, , , , x, y] = times(matrixOf(a), matrixOf(b));
  return { x, y, turn: a.turn + b.turn, size: a.size * b.size };
}
const scaled = (pose: Pose, size: number): Pose => ({
  x: pose.x * size,
  y: pose.y * size,
  turn: pose.turn,
  size: pose.size * size,
});
const PLAIN: Pose = { x: 0, y: 0, turn: 0, size: 1 };
/** One of a mark's places, and how late the turn of what is drawn there comes. */
interface Spot extends Pose {
  readonly late: number;
}
/** A mark with its places beside it, until it is known which marks are one. */
interface Put {
  readonly mark: StillMark;
  readonly at: readonly Place[];
}

/** Whether how far on it is makes any difference to it. */
const isMoving = ({ x, y, turn, size, see, line, color }: Mark): boolean =>
  [x, y, turn, size, see, line, color].some((one) => typeof one === "object");
const MIDDLE = [[0, 0]] as const;

const hundredth = (v: number): number => Math.round(v * 100) / 100 || 0;
const thousandth = (v: number): number => Math.round(v * 1000) / 1000 || 0;
function placeOf({ x, y, turn, size }: Pose): Place {
  const t = hundredth(((turn % 360) + 360) % 360);
  const all = [tenth(x), tenth(y), t, thousandth(size)] as const;
  return all[3] !== 1
    ? all
    : all[2] !== 0
      ? [all[0], all[1], all[2]]
      : [all[0], all[1]];
}
const isPlain = (at: readonly Place[]): boolean =>
  at.length === 1 && at[0]!.length === 2 && at[0]!.every((v) => v === 0);

/** Numbers by what they stand for, in the order they are met. */
class Counted<T> {
  readonly all: T[] = [];
  private readonly known = new Map<string, number>();
  numberOf(one: T): number {
    const key = JSON.stringify(one);
    const found = this.known.get(key);
    if (found !== undefined) return found;
    this.all.push(one);
    this.known.set(key, this.all.length - 1);
    return this.all.length - 1;
  }
}

export interface Still {
  readonly drawing: Drawing<StillMark>;
  readonly colors: Colors;
}
/** Null where nothing of it is seen. */
export function stillAt(
  drawing: Drawing,
  state: number,
  colors: Colors,
): Still | null {
  const paths = new Counted<string>();
  const inks = new Counted<readonly [day: string, night: string]>();
  const words = drawing.paths.map((path) => wordsOf(path) ?? []);
  const grown = (path: number, size: number): readonly Word[] =>
    words[path]!.map(([letter, ...numbers]): Word => [
      letter,
      ...numbers.map((v) => v * size),
    ]);
  const pathAt = (path: number, size: number): number =>
    paths.numberOf(pathOf(grown(path, size)));
  let covered: Box | null = null;

  /** `first` is where the group around these has moved to. They take it over, and the group stands still. */
  function still(
    marks: readonly Mark[],
    first: Pose,
    under: Matrix,
    window: Box,
    before: number,
  ): StillMark[] {
    const put: Put[] = [];
    for (const mark of marks) {
      // Places as far on as each other are done together, and the rest one by one, in the order they are drawn.
      const runs: { readonly u: number; readonly spots: Spot[] }[] = [];
      for (const place of mark.at ?? ONE_PLACE) {
        const late = before + (place[4] ?? 0);
        const u = isMoving(mark) ? wentTo(mark, late, state) : 0;
        const spot = { ...joined(first, poseOf(place)), late };
        if (spot.size <= NOTHING) continue;
        const last = runs.at(-1);
        if (last?.u === u) last.spots.push(spot);
        else runs.push({ u, spots: [spot] });
      }
      for (const { u, spots } of runs)
        put.push(...stillMark(mark, u, spots, under, window));
    }
    // The same mark again is one mark at more places: that two were to part later is nobody's yet.
    return put
      .reduce<Put[]>((all, one) => {
        const last = all.at(-1);
        if (last && JSON.stringify(last.mark) === JSON.stringify(one.mark))
          all[all.length - 1] = { ...last, at: [...last.at, ...one.at] };
        else all.push(one);
        return all;
      }, [])
      .map(({ mark, at }) => (isPlain(at) ? mark : { ...mark, at }));
  }

  function stillMark(
    mark: Mark,
    u: number,
    all: readonly Spot[],
    under: Matrix,
    window: Box,
  ): readonly Put[] {
    const pose = poseAt(mark, u);
    const see = thousandth(clamp(valueAt(mark.see, u, 1)));
    if (see === 0 || pose.size <= NOTHING) return [];
    // The largest place has a size of 1, and its path the size it is seen at: a path that is larger than what
    // is drawn of it says how large that will be.
    const largest = Math.max(...all.map(({ size }) => size));
    const spots = all.map((spot) => ({ ...spot, size: spot.size / largest }));
    const { size, ...move } = scaled(pose, largest);
    const windowAt = (here: Matrix): Box =>
      mark.in === undefined
        ? window
        : overlap(window, boxOf(pointsOf(grown(mark.in, largest)), here));
    /** Asked for only once something is seen, so that nothing else is counted. */
    const rest = (): Pick<StillMark, "in" | "see"> => ({
      ...(mark.in !== undefined && { in: pathAt(mark.in, largest) }),
      ...(see !== 1 && { see }),
    });

    if (mark.marks !== undefined)
      return spots.flatMap((spot): Put[] => {
        const here = times(under, matrixOf(spot));
        const marks = still(
          mark.marks!,
          { ...move, size },
          here,
          windowAt(here),
          spot.late,
        );
        return marks.length === 0
          ? []
          : [{ mark: { marks, ...rest() }, at: [placeOf(spot)] }];
      });

    const [a, b, t] = inkAt(mark.color, u);
    const ink = (["day", "night"] as const).map((light) => {
      const [from, to] = [colors[light][a], colors[light][b]];
      return from && to ? mixed(from, to, t).toLowerCase() : null;
    });
    const line = mark.line === undefined ? null : valueAt(mark.line, u, 0);
    if (ink.includes(null) || (line !== null && line <= NOTHING)) return [];
    const points =
      mark.glow === undefined ? pointsOf(words[mark.path]!) : MIDDLE;
    const round = mark.glow ?? (line ?? 0) / 2;
    const seen = spots.filter((spot) => {
      const here = times(under, matrixOf(spot));
      const box = overlap(
        boxOf(points, times(here, matrixOf({ ...move, size })), round),
        windowAt(here),
      );
      if (isEmpty(box)) return false;
      covered = covered === null ? box : around(covered, box);
      return true;
    });
    if (seen.length === 0) return [];

    const color = inks.numberOf(ink as [string, string]);
    const inked: StillMark = {
      ...(mark.glow === undefined
        ? { path: pathAt(mark.path, size) }
        : { glow: tenth(mark.glow * size) }),
      ...(color !== 0 && { color }),
      ...(line !== null && { line: tenth(line * size) || 0.1 }),
      ...(mark.cut && { cut: true }),
    };
    const moved = { ...move, size: 1 };
    const own = [placeOf(moved)];
    // What it is cut by stays where its place is, so a mark that has moved in it is a mark of its own.
    return mark.in === undefined || isPlain(own)
      ? [
          {
            mark: { ...inked, ...rest() },
            at: seen.map((spot) => placeOf(joined(spot, moved))),
          },
        ]
      : [
          {
            mark: { marks: [{ ...inked, at: own }], ...rest() },
            at: seen.map(placeOf),
          },
        ];
  }

  const [x, y, w, h] = drawing.box;
  const whole: Box = { x0: x, y0: y, x1: x + w, y1: y + h };
  const marks = still(drawing.marks, PLAIN, WHERE_IT_IS, whole, 0);
  if (covered === null) return null;
  const box = overlap(outward(covered), whole);
  return {
    drawing: {
      box: [box.x0, box.y0, tenth(box.x1 - box.x0), tenth(box.y1 - box.y0)],
      paths: paths.all,
      marks,
    },
    colors: {
      day: inks.all.map(([day]) => day),
      night: inks.all.map(([, night]) => night),
    },
  };
}
