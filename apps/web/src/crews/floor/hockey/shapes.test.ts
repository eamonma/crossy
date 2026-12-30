// The wall is made once and goes round any rink: each corner of it is told in shares of that (shaders.ts, WALL_VS).
import { describe, expect, it } from "vitest";
import { CORNER, GAP, HALF, WALL } from "./geometry";
import { PAST_POST, WALL_WIDE, malletMesh, wallMesh } from "./shapes";

/** Where each corner is round a rink of these half sides, as the shader has it. */
function corners(mesh: Float32Array, half: { x: number; y: number }) {
  const out = [];
  const goal = half.x * GAP + PAST_POST;
  for (let i = 0; i < mesh.length; i += WALL_WIDE) {
    const [ax, ay, g, wx, wy, far, up] = mesh.subarray(i, i + 7);
    out.push({
      x: ax! * (half.x - CORNER) + g! * goal + wx! * (CORNER + far!),
      y: ay! * (half.y - CORNER) + wy! * (CORNER + far!),
      z: up!,
    });
  }
  return out;
}

describe("the wall", () => {
  it("goes round a rink and round a wide window alike, with a gap at each end", () => {
    const mesh = wallMesh(false);
    for (const half of [HALF, { x: 6, y: 3.2 }]) {
      const all = corners(mesh, half);
      expect(Math.max(...all.map((p) => p.x))).toBeCloseTo(
        half.x + WALL.thick,
        5,
      );
      expect(Math.max(...all.map((p) => p.y))).toBeCloseTo(
        half.y + WALL.thick,
        5,
      );
      expect(Math.max(...all.map((p) => p.z))).toBeCloseTo(WALL.high, 5);
      const ends = all.filter((p) => Math.abs(p.y) > half.y - 0.01);
      expect(Math.min(...ends.map((p) => Math.abs(p.x)))).toBeCloseTo(
        half.x * GAP + PAST_POST,
        5,
      );
    }
  });

  it("has two pieces that fill the gaps and nothing more", () => {
    const all = corners(wallMesh(true), HALF);
    const goal = HALF.x * GAP + PAST_POST;
    expect(Math.max(...all.map((p) => Math.abs(p.x)))).toBeCloseTo(goal, 5);
    expect(Math.min(...all.map((p) => Math.abs(p.y)))).toBeCloseTo(HALF.y, 5);
  });

  it("is seen from outside: every face goes round the way it faces", () => {
    const mesh = wallMesh(false);
    const all = corners(mesh, HALF);
    for (let i = 0; i < all.length; i += 3) {
      const [a, b, c] = [all[i]!, all[i + 1]!, all[i + 2]!];
      const [u, v] = [
        [b.x - a.x, b.y - a.y, b.z - a.z],
        [c.x - a.x, c.y - a.y, c.z - a.z],
      ] as const;
      const cross = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
      const n = mesh.subarray(i * WALL_WIDE + 7, i * WALL_WIDE + 10);
      const on = cross[0]! * n[0]! + cross[1]! * n[1]! + cross[2]! * n[2]!;
      expect(on).toBeGreaterThan(-1e-6);
    }
  });
});

it("a mallet with an animal on it is lower than one with a knob", () => {
  const high = (mesh: Float32Array): number =>
    Math.max(...mesh.filter((_, i) => i % 7 === 2));
  expect(high(malletMesh(true))).toBeCloseTo(0.74, 5);
  expect(high(malletMesh(false))).toBeCloseTo(0.31, 5);
});
