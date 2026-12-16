// Where a shown word stands on the party TV, Lifted (brand log 2026-12-15): the word rises out of
// the board in place while the board dims, its squares grown to a size a sofa reads. In TV units
// (tv.css `--u`: 16 px on a 1920 by 1080 screen), measured from the board's top-left corner. A run
// is a word's squares in a line: the first square's top-left corner, the square's side, and across
// or down. Pure.

/** The largest a lifted square grows (6.4 units: about 100 px at 1080p), and its clearance from
 * the board's edge where the word leaves room for one. */
export const LIFT_MAX = 6.4;
const LIFT_MARGIN = 1.2;

export interface Run {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly across: boolean;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/** The board's size in TV units (layout.ts boardBox). */
export interface Box {
  readonly w: number;
  readonly h: number;
}

/** A word on the grid: its first square's column and row, its length and direction. */
export interface Place {
  readonly col: number;
  readonly row: number;
  readonly len: number;
  readonly across: boolean;
}

/** A word's place, from its cells in order. */
export function placeOf(cells: readonly number[], cols: number): Place {
  const first = cells[0] ?? 0;
  const second = cells[1];
  return {
    col: first % cols,
    row: Math.floor(first / cols),
    len: cells.length,
    across: second === undefined || second === first + 1,
  };
}

/** Square `i` of a run. */
export function square(r: Run, i: number): Rect {
  return r.across
    ? { x: r.x + i * r.size, y: r.y, size: r.size }
    : { x: r.x, y: r.y + i * r.size, size: r.size };
}

/** Every square of a run of `n`. */
export function squares(r: Run, n: number): Rect[] {
  return Array.from({ length: n }, (_, i) => square(r, i));
}

/** The word where it sits on the board. */
export function onBoard(w: Place, cols: number, rows: number, box: Box): Run {
  const c = Math.min(box.w / cols, box.h / rows);
  return { x: w.col * c, y: w.row * c, size: c, across: w.across };
}

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Lifted: the word risen in place, as large as a sofa needs and the board allows. It grows about
 * where it sits and keeps clear of the board's edge, but never at the cost of its own squares:
 * the lifted word always covers every square it rose out of, so a word along an edge grows away
 * from the edge rather than sliding off itself.
 */
export function lifted(w: Place, cols: number, rows: number, box: Box): Run {
  const c = Math.min(box.w / cols, box.h / rows);
  const room = (w.across ? box.w : box.h) - 2 * LIFT_MARGIN;
  const size = Math.max(c, Math.min(LIFT_MAX, room / w.len));
  const wide = w.across ? w.len * size : size;
  const tall = w.across ? size : w.len * size;
  const place = (start: number, own: number, grown: number, side: number) =>
    clamp(
      clamp(
        start + own / 2 - grown / 2,
        LIFT_MARGIN,
        side - LIFT_MARGIN - grown,
      ),
      start + own - grown,
      start,
    );
  const x0 = w.col * c;
  const y0 = w.row * c;
  return {
    x: place(x0, w.across ? w.len * c : c, wide, box.w),
    y: place(y0, w.across ? c : w.len * c, tall, box.h),
    size,
    across: w.across,
  };
}

const easeInOut = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/** Square `i` of `n` at `p` of the way from one run to another, eased. With `n` above one the
 * squares leave one after another, the first first. */
export function flight(
  from: Run,
  to: Run,
  i: number,
  n: number,
  p: number,
): Rect {
  const lag = n > 1 ? Math.min(0.08, 0.4 / (n - 1)) : 0;
  const span = 1 - lag * (n - 1);
  const q = easeInOut((p - lag * i) / span);
  const a = square(from, i);
  const b = square(to, i);
  if (q <= 0) return a;
  if (q >= 1) return b;
  return {
    x: a.x + (b.x - a.x) * q,
    y: a.y + (b.y - a.y) * q,
    size: a.size + (b.size - a.size) * q,
  };
}
