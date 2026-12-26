// The shapes on the floor: a slab with a rolled edge, things thrown on a wheel (the table, the bell, the
// crystal), and a shell chair. Each corner is its place, the way it faces, and one number more. Pure.
import { CAP, WALL } from "./glass";
import { THICK } from "./measures";
import { TAU, cross, sub, unit } from "./math";
import type { V3 } from "./math";

/** Seven floats a corner: place, normal, and a number the shader reads. */
export type Mesh = Float32Array;

/** One across. The number is 0 on top, 1 on the side and 2 beneath. */
export function slabMesh(): Mesh {
  const [corner, roll, thick] = [0.05, 0.02, THICK];
  const steps = 4;
  type Ring = { p: V3; n: V3 }[];
  const ring = (inset: number, z: number, out: number, up: number): Ring => {
    const list: Ring = [];
    const mid = 0.5 - corner;
    const r = corner - inset;
    (
      [
        [1, 1, 0],
        [-1, 1, 90],
        [-1, -1, 180],
        [1, -1, 270],
      ] as const
    ).forEach(([cx, cy, from]) => {
      for (let k = 0; k <= steps; k += 1) {
        const a = ((from + (k * 90) / steps) * Math.PI) / 180;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        list.push({
          p: [cx * mid + c * r, cy * mid + s * r, z],
          n: unit([c * out, s * out, up]),
        });
      }
    });
    return list;
  };
  const rings: [Ring, number][] = [];
  for (let k = 0; k <= 4; k += 1) {
    const a = (k / 4) * (Math.PI / 2);
    rings.push([
      ring(
        roll * (1 - Math.sin(a)),
        -roll * (1 - Math.cos(a)),
        Math.sin(a),
        Math.cos(a),
      ),
      0,
    ]);
  }
  rings.push([ring(0, -roll * 1.1, 1, 0), 1]);
  rings.push([ring(0, -thick + 0.012, 1, 0), 1]);
  rings.push([ring(0.012, -thick, 0.5, -1), 2]);
  const out: number[] = [];
  const put = ({ p, n }: Ring[number], face: number): void =>
    void out.push(...p, ...n, face);
  const top = rings[0]![0];
  const count = top.length;
  for (let i = 0; i < count; i += 1) {
    const j = (i + 1) % count;
    put({ p: [0, 0, 0], n: [0, 0, 1] }, 0);
    put(top[i]!, 0);
    put(top[j]!, 0);
    for (let r = 0; r + 1 < rings.length; r += 1) {
      const [a, b] = [rings[r]!, rings[r + 1]!];
      const face = b[1];
      put(a[0][i]!, face);
      put(b[0][i]!, face);
      put(b[0][j]!, face);
      put(a[0][i]!, face);
      put(b[0][j]!, face);
      put(a[0][j]!, face);
    }
    const low = rings.at(-1)![0];
    put({ p: [0, 0, -thick], n: [0, 0, -1] }, 2);
    put({ p: low[j]!.p, n: [0, 0, -1] }, 2);
    put({ p: low[i]!.p, n: [0, 0, -1] }, 2);
  }
  return new Float32Array(out);
}

/**
 * Thrown on a wheel: a line from its foot to its top, [far from the middle, high], turned round. A corner
 * given twice is a sharp one. `part` says how much of the turn there is.
 */
export function thrown(
  line: readonly (readonly [number, number])[],
  around: number,
  flag: (z: number, r: number) => number = () => 0,
): Mesh {
  const out: number[] = [];
  const normals = line.map((p, i) => {
    const before = line[i - 1];
    const next = line[i + 1];
    const sharp = (q?: readonly [number, number]): boolean =>
      q !== undefined && Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6;
    const from = before === undefined || sharp(before) ? p : before;
    const to = next === undefined || sharp(next) ? p : next;
    const [dr, dz] = [to[0] - from[0], to[1] - from[1]];
    const n = Math.max(1e-9, Math.hypot(dr, dz));
    return [dz / n, -dr / n] as const;
  });
  for (let i = 0; i + 1 < line.length; i += 1) {
    const [a, b] = [line[i]!, line[i + 1]!];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) continue;
    const [na, nb] = [normals[i]!, normals[i + 1]!];
    for (let k = 0; k < around; k += 1) {
      const [t, u] = [(k / around) * TAU, ((k + 1) / around) * TAU];
      const at = (
        [r, z]: readonly [number, number],
        [nr, nz]: readonly [number, number],
        w: number,
      ): void =>
        void out.push(
          ...[r * Math.cos(w), r * Math.sin(w), z],
          ...[nr * Math.cos(w), nr * Math.sin(w), nz],
          flag((a[1] + b[1]) / 2, (a[0] + b[0]) / 2),
        );
      at(a, na, t);
      at(a, na, u);
      at(b, nb, u);
      at(a, na, t);
      at(b, nb, u);
      at(b, nb, t);
    }
  }
  return new Float32Array(out);
}

