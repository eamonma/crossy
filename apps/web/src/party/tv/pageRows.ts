// The TV page's rows of goes scroll by whole rows (WordPage.tsx): a row is in the window or out of
// it, never cut at the window's top or bottom edge. The row on the playhead is kept near `line`
// of the window's height, so the next goes are always in sight. Pure geometry, in the list's own
// pixels.

export interface RowBox {
  /** From the list's top. */
  readonly top: number;
  readonly height: number;
}

export interface RowWindow {
  /** How far the list is moved up: the first row shown stands at the window's top. */
  readonly y: number;
  /** The rows shown, first to last; every other row is hidden. */
  readonly first: number;
  readonly last: number;
}

/** The rows shown in a window `box` tall, keeping row `target` near `line` of it. */
export function rowWindow(
  rows: readonly RowBox[],
  box: number,
  target: number,
  line = 0.4,
): RowWindow {
  const n = rows.length;
  if (n === 0) return { y: 0, first: 0, last: -1 };
  const end = (i: number): number => {
    const r = rows[i] as RowBox;
    return r.top + r.height;
  };
  const t = Math.max(0, Math.min(n - 1, target));
  if (end(n - 1) - (rows[0] as RowBox).top <= box)
    return { y: 0, first: 0, last: n - 1 };

  // The last row that fits below a window starting at row `first`.
  const lastFrom = (first: number): number => {
    const top = (rows[first] as RowBox).top;
    let last = first;
    while (last + 1 < n && end(last + 1) - top <= box) last += 1;
    return last;
  };
  // The first row at or below where the line would put the target's middle; back while the rest
  // of the list still fits, so the end of the list fills the window; on while the target is out.
  const r = rows[t] as RowBox;
  const want = r.top + r.height / 2 - box * line;
  let first = 0;
  while (first < t && (rows[first] as RowBox).top < want) first += 1;
  while (first > 0 && end(n - 1) - (rows[first - 1] as RowBox).top <= box)
    first -= 1;
  while (first < t && lastFrom(first) < t) first += 1;
  return { y: (rows[first] as RowBox).top, first, last: lastFrom(first) };
}
