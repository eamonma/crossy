// Shapes made from a grid: where the edge of its black squares runs, and which of them hang from which. A square
// is 100 units on a side.
import type { Colors, Place } from "@crossy/protocol/boards";

export const U = 100;
export interface Grid {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
}
export type Point = readonly [x: number, y: number];

export const tenth = (v: number): number => Math.round(v * 10) / 10 || 0;
export const clamp = (v: number, low = 0, high = 1): number =>
  Math.min(high, Math.max(low, v));
const say = (...points: readonly Point[]): string =>
  points.map(([x, y]) => `${tenth(x)} ${tenth(y)}`).join(" ");

/** A path, a word at a time. */
export const path = {
  M: (to: Point): string => `M${say(to)}`,
  L: (to: Point): string => ` L${say(to)}`,
  Q: (by: Point, to: Point): string => ` Q${say(by, to)}`,
  C: (by: Point, and: Point, to: Point): string => ` C${say(by, and, to)}`,
  Z: " Z",
};

const on = ([x, y]: Point, rx: number, ry: number, deg: number): Point => [
  x + rx * Math.cos((deg * Math.PI) / 180),
  y + ry * Math.sin((deg * Math.PI) / 180),
];
/** Part of an ellipse as curves, in degrees from the right and clockwise, going on from where the path is. */
export function arc(
  middle: Point,
  rx: number,
  ry: number,
  from: number,
  to: number,
): string {
  const parts = Math.max(1, Math.ceil(Math.abs(to - from) / 90));
  const step = (to - from) / parts;
  const pull = (4 / 3) * Math.tan((step * Math.PI) / 720);
  return Array.from({ length: parts }, (_, i) => {
    const [a, b] = [from + i * step, from + (i + 1) * step];
    const [p, q] = [on(middle, rx, ry, a), on(middle, rx, ry, b)];
    const [u, v] = [on([0, 0], rx, ry, a + 90), on([0, 0], rx, ry, b + 90)];
    return path.C(
      [p[0] + pull * u[0], p[1] + pull * u[1]],
      [q[0] - pull * v[0], q[1] - pull * v[1]],
      q,
    );
  }).join("");
}
export const ellipse = (middle: Point, rx: number, ry = rx): string =>
  path.M(on(middle, rx, ry, 0)) + arc(middle, rx, ry, 0, 360) + path.Z;

/** The paths of a drawing, each once, and the number each goes by. */
export function pathList(): {
  readonly all: string[];
  readonly of: (d: string) => number;
} {
  const all: string[] = [];
  return {
    all,
    of: (d) => {
      const at = all.indexOf(d);
      return at >= 0 ? at : all.push(d) - 1;
    },
  };
}
/** Colors by name, for whoever draws, and as the two lists that are sent. */
export function colorList<Name extends string>(
  all: Readonly<Record<Name, readonly [day: string, night: string]>>,
): { readonly colors: Colors; readonly c: Readonly<Record<Name, number>> } {
  const names = Object.keys(all) as Name[];
  return {
    colors: {
      day: names.map((name) => all[name][0]),
      night: names.map((name) => all[name][1]),
    },
    c: Object.fromEntries(names.map((name, i) => [name, i])) as Record<
      Name,
      number
    >,
  };
}

