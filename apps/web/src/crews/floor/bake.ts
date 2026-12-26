// A puzzle as the numbers the shader reads (shaders.ts): its squares one by one, its colours run together
// as on the settled board, and its black squares for when a square is smaller than a pixel. Pure.
import type { CrewTile } from "@crossy/protocol";

/** Red, green and blue, 0 to 1. */
export type Rgb = readonly [number, number, number];

/** The slot of somebody whose colour nobody remembers: the one after the roster's. */
export const NO_SLOT = 12;
/** In a square's first byte: a black square, and one nobody is known to have placed. */
const BLACK = 255;
const NOBODY = 254;
/** Pixels a side of the run-together colours, and of the black squares. */
export const FIELD = 48;
export const BLOCKS = 64;
/** How far a colour runs, in squares. */
const RUNS = 0.62;

/** Four bytes a square, row by row: whose colour, who, and when it was placed, high byte first. */
export function squaresOf({
  people,
  squares,
  order,
  mask,
}: CrewTile): Uint8Array {
  const out = new Uint8Array(squares.length * 4);
  const black = mask.join("");
  for (const [cell, who] of squares.entries()) {
    out[cell * 4] =
      black[cell] === "#"
        ? BLACK
        : who === null
          ? NOBODY
          : (people[who]!.slot ?? NO_SLOT);
    out[cell * 4 + 1] = who ?? 0;
  }
  for (const [when, cell] of order.entries()) {
    out[cell * 4 + 2] = when >> 8;
    out[cell * 4 + 3] = when & 255;
  }
  return out;
}

/**
 * The colours run together, premultiplied: how much colour there is over the white squares, and which. The
 * black squares lend none, so a colour does not go grey beside them.
 */
export function fieldOf(
  { rows, cols, squares, people, mask }: CrewTile,
  colours: readonly Rgb[],
): Uint8Array {
  const black = mask.join("");
  // Red, green, blue, coloured, white.
  const from = new Float32Array(FIELD * FIELD * 5);
  for (let y = 0; y < FIELD; y += 1)
    for (let x = 0; x < FIELD; x += 1) {
      const cell =
        Math.floor((y * rows) / FIELD) * cols + Math.floor((x * cols) / FIELD);
      if (black[cell] === "#") continue;
      const i = (y * FIELD + x) * 5;
      from[i + 4] = 1;
      const who = squares[cell];
      if (who === null || who === undefined) continue;
      from.set(colours[people[who]!.slot ?? NO_SLOT]!, i);
      from[i + 3] = 1;
    }
  const across = run(from, (RUNS * FIELD) / cols, 5, FIELD * 5);
  const all = run(across, (RUNS * FIELD) / rows, FIELD * 5, 5);
  const out = new Uint8Array(FIELD * FIELD * 4);
  for (let i = 0; i < FIELD * FIELD; i += 1) {
    const over = 255 / Math.max(0.35, all[i * 5 + 4]!);
    for (let c = 0; c < 4; c += 1)
      out[i * 4 + c] = Math.min(255, Math.round(all[i * 5 + c]! * over));
  }
  return out;
}

/** One pass of a gaussian, `step` apart along each line and `line` from one line to the next. */
function run(
  from: Float32Array,
  sigma: number,
  step: number,
  line: number,
): Float32Array {
  const to = new Float32Array(from.length);
  const reach = Math.ceil(sigma * 2.4);
  const weights: number[] = [];
  for (let k = -reach; k <= reach; k += 1)
    weights.push(Math.exp((-k * k) / (2 * sigma * sigma)));
  const sum = weights.reduce((a, b) => a + b, 0);
  for (let l = 0; l < FIELD; l += 1)
    for (let p = 0; p < FIELD; p += 1)
      for (let k = -reach; k <= reach; k += 1) {
        const q = Math.min(FIELD - 1, Math.max(0, p + k));
        const w = weights[k + reach]! / sum;
        const [a, b] = [l * line + p * step, l * line + q * step];
        for (let c = 0; c < 5; c += 1) to[a + c]! += from[b + c]! * w;
      }
  return to;
}

/** How much of each pixel is black squares, exactly, so a small puzzle's pattern does not crawl. */
export function blocksOf({ rows, cols, mask }: CrewTile): Uint8Array {
  const out = new Float32Array(BLOCKS * BLOCKS);
  const [w, h] = [BLOCKS / cols, BLOCKS / rows];
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      if (mask[r]![c] !== "#") continue;
      for (const [y, dy] of covered(r * h, (r + 1) * h))
        for (const [x, dx] of covered(c * w, (c + 1) * w))
          out[y * BLOCKS + x]! += dx * dy;
    }
  return Uint8Array.from(out, (v) => Math.round(Math.min(1, v) * 255));
}

/** Each pixel from `a` to `b`, and how much of it lies between them. */
function covered(a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = Math.floor(a); i < b - 1e-6 && i < BLOCKS; i += 1)
    out.push([i, Math.min(b, i + 1) - Math.max(a, i)]);
  return out;
}

/** How much of its slab a puzzle fills: a daily all of it, a mini an inlay set into white glaze. */
export const fillOf = (side: number): number =>
  side >= 13 ? 1 : side <= 5 ? 0.46 : side <= 9 ? 0.62 : 0.76;
