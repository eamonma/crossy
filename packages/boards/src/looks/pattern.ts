// A maker's own pattern on a grid, as a drawing. What it says is one square's (PatternMark, packages/protocol), and
// here it is laid on every square it belongs on, and cut to the shape of the groups. It has no seams because of how it
// is laid: the paper goes on under the whole grid, and the black squares are windows on it.
//
// A drawing has room for so many shapes (../limits.ts), and a shape is counted once for each place. So marks that never
// change and are one color become one shape on each square.
import type {
  Drawing,
  LookPattern,
  Mark,
  PatternMark,
  PatternPart,
  Place,
} from "@crossy/protocol/boards";
import { EACH, lateAt } from "../squares";
import { U, arc, dice, edgeOf, ellipse, path, pathList } from "./geometry";
import type { Grid, Point } from "./geometry";

/** A square is this many on a side for whoever draws on it. */
export const SIDE = 12;
const K = U / SIDE;
/** How many numbers each shape takes. */
const NUMBERS: Readonly<Record<string, (count: number) => boolean>> = {
  dot: (count) => count === 3 || count === 5,
  ring: (count) => count === 4 || count === 6,
  line: (count) => count >= 5 && count <= 17 && count % 2 === 1,
  leaf: (count) => count === 5,
  block: (count) => count >= 6 && count <= 24 && count % 2 === 0,
};
/** Null for a shape that nobody here knows, which is not drawn. */
export const hasItsNumbers = ({ shape, n }: PatternMark): boolean | null =>
  Object.hasOwn(NUMBERS, shape) ? NUMBERS[shape]!(n.length) : null;

/** What of a pattern changes takes this long by itself. */
const MS = 2_000;

// ---- One mark, in the hundredths of a square that a drawing is in, about its own middle

const pairs = (n: readonly number[]): readonly Point[] =>
  Array.from(
    { length: Math.floor(n.length / 2) },
    (_, i) => [n[2 * i]!, n[2 * i + 1]!] as const,
  );
const pointsOf = ({ shape, n }: PatternMark): readonly Point[] =>
  shape === "dot" || shape === "ring"
    ? [[n[0]!, n[1]!]]
    : pairs(
        shape === "line" ? n.slice(1) : shape === "leaf" ? n.slice(0, 4) : n,
      );
function middleOf(mark: PatternMark): Point {
  const points = pointsOf(mark);
  const sum = (at: 0 | 1): number =>
    points.reduce((all, point) => all + point[at], 0) / points.length;
  return [sum(0), sum(1)];
}
/** Clockwise, so that two blocks that lie over each other in one shape never cut a hole in it. */
const clockwise = (points: readonly Point[]): readonly Point[] =>
  points.reduce((sum, [x, y], i) => {
    const [u, v] = points[(i + 1) % points.length]!;
    return sum + x * v - u * y;
  }, 0) < 0
    ? [...points].reverse()
    : points;

