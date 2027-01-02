// The finish bloom's arithmetic (BloomBoard.tsx draws it): which square wears whose colour, when each one's turn in
// the sweep comes, and how the full colours melt. Pure. The weights the finished board and the party TV wash a
// square with are here too, so the bloom lets go into the same board.
import type { Owners } from "./owners";

/** One playable square of the bloom. */
export interface BloomCell {
  /** Flat cell index (row-major), the CrosswordGrid convention. */
  readonly index: number;
  readonly col: number;
  readonly row: number;
  /** Its owner's colour, or null where nobody is known to own it, which stays a plain square. */
  readonly color: string | null;
  readonly letter: string | null;
}

/** The squares the bloom paints, in order; a black one is never among them. One whose owner nobody knows has no
 * colour. */
export function bloomCells({
  cols,
  rows,
  blocks,
  letters,
  owners,
  colors,
}: {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
  /** What is on the board (never a solution, INV-6). */
  readonly letters: ReadonlyMap<number, string>;
  readonly owners: Owners;
  /** Each person's colour, by user id. */
  readonly colors: ReadonlyMap<string, string>;
}): BloomCell[] {
  const cells: BloomCell[] = [];
  for (let index = 0; index < cols * rows; index += 1) {
    if (blocks.has(index)) continue;
    const owner = owners.get(index);
    cells.push({
      index,
      col: index % cols,
      row: Math.floor(index / cols),
      color: owner === undefined ? null : (colors.get(owner) ?? null),
      letter: letters.get(index) ?? null,
    });
  }
  return cells;
}

// --- The diagonal sweep --------------------------------------------------------------------
// The bloom sweeps from the top-left corner to the bottom-right along the anti-diagonal, so a
// cell's delay is its (col + row) distance normalized over the board's span. The ratified arc
// (plate-study.html) spreads the bloom across ~1050ms plus a little per-cell jitter so the wall
// of color reads as caught in air, not a mechanical wipe.

/** The bloom's spread, ms: the last corner starts this long after the first (plate-study.html). */
export const BLOOM_SPREAD_MS = 1050;
/** How long the full colours hold before they let go, ms. */
export const PEAK_HOLD_MS = 1050;
/** The per-cell jitter ceiling layered on the diagonal delay, ms. */
export const JITTER_MS = 130;
/** The quieter sweep as they let go, ms. */
export const SETTLE_SPREAD_MS = 260;
/** How strongly the finished board tints a square in its owner's colour (StageBoard.tsx). iOS and Android have the
 * same. */
export const WASH_ALPHA = 0.3;

// --- The melt ------------------------------------------------------------------------------
// The full squares fade out on the settle diagonal while a blurred duplicate of them fades in under the ink
// letters, so the colours let go as territory and not as a checkerboard (wash-blur-study;
// design/post-game/ANALYSIS.md).

/** The blur's stdDeviation as a fraction of the cell module: exactly 20 at the web's 36-unit
 * cell. iOS and Android carry the same cell-relative token, the way WASH_ALPHA is shared. */
export const BLUR_RADIUS_RATIO = 20 / 36;

/** The blurred layer's weight once the colours have let go. iOS and Android have the same. */
export const SETTLED_WASH_ALPHA = 0.5;

/** The melt: how the blurred layer fades in at the settle while the crisp cells let go. */
export const MELT_FADE_MS = 900;
export const MELT_DELAY_MS = 120;
export const MELT_EASE = "cubic-bezier(0.22, 0.61, 0.36, 1)";

/** The blur radius in board units for a given cell module (20 at the 36-unit cell). */
export function blurRadius(cell: number): number {
  return cell * BLUR_RADIUS_RATIO;
}

/** How far a board-edge tint rect extends past the frame before blurring: 1.5x the blur radius,
 * so the clipped blur stays saturated at the frame instead of fading toward the ground. */
export function blurOverscan(cell: number): number {
  return 1.5 * blurRadius(cell);
}

/** An axis-aligned rect in board units. */
export interface TintRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The blurred layer's tint rect for a cell: the plain cell square, except sides on the board edge
 * extend outward by `overscan` (the blur layer is clipped to the board rect, so the overhang only
 * feeds the blur; it never paints outside the frame). Pure: same input, same output.
 */
export function overscanTintRect(
  col: number,
  row: number,
  cols: number,
  rows: number,
  cell: number,
  overscan: number,
): TintRect {
  const x0 = col === 0 ? -overscan : col * cell;
  const y0 = row === 0 ? -overscan : row * cell;
  const x1 = col === cols - 1 ? cols * cell + overscan : (col + 1) * cell;
  const y1 = row === rows - 1 ? rows * cell + overscan : (row + 1) * cell;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * A cell's bloom delay, ms: its anti-diagonal distance over the board's span, scaled to the
 * bloom spread, plus jitter. `jitter01` is a caller-supplied 0..1 (Math.random in the component,
 * a fixed value in a test) so this stays pure and the delay is deterministic under test.
 */
export function bloomDelay(
  col: number,
  row: number,
  cols: number,
  rows: number,
  jitter01: number,
): number {
  const span = cols + rows;
  const along = span === 0 ? 0 : (col + row) / span;
  return along * BLOOM_SPREAD_MS + jitter01 * JITTER_MS;
}

/** A cell's settle delay, ms: the same diagonal ordering as the bloom but a quicker, quieter
 * spread, so the wash washes back in the direction the color bloomed. */
export function settleDelay(
  col: number,
  row: number,
  cols: number,
  rows: number,
): number {
  const span = cols + rows;
  const along = span === 0 ? 0 : (col + row) / span;
  return along * SETTLE_SPREAD_MS;
}
