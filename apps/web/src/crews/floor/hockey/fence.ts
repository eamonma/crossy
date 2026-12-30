// The rink's wall as it shows itself: wherever a flicked glass meets the edge of the screen a piece of it is up, and
// longer each time, until it is whole. The twin of the iPhone's HockeyFence. Pure.
import { NUMBERS } from "@crossy/air-hockey";
import type { XY } from "@crossy/air-hockey";
import { clamp } from "../math";
import { ease } from "../motion";

const { pieces: PIECES, stands: STANDS } = NUMBERS.door;

/** Cells round it, each with a height of its own. */
export const CELLS = 160;

/**
 * How far round a wall of these half sides a point of it is, 0 to 1, from the near end's left corner. The shader has
 * the same (paint.ts).
 */
export function around(p: XY, half: XY): number {
  const [x, y] = [p.x / half.x, p.y / half.y];
  const most = Math.max(Math.abs(x), Math.abs(y), 1e-5);
  const [u, v] = [x / most, y / most];
  const all = 4 * (half.x + half.y);
  if (v >= 1 - 1e-5) return ((u + 1) * half.x) / all;
  if (u >= 1 - 1e-5) return (2 * half.x + (1 - v) * half.y) / all;
  if (v <= -1 + 1e-5) return (2 * half.x + 2 * half.y + (1 - u) * half.x) / all;
  return Math.min(1 - 1e-6, (4 * half.x + 2 * half.y + (v + 1) * half.y) / all);
}
/** From one part of the way round to another, the shorter way. */
const apart = (a: number, b: number): number =>
  Math.abs(a - b - Math.round(a - b));

export class Fence {
  /** How high each cell is, 0 to 1. */
  readonly heights = new Float32Array(CELLS);
  /** Seconds since the glass came to rest with it standing, by whoever keeps the time. */
  restsSince: number | null = null;
  /** It is whole, and the glass and the mallets have been sent to their places. */
  isAnswered = false;
  isSinking = false;
  private readonly to = new Float32Array(CELLS);
  private readonly after = new Float32Array(CELLS);
  private count = 0;
  private last = 0;
  /** A piece is up already for a glass on its way. */
  private isExpecting = false;

  constructor(
    readonly middle: XY,
    /** Half its sides inside, in places. */
    readonly half: XY,
  ) {}

  get isWhole(): boolean {
    return !this.isSinking && this.to.every((v) => v > 0);
  }
  /** How much of the way round is up, or on its way there. */
  get share(): number {
    return this.to.reduce((a, b) => a + b, 0) / CELLS;
  }
  /** Seconds it stands once the glass is still: longer the more there is of it. */
  get holds(): number {
    return this.isWhole ? STANDS : Math.min(3.5, 1 + 0.4 * this.count);
  }
  get isDown(): boolean {
    return this.isSinking && this.heights.every((v) => v <= 0.004);
  }

  private lift(piece: number, p: XY): void {
    const { middle, half } = this;
    const at = around({ x: p.x - middle.x, y: p.y - middle.y }, half);
    for (let i = 0; i < CELLS; i += 1) {
      const far = apart(i / CELLS, at);
      if ((far > piece / 2 + 1e-4 && piece < 1) || this.to[i] !== 0) continue;
      // It comes up from where the glass is, outward.
      this.to[i] = 1;
      this.after[i] = far * 1.1;
    }
    this.last = at;
    this.isSinking = false;
  }
  /** The glass is about to meet the edge here. */
  expect(p: XY): void {
    if (this.isExpecting) return;
    this.isExpecting = true;
    this.lift(PIECES[0]!, p);
  }
  /** It has met it. */
  raise(p: XY): void {
    this.lift(PIECES[Math.min(this.count, PIECES.length - 1)]!, p);
    this.count += 1;
    this.isExpecting = false;
    this.restsSince = null;
  }
  sink(): void {
    this.isSinking = true;
    for (let i = 0; i < CELLS; i += 1) {
      this.to[i] = 0;
      this.after[i] = (0.5 - apart(i / CELLS, this.last)) * 0.5;
    }
  }

  /** Whether any of it still moves. */
  step(dt: number): boolean {
    const { heights, to, after } = this;
    let busy = false;
    for (let i = 0; i < CELLS; i += 1) {
      const h = heights[i]!;
      if (h === to[i]) continue;
      busy = true;
      after[i]! -= dt;
      if (after[i]! > 0) continue;
      if (to[i]! > 0) heights[i] = h > 0.995 ? 1 : ease(h, 1, 24, dt);
      else heights[i] = Math.max(0, h - dt / 0.5);
    }
    return busy;
  }

  /** The same with its ends let down to the ground, as it is drawn. */
  get profile(): Float32Array {
    return Float32Array.from(this.heights, (_, i) => {
      let sum = 0;
      for (let k = -3; k <= 3; k += 1)
        sum += this.heights[(i + k + CELLS) % CELLS]!;
      const k = clamp(sum / 7, 0, 1);
      return k * k * (3 - 2 * k);
    });
  }
}

/** The edge as a flicked glass finds it: a rounded box. */
export interface Edge {
  readonly middle: XY;
  readonly half: XY;
  readonly corner: number;
}
/** How far outside it something so large is, less than nothing inside, and the way out. */
export function outside(
  { middle, half, corner }: Edge,
  p: XY,
  radius: number,
): { readonly far: number; readonly way: XY } {
  const h = {
    x: Math.max(0.05, half.x - radius),
    y: Math.max(0.05, half.y - radius),
  };
  const r = Math.min(Math.max(corner - radius, 0.02), h.x, h.y);
  const [dx, dy] = [p.x - middle.x, p.y - middle.y];
  const [sx, sy] = [dx < 0 ? -1 : 1, dy < 0 ? -1 : 1];
  const [qx, qy] = [Math.abs(dx) - (h.x - r), Math.abs(dy) - (h.y - r)];
  if (qx > 0 && qy > 0) {
    const far = Math.max(1e-6, Math.hypot(qx, qy));
    return { far: far - r, way: { x: (sx * qx) / far, y: (sy * qy) / far } };
  }
  return qx > qy
    ? { far: qx - r, way: { x: sx, y: 0 } }
    : { far: qy - r, way: { x: 0, y: sy } };
}