/** What it is drawn by, around `about`. A line is drawn along; everything else is filled. */
function outlineOf(mark: PatternMark, about: Point): string {
  const { shape, n } = mark;
  const put = ([x, y]: Point): Point => [
    (x - about[0]) * K,
    (y - about[1]) * K,
  ];
  const points = pointsOf(mark).map(put);
  const through = (all: readonly Point[]): string =>
    all.map((to, i) => (i === 0 ? path.M(to) : path.L(to))).join("");
  if (shape === "line") return through(points);
  if (shape === "block") return through(clockwise(points)) + path.Z;
  if (shape === "leaf") {
    const [[x1, y1], [x2, y2]] = points as [Point, Point];
    const long = Math.hypot(x2 - x1, y2 - y1) || 1;
    // A curve comes half as far from the straight as the point it is pulled to.
    const pull = (n[4]! * K) / long;
    const by = (side: 1 | -1): Point => [
      (x1 + x2) / 2 - side * (y2 - y1) * pull,
      (y1 + y2) / 2 + side * (x2 - x1) * pull,
    ];
    return (
      path.M([x1, y1]) +
      path.Q(by(-1), [x2, y2]) +
      path.Q(by(1), [x1, y1]) +
      path.Z
    );
  }
  const [middle] = points as [Point];
  const wide = shape === "ring" ? n[3]! : 0;
  const [outer, inner] = [n[2]! + wide / 2, Math.max(0, n[2]! - wide / 2)].map(
    (r) => r * K,
  ) as [number, number];
  const [a, b] = n.slice(shape === "ring" ? 4 : 3) as [number?, number?];
  const at = (r: number, deg: number): Point => [
    middle[0] + r * Math.cos((deg * Math.PI) / 180),
    middle[1] + r * Math.sin((deg * Math.PI) / 180),
  ];
  if (a === undefined || b === undefined || Math.abs(b - a) >= 360)
    return (
      ellipse(middle, outer) +
      (shape === "ring" && inner > 0
        ? ` ${path.M(at(inner, 360))}${arc(middle, inner, inner, 360, 0)}${path.Z}`
        : "")
    );
  const [from, to] = a < b ? [a, b] : [b, a];
  return shape === "dot"
    ? path.M(middle) +
        path.L(at(outer, from)) +
        arc(middle, outer, outer, from, to) +
        path.Z
    : path.M(at(outer, from)) +
        arc(middle, outer, outer, from, to) +
        path.L(at(inner, to)) +
        arc(middle, inner, inner, to, from) +
        path.Z;
}

const changes = ({ then, later }: PatternMark): boolean =>
  later === true || (then !== undefined && Object.keys(then).length > 0);
/** Whether anything of it is different once it has changed. */
export const isChanging = ({ parts }: LookPattern): boolean =>
  parts.some(({ every, alone, side, corner }) =>
    [every, alone, side, corner].some((marks) => marks?.some(changes)),
  );
/** All that it ever covers, from its square's corner: west, north, east and south. */
function coverOf(mark: PatternMark): readonly [number, number, number, number] {
  const { shape, n, then = {}, later } = mark;
  const [x, y] = middleOf(mark);
  const points = pointsOf(mark);
  const round =
    shape === "dot"
      ? n[2]!
      : shape === "ring"
        ? n[2]! + n[3]! / 2
        : shape === "line"
          ? n[0]! / 2
          : shape === "leaf"
            ? n[4]! / 2
            : 0;
  const grown = Math.max(later === true ? 0 : 1, then.grow ?? 1);
  // Turning, a corner can come to be on any side.
  const far = (along: (point: Point) => number): number =>
    (Math.max(
      ...points.map((point) =>
        then.turn === undefined
          ? along(point)
          : Math.hypot(point[0] - x, point[1] - y),
      ),
    ) +
      round) *
    grown;
  const [mx, my] = then.move ?? [0, 0];
  return [
    x + Math.min(0, mx) - far(([u]) => x - u),
    y + Math.min(0, my) - far(([, v]) => y - v),
    x + Math.max(0, mx) + far(([u]) => u - x),
    y + Math.max(0, my) + far(([, v]) => v - y),
  ];
}

// ---- On the grid

const SIDES = [
  [0, -1, 0],
  [1, 0, 90],
  [0, 1, 180],
  [-1, 0, 270],
] as const;
/** Where a mark is laid, and which square decides when its turn comes. */
interface Spot {
  readonly at: readonly [x: number, y: number, turn?: number];
  readonly col: number;
  readonly row: number;
}

export interface PatternDrawn {
  readonly on: "black" | "open";
  readonly drawing: Drawing;
  readonly ms: number;
}

