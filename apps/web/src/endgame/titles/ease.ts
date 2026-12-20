// The reveal's curves and sweeps. Pure.

/** 0 to 1 eased: slow out, slow in. */
export const easeInOut = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
};

/** 0 to 1 eased out: quick to arrive, settling. */
export const easeOut = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return 1 - (1 - c) ** 3;
};

/** 0 to 1 eased in: slow to leave, quick to land. */
export const easeIn = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * c;
};

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** A fade from `at` over `over` seconds, 0 to 1. Under Reduce Motion it is a crossfade too, a
 * shorter one: nothing moves, but nothing cuts. */
export const fade = (
  since: number,
  at: number,
  over: number,
  reduced: boolean,
): number =>
  reduced
    ? clamp01((since - at) / Math.min(over, 0.3))
    : easeOut((since - at) / over);

export interface Pace {
  /** Seconds between one square and the next. */
  readonly step: number;
  /** The most the whole run may take, between its first and last square's start. */
  readonly most: number;
  /** How long each square takes to come up. */
  readonly rise: number;
}

/** When each square starts in a run over `cells` in order, seconds in. */
export function startsOf(
  cells: readonly number[],
  { step, most }: Pace,
): Map<number, number> {
  const gap = cells.length <= 1 ? 0 : Math.min(step, most / (cells.length - 1));
  return new Map(cells.map((c, i) => [c, i * gap]));
}

/** Each square's progress, 0 to 1, `since` seconds into a run over `cells` in order. */
export function sweep(
  cells: readonly number[],
  since: number,
  pace: Pace,
): Map<number, number> {
  const starts = startsOf(cells, pace);
  const out = new Map<number, number>();
  for (const cell of cells)
    out.set(cell, easeOut((since - (starts.get(cell) ?? 0)) / pace.rise));
  return out;
}

/** Where a deed's names land on the board: across at its centre, on the row line above its squares,
 * or under them when they start near the top edge. Null when they start near the top and reach the
 * bottom row: the board has no room left, and the names go in the band. */
export function nameTagAt(
  cells: readonly number[],
  cols: number,
  rows: number,
): { x: number; row: number; below: boolean } | null {
  if (cells.length === 0) return null;
  let top = Infinity;
  let bottom = 0;
  for (const s of cells) {
    top = Math.min(top, Math.floor(s / cols));
    bottom = Math.max(bottom, Math.floor(s / cols));
  }
  const below = top < 2.5;
  if (below && bottom + 1 >= rows) return null;
  return { x: centreOf(cells, cols).x, row: below ? bottom + 1 : top, below };
}

/** The centre of a set of squares, in squares from the board's top left. */
export function centreOf(
  cells: readonly number[],
  cols: number,
): { x: number; y: number } {
  if (cells.length === 0) return { x: cols / 2, y: cols / 2 };
  let x = 0;
  let y = 0;
  for (const c of cells) {
    x += (c % cols) + 0.5;
    y += Math.floor(c / cols) + 0.5;
  }
  return { x: x / cells.length, y: y / cells.length };
}