/** The same number for the same place, 0 to 1, so that a look is the same each time it is drawn. */
export function dice(seed: number): number {
  let n = (Math.round(seed) + 1) >>> 0;
  for (let i = 0; i < 2; i += 1) n = Math.imul(n ^ (n >>> 16), 73244475) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

export const middleOf = ({ cols }: Grid, cell: number): Point => [
  ((cell % cols) + 0.5) * U,
  (Math.floor(cell / cols) + 0.5) * U,
];
export const squares = (grid: Grid, cells: Iterable<number>): Place[] =>
  [...cells].map((cell) => [
    (cell % grid.cols) * U,
    Math.floor(cell / grid.cols) * U,
  ]);
export const SQUARE = "M0 0 L100 0 L100 100 L0 100 Z";

/** The edge of the black squares as one line round each group, its corners rounded. A square at the grid's edge
 * goes on past it, so that a river runs off the grid and does not end there. `inset` is how far inside the group the
 * line runs. */
export function edgeOf(
  { cols, rows, blocks }: Grid,
  radius: number,
  inset = 0,
): string {
  const PAST = 2;
  const inside = (r: number, c: number): boolean =>
    r >= -PAST &&
    c >= -PAST &&
    r < rows + PAST &&
    c < cols + PAST &&
    // Past a corner of the grid there is nothing.
    !((r < 0 || r >= rows) && (c < 0 || c >= cols)) &&
    blocks.has(clamp(r, 0, rows - 1) * cols + clamp(c, 0, cols - 1));
  /** From each corner, where the edge goes, with the black squares on its right. */
  const from = new Map<string, Point[]>();
  const edge = (a: Point, b: Point): void => {
    from.set(a.join(), [...(from.get(a.join()) ?? []), b]);
  };
  for (let r = -PAST; r < rows + PAST; r += 1)
    for (let c = -PAST; c < cols + PAST; c += 1) {
      if (!inside(r, c)) continue;
      if (!inside(r - 1, c)) edge([c, r], [c + 1, r]);
      if (!inside(r, c + 1)) edge([c + 1, r], [c + 1, r + 1]);
      if (!inside(r + 1, c)) edge([c + 1, r + 1], [c, r + 1]);
      if (!inside(r, c - 1)) edge([c, r + 1], [c, r]);
    }
  let d = "";
  for (const key of from.keys())
    while (from.get(key)!.length > 0) {
      const first = key.split(",").map(Number) as unknown as Point;
      const loop: Point[] = [];
      let [at, way]: [Point, Point] = [first, [0, 0]];
      do {
        loop.push(at);
        const next = from.get(at.join())!;
        // Where two squares touch by a corner alone, the edge stays with its own square.
        const right = next.findIndex(
          ([x, y]) => x - at[0] === -way[1] && y - at[1] === way[0],
        );
        const [to] = next.splice(Math.max(0, right), 1) as [Point];
        way = [to[0] - at[0], to[1] - at[1]];
        at = to;
      } while (at[0] !== first[0] || at[1] !== first[1]);
      d += (d && " ") + rounded(loop, radius, inset / U);
    }
  return d;
}
function rounded(
  loop: readonly Point[],
  radius: number,
  inset: number,
): string {
  const beside = <T>(list: readonly T[], i: number): readonly [T, T] => [
    list[(i + list.length - 1) % list.length]!,
    list[(i + 1) % list.length]!,
  ];
  const turns = loop.filter(([x, y], i) => {
    const [a, b] = beside(loop, i);
    return a[0] + b[0] !== 2 * x || a[1] + b[1] !== 2 * y;
  });
  /** The inside is on the right of the way the edge goes, so a corner moves in from both of its sides. */
  const corners = turns.map(([x, y], i): Point => {
    const [a, b] = beside(turns, i);
    const [inX, inY] = [Math.sign(x - a[0]), Math.sign(y - a[1])];
    const [outX, outY] = [Math.sign(b[0] - x), Math.sign(b[1] - y)];
    return [x - inset * (inY + outY), y + inset * (inX + outX)];
  });
  return (
    corners
      .map(([x, y], i) => {
        const [a, b] = beside(corners, i);
        const toward = ([u, v]: Point): Point => {
          const far = Math.hypot(u - x, v - y);
          const share = Math.min(radius / U, far / 2) / far;
          return [(x + (u - x) * share) * U, (y + (v - y) * share) * U];
        };
        const start = toward(a);
        return (
          (i === 0 ? path.M(start) : path.L(start)) +
          path.Q([x * U, y * U], toward(b))
        );
      })
      .join("") + path.Z
  );
}

/** The columns whose top square is black. */
export const hangs = ({ cols, blocks }: Grid): readonly number[] =>
  Array.from({ length: cols }, (_, col) => col).filter((col) =>
    blocks.has(col),
  );

/** The farthest any square's corner is from a black square. */
export function farthest({ cols, rows, blocks }: Grid): number {
  const black = [...blocks].map(
    (i) => [i % cols, Math.floor(i / cols)] as const,
  );
  if (black.length === 0) return 0;
  const gap = (at: number, from: number): number =>
    Math.max(0, from - at, at - from - 1);
  let most = 0;
  for (let r = 0; r <= rows; r += 1)
    for (let c = 0; c <= cols; c += 1)
      most = Math.max(
        most,
        Math.min(...black.map(([x, y]) => Math.hypot(gap(c, x), gap(r, y)))),
      );
  return most * U;
}