const arc = (
  r: number,
  z: number,
  by: number,
  from: number,
  to: number,
  n: number,
): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [r + Math.cos(a) * by, z + Math.sin(a) * by];
  });

/** The crew's table on one foot, a flat top over it. Its radius is one; the number is 1 on the top. */
export const tableMesh = (): Mesh =>
  thrown(
    [
      [0, 0],
      [0.52, 0],
      [0.52, 0],
      [0.53, 0.02],
      [0.4, 0.06],
      [0.2, 0.12],
      [0.12, 0.22],
      [0.11, 0.32],
      [0.17, 0.4],
      [0.36, 0.455],
      [0.8, 0.475],
      [0.95, 0.485],
      ...arc(0.96, 0.525, 0.04, -Math.PI / 2, Math.PI / 2, 6),
      [0.96, 0.565],
      [0, 0.565],
    ],
    72,
    (z, r) => (z > 0.56 && r < 0.96 ? 1 : 0),
  );

/** The bell, one high to its shoulder, its lip at nothing. */
export const bellMesh = (): Mesh =>
  thrown(
    [
      [0, 0.03],
      [0.45, 0.03],
      [0.49, 0],
      ...arc(0.51, 0.015, 0.018, -2.2, 0.6, 5),
      [0.46, 0.1],
      [0.4, 0.24],
      [0.365, 0.42],
      [0.345, 0.6],
      [0.3, 0.76],
      [0.2, 0.89],
      [0.09, 0.945],
      [0.055, 0.98],
      [0.06, 1.01],
      ...arc(0, 1.1, 0.095, -0.9, Math.PI / 2, 8),
    ],
    40,
  );

/** The crystal (glass.ts), its shoulder a little rounded. The number is 1 on its foot. */
export const domeMesh = (): Mesh => {
  const from = Math.asin((WALL - CAP.z) / CAP.r);
  const cap = arc(0, CAP.z, CAP.r, from, Math.PI / 2, 28).map(
    ([a, b]) => [Math.max(0, a), b] as [number, number],
  );
  // From the wall over to the dome, as a hand would have ground it.
  const shoulder = arc(0.955, WALL - 0.035, 0.045, 0, 1.12, 6);
  return thrown(
    [
      [0, 0],
      [0.97, 0],
      [0.97, 0],
      [1, 0.03],
      [1, 0.03],
      [1, WALL - 0.035],
      ...shoulder,
      ...cap.slice(2),
    ],
    112,
    (h, r) => (h <= 0 && r < 0.98 ? 1 : 0),
  );
};

/** A shell chair, its back to -y, about one across. The number is 1 on its seat. */
export function chairMesh(): Mesh {
  const out: number[] = [];
  const tri = (a: V3, b: V3, c: V3, face: number): void => {
    const n = unit(cross(sub(b, a), sub(c, a)));
    for (const p of [a, b, c]) out.push(...p, ...n, face);
  };
  const quad = (a: V3, b: V3, c: V3, d: V3, face: number): void => {
    tri(a, b, c, face);
    tri(a, c, d, face);
  };
  // Round from one arm to the other by the back, which is the highest.
  const n = 40;
  const at = (i: number) => {
    const u = (i / n) * 2 - 1;
    const a = -Math.PI / 2 + u * 2.25;
    const high = 0.34 + 0.42 * Math.cos((u * Math.PI) / 2) ** 0.8;
    return { c: Math.cos(a), s: Math.sin(a), high };
  };
  for (let i = 0; i < n; i += 1) {
    const [p, q] = [at(i), at(i + 1)];
    const line = (o: ReturnType<typeof at>): V3[] =>
      (
        [
          [0.3, 0],
          [0.44, 0.12],
          [0.49, o.high * 0.7],
          [0.5, o.high],
          [0.465, o.high + 0.03],
          [0.43, o.high],
          [0.4, 0.3],
        ] as const
      ).map(([r, z]) => [o.c * r, o.s * r, z]);
    const [a, b] = [line(p), line(q)];
    for (let k = 0; k + 1 < a.length; k += 1)
      quad(a[k]!, b[k]!, b[k + 1]!, a[k + 1]!, 0);
  }
  // The seat.
  const m = 40;
  for (let i = 0; i < m; i += 1) {
    const rim = (k: number, r: number, z: number): V3 => {
      const a = (k / m) * TAU;
      return [Math.cos(a) * r, Math.sin(a) * r, z];
    };
    quad(
      rim(i, 0.3, 0),
      rim(i + 1, 0.3, 0),
      rim(i + 1, 0.44, 0.2),
      rim(i, 0.44, 0.2),
      0,
    );
    quad(
      rim(i, 0.44, 0.2),
      rim(i + 1, 0.44, 0.2),
      rim(i + 1, 0.4, 0.27),
      rim(i, 0.4, 0.27),
      1,
    );
    tri([0, 0, 0.25], rim(i, 0.4, 0.27), rim(i + 1, 0.4, 0.27), 1);
  }
  return new Float32Array(out);
}
