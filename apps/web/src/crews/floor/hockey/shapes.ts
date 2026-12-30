// The shapes of air hockey: a mallet, the brass pin at each side of a goal, and the low wall round a rink of any size.
// The twins of the iPhone's FloorShapes. Pure.
import { THICK } from "../measures";
import { cross, dot, sub } from "../math";
import type { V3 } from "../math";
import { arc, thrown } from "../mesh";
import type { Mesh } from "../mesh";
import { CORNER, GAP, HALF, WALL } from "./geometry";

/** How high a mallet is, in its radii, and the one an animal stands on, which has no knob. */
export const KNOB = 0.74;
export const STAND = 0.31;

/** Its radius one: a low round foot, a band all round the top of that, and a knob. The number is 1 on the band. */
export const malletMesh = (hasKnob: boolean): Mesh =>
  thrown(
    [
      ...([
        [0, 0],
        [0.95, 0],
        [0.95, 0],
        [1, 0.05],
        [1, 0.05],
        [1, 0.24],
      ] as const),
      ...arc(0.93, 0.24, 0.07, 0, Math.PI / 2, 5),
      ...([
        [0.93, 0.31],
        [0.74, 0.31],
        [0.74, 0.31],
      ] as const),
      ...(hasKnob
        ? [
            ...([
              [0.6, 0.25],
              [0.5, 0.25],
              [0.44, 0.3],
              [0.42, KNOB - 0.16],
            ] as const),
            ...arc(0.28, KNOB - 0.14, 0.14, 0.05, Math.PI / 2, 6),
            [0, KNOB] as const,
          ]
        : ([
            [0.7, 0.29],
            [0.62, 0.285],
            [0, 0.285],
          ] as const)),
    ],
    72,
    (z, r) => (z > 0.305 && z < 0.315 && r > 0.7 ? 1 : 0),
  );

const POST = 2.7;
export const postMesh = (): Mesh =>
  thrown(
    [
      [0, 0],
      [1, 0],
      [1, 0],
      [1, POST - 0.7],
      ...arc(0.3, POST - 0.7, 0.7, 0, Math.PI / 2, 8),
      [0, POST],
    ],
    40,
  );

/**
 * A corner of the wall, which may go round a rink of any size (paint.ts): in shares of half its sides less their corners
 * and of half a goal, and the way out from there; how far out and how high it is over that; and the way it faces. So a
 * wall round a wide window becomes the rink's without being made again.
 */
export const WALL_PARTS = [3, 2, 2, 3] as const;
export const WALL_WIDE = 10;
/** How far past its goal's edge the wall ends, behind a post. */
export const PAST_POST = 0.055;

interface On {
  /** Of half its sides less their corners, and of half a goal. */
  readonly of: readonly [x: number, y: number, goal: number];
  readonly way: readonly [number, number];
}
/** The wall, with a gap at each end, or the two pieces that fill those. */
export function wallMesh(gaps: boolean): Mesh {
  const { high, thick } = WALL;
  const low = -THICK - 0.01;
  const roll = thick * 0.42;
  const turns = (n: number): number[] => Array.from({ length: n }, (_, k) => k);
  // Across it, from the ice over the top to the ground outside: how far out, how high, and which way that faces.
  const across: readonly (readonly [number, number, number, number])[] = [
    [0, low, -1, 0],
    [0, high - roll, -1, 0],
    ...turns(6).map((k) => {
      const a = (((k + 1) / 6) * Math.PI) / 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return [roll * (1 - c), high - roll * (1 - s), -c, s] as const;
    }),
    ...turns(7).map((k) => {
      const a = ((k / 6) * Math.PI) / 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return [thick - roll * (1 - s), high - roll * (1 - c), s, c] as const;
    }),
    [thick, low, 1, 0],
  ];
  const straight = (a: On, b: On, n: number): On[] =>
    turns(n + 1).map((k) => {
      const [t, u] = [k / n, 1 - k / n];
      const mid = (i: 0 | 1 | 2): number => a.of[i] * u + b.of[i] * t;
      return { of: [mid(0), mid(1), mid(2)], way: a.way };
    });
  const round = (x: number, y: number, from: number): On[] =>
    turns(21).map((k) => {
      const a = from - ((k / 20) * Math.PI) / 2;
      return { of: [x, y, 0], way: [Math.cos(a), Math.sin(a)] };
    });
  const lines: On[][] = [];
  if (gaps)
    for (const y of [1, -1] as const)
      lines.push(
        straight(
          { of: [0, y, -y], way: [0, y] },
          { of: [0, y, y], way: [0, y] },
          16,
        ),
      );
  else {
    const at = (of: On["of"], way: On["way"]): On => ({ of, way });
    const right = [
      ...straight(at([0, 1, 1], [0, 1]), at([1, 1, 0], [0, 1]), 12),
      ...round(1, 1, Math.PI / 2),
      ...straight(at([1, 1, 0], [1, 0]), at([1, -1, 0], [1, 0]), 40),
      ...round(1, -1, 0),
      ...straight(at([1, -1, 0], [0, -1]), at([0, -1, 1], [0, -1]), 12),
    ];
    lines.push(
      right,
      right.map(({ of: [x, y, g], way: [u, v] }) => ({
        of: [-x, y, -g],
        way: [-u, v],
      })),
    );
  }
  const out: number[] = [];
  interface Point {
    readonly raw: readonly number[];
    readonly at: V3;
    readonly way: V3;
  }
  const point = (
    { of, way }: On,
    [far, up, faces, rises]: (typeof across)[number],
    end = 0,
  ): Point => {
    const n: V3 =
      end === 0 ? [way[0] * faces, way[1] * faces, rises] : [end, 0, 0];
    // Where it is round the rink itself, only to tell which way round its corners go.
    const goal = HALF.x * GAP + PAST_POST;
    return {
      raw: [...of, ...way, far, up, ...n],
      at: [
        of[0] * (HALF.x - CORNER) + of[2] * goal + way[0] * (CORNER + far),
        of[1] * (HALF.y - CORNER) + way[1] * (CORNER + far),
        up,
      ],
      way: n,
    };
  };
  const face = (a: Point, b: Point, c: Point): void => {
    const way = cross(sub(b.at, a.at), sub(c.at, a.at));
    const isTurned = dot(way, a.way) + dot(way, b.way) + dot(way, c.way) < 0;
    for (const one of isTurned ? [a, c, b] : [a, b, c]) out.push(...one.raw);
  };
  for (const line of lines) {
    for (let i = 0; i + 1 < line.length; i += 1)
      for (let j = 0; j + 1 < across.length; j += 1) {
        const [a, b] = [line[i]!, line[i + 1]!];
        const [p, q] = [across[j]!, across[j + 1]!];
        face(point(a, p), point(a, q), point(b, q));
        face(point(a, p), point(b, q), point(b, p));
      }
    if (gaps) continue;
    // Its ends, each beside a post.
    for (const one of [line[0]!, line.at(-1)!]) {
      const end = one.of[2] > 0 ? -1 : 1;
      for (let j = 1; j + 1 < across.length; j += 1)
        face(
          point(one, across[0]!, end),
          point(one, across[j]!, end),
          point(one, across[j + 1]!, end),
        );
    }
  }
  return new Float32Array(out);
}