export function drawPattern(pattern: LookPattern, grid: Grid): PatternDrawn {
  const { cols, rows, blocks } = grid;
  const on = pattern.over ?? "black";
  const repeat = pattern.size ?? 1;
  const radius = (pattern.round ?? 0) * K;
  const paths = pathList();
  const xy = (cell: number): Point => [cell % cols, Math.floor(cell / cols)];
  const mine = Array.from({ length: cols * rows }, (_, i) => i).filter(
    (i) => blocks.has(i) === (on === "black"),
  );
  /** Past the grid a group goes on, as its edge does. Past a corner there is nothing. */
  const isBlack = (x: number, y: number): boolean => {
    const [u, v] = [
      Math.min(cols - 1, Math.max(0, x)),
      Math.min(rows - 1, Math.max(0, y)),
    ];
    return (u === x || v === y) && blocks.has(v * cols + u);
  };
  const isAlone = (cell: number): boolean => {
    const [x, y] = xy(cell);
    return SIDES.every(
      ([dx, dy]) =>
        x + dx < 0 ||
        y + dy < 0 ||
        x + dx >= cols ||
        y + dy >= rows ||
        !blocks.has((y + dy) * cols + x + dx),
    );
  };
  const lone = on === "black" ? mine.filter(isAlone) : [];
  const joined = mine.filter((cell) => !lone.includes(cell));

  /** The place of every repeat of the paper that this mark can be seen on through one of these squares. */
  const papered = (mark: PatternMark, cells: readonly number[]): Spot[] => {
    const [west, north, east, south] = coverOf(mark).map((v) => v / SIDE) as [
      number,
      number,
      number,
      number,
    ];
    const found = new Map<string, Spot>();
    const NEAR = 1e-6;
    for (const cell of cells) {
      const [col, row] = xy(cell);
      // The repeats whose mark comes over this square: its west side is left of the square's east side, and so on.
      for (
        let v = Math.floor((row - south + NEAR) / repeat) + 1;
        v * repeat + north < row + 1 - NEAR;
        v += 1
      )
        for (
          let u = Math.floor((col - east + NEAR) / repeat) + 1;
          u * repeat + west < col + 1 - NEAR;
          u += 1
        )
          found.set(`${v} ${u}`, {
            at: [u * repeat * U, v * repeat * U],
            col: u * repeat,
            row: v * repeat,
          });
    }
    return [...found.values()].sort(
      (a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0],
    );
  };
  const onSquares = (cells: readonly number[]): Spot[] =>
    cells.map((cell) => {
      const [col, row] = xy(cell);
      return { at: [col * U, row * U], col, row };
    });
  /** At sides or corners, each a turn of the square about its middle. */
  const turned = (has: (x: number, y: number, side: number) => boolean) =>
    mine.flatMap((cell) => {
      const [col, row] = xy(cell);
      return SIDES.flatMap(([, , turn], side): Spot[] =>
        has(col, row, side)
          ? [{ at: [(col + 0.5) * U, (row + 0.5) * U, turn], col, row }]
          : [],
      );
    });
  const isOpenAt = (x: number, y: number, side: number): boolean => {
    const [dx, dy] = SIDES[(side + 4) % 4]!;
    return !isBlack(x + dx, y + dy);
  };
  const sides = turned(isOpenAt);
  const corners = turned(
    (x, y, side) => isOpenAt(x, y, side) && isOpenAt(x, y, side - 1),
  );

  /** One mark at all its places. `about` is the point of its square that a place puts there. */
  const laid = (
    mark: PatternMark,
    all: readonly Spot[],
    about: Point,
  ): Laid | null => {
    const spots = all.filter(
      ({ col, row, at: [, , turn = 0] }) =>
        mark.some === undefined ||
        dice(
          (row + 8) * 4096 +
            (col + 8) * 32 +
            turn / 90 +
            Math.round(mark.some * 1000) * 262_144,
        ) < mark.some,
    );
    if (spots.length === 0) return null;
    const line = mark.shape === "line" && { line: mark.n[0]! * K };
    const ink = { ...(mark.color > 0 && { color: mark.color }), ...line };
    if (!changes(mark))
      return {
        d: outlineOf(mark, about),
        isStill: true,
        how: { ...ink, at: spots.map(({ at }): Place => at) },
      };
    const { then = {}, later } = mark;
    const middle = middleOf(mark);
    const [x, y] = [(middle[0] - about[0]) * K, (middle[1] - about[1]) * K];
    const [mx, my] = then.move ?? [0, 0];
    const way = pattern.from ?? "once";
    const how = {
      ...ink,
      ...(then.color !== undefined && { color: [mark.color, then.color] }),
      x: mx === 0 ? x : [x, x + mx * K],
      y: my === 0 ? y : [y, y + my * K],
      ...(then.turn !== undefined && { turn: [0, then.turn] }),
      ...((later === true || then.grow !== undefined) && {
        size: [later === true ? 0 : 1, then.grow ?? 1],
      }),
      ease: "settle" as const,
      ...(way !== "once" && { when: [0, EACH] as const }),
      at: spots.map(({ at, col, row }): Place =>
        way === "once"
          ? at
          : [
              at[0],
              at[1],
              at[2] ?? 0,
              1,
              hundredth(lateAt(grid, col, row, way) * (1 - EACH)),
            ],
      ),
    } satisfies Laid["how"];
    return { d: outlineOf(mark, middle), isStill: false, how };
  };
  const lay = (
    marks: readonly PatternMark[] | undefined,
    spotsOf: (mark: PatternMark) => readonly Spot[],
    about: Point = [0, 0],
  ): Mark[] =>
    asOne(
      (marks ?? []).flatMap((mark) =>
        hasItsNumbers(mark) === true
          ? (laid(mark, spotsOf(mark), about) ?? [])
          : [],
      ),
    ).map(({ d, how }): Mark => ({ path: paths.of(d), ...how }));

  /** Seen through these squares alone. The open ones are kept to by whoever draws (`on`). */
  const through = (cells: readonly number[], marks: readonly Mark[]): Mark[] =>
    marks.length === 0
      ? []
      : on === "open"
        ? [...marks]
        : [
            {
              in: paths.of(edgeOf({ ...grid, blocks: new Set(cells) }, radius)),
              marks: [...marks],
            },
          ];
  const middle: Point = [SIDE / 2, SIDE / 2];
  const drawn = (part: PatternPart): Mark[] => {
    const whole = part.alone === undefined || lone.length === 0;
    return [
      ...through(
        whole ? mine : joined,
        lay(part.every, (mark) => papered(mark, whole ? mine : joined)),
      ),
      ...(on === "open"
        ? []
        : [
            ...through(
              lone,
              whole ? [] : lay(part.alone, () => onSquares(lone)),
            ),
            ...through(mine, [
              ...(part.edge ?? []).map(({ color, at, width }): Mark => ({
                path: paths.of(
                  edgeOf(grid, radius, Math.min(SIDE / 2, at + width / 2) * K),
                ),
                color,
                line: width * K,
              })),
              ...lay(part.side, () => sides, middle),
              ...lay(part.corner, () => corners, middle),
            ]),
          ]),
    ];
  };
  const ground: Mark[] =
    on === "open" || mine.length === 0
      ? []
      : [{ path: paths.of(edgeOf(grid, radius)) }];
  const marks = [
    ...ground,
    ...(mine.length === 0 ? [] : pattern.parts.flatMap(drawn)),
  ];
  return {
    on,
    drawing: { box: [0, 0, cols * U, rows * U], paths: paths.all, marks },
    ms: isChanging(pattern) ? MS : 0,
  };
}
const hundredth = (v: number): number => Math.round(v * 100) / 100;

/** A mark at all its places, before its outline is one of the drawing's paths. */
interface Laid {
  readonly d: string;
  readonly isStill: boolean;
  readonly how: Omit<Mark, "path" | "glow" | "marks">;
}
/** Marks side by side in the order they are drawn, still and of one color, are one shape at the same places. */
const asOne = (marks: readonly Laid[]): readonly Laid[] =>
  marks.reduce<Laid[]>((all, mark) => {
    const last = all.at(-1);
    if (
      last?.isStill === true &&
      mark.isStill &&
      JSON.stringify(last.how) === JSON.stringify(mark.how)
    )
      all[all.length - 1] = { ...last, d: `${last.d} ${mark.d}` };
    else all.push(mark);
    return all;
  }, []);
