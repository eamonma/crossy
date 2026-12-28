// The log goes on past its last row (ENDGAME.md 5.10): under Finished board come
// what everyone was like and the next puzzle, and the three are one page under a finger. The board is
// read off the log's rows (player.ts), and past the last of them it is finished whatever moves. The browser
// scrolls it (useLogScroll.ts), and what is here says which row a scroll is, where each row wants the page,
// and where a page let go may rest.
//
// During play a row is read on the line, half way down the column. At rest the last row rises from there
// to one row under the top, which leaves the column to what follows and keeps the row before in sight.
// Pure: sizes and pixels in, pixels out.

export interface RestInputs {
  /** The column's height, its foot's, and the titles' row at a phone column's top, or 0. */
  readonly height: number;
  readonly foot: number;
  readonly head: number;
  readonly pitch: number;
  readonly line: number;
  /** The height of the row before Finished board. */
  readonly before: number;
}

/** How much of the column the row before may have, when it is taller than one line. */
const BEFORE_SHARE = 0.2;

/** The y of Finished board's middle at rest. */
export function restLine(i: RestInputs): number {
  const most = Math.max(
    i.pitch,
    Math.round((i.height - i.foot - i.head) * BEFORE_SHARE),
  );
  const above = Math.min(most, Math.max(i.pitch, i.before));
  return Math.min(i.line, i.head + above + i.pitch / 2);
}

/** The air kept between the end of the page and the bar. */
export const AIR = 10;

/** The page as the browser scrolls it: one length, in pixels of scroll. */
export interface LogPage {
  /** The room over the first row, so that it stands on the line with nothing scrolled. */
  readonly pad: number;
  /** The scroll that brings each row to the line. */
  readonly stops: readonly number[];
  /** Finished board on the line. */
  readonly last: number;
  /** Finished board where it stands at rest. With nothing after it, on the line. */
  readonly home: number;
  /** The end of the page. */
  readonly end: number;
}

export function logPage(i: {
  readonly height: number;
  readonly foot: number;
  readonly line: number;
  /** Each row's middle, from the log's top. */
  readonly centres: readonly number[];
  /** The y Finished board has at rest, or null with nothing after it. */
  readonly rest: number | null;
  /** How far what follows reaches under the middle of Finished board. */
  readonly bottom: number;
}): LogPage {
  const first = i.centres[0] ?? 0;
  // Whole pixels: a browser that scrolls by no less comes to rest exactly on a row.
  const stops = i.centres.map((c) => Math.round(c - first));
  const last = stops[stops.length - 1] ?? 0;
  const home = last + (i.rest === null ? 0 : Math.round(i.line - i.rest));
  const end =
    i.rest === null
      ? home
      : Math.max(
          home,
          Math.ceil(last + i.line + i.bottom - (i.height - i.foot - AIR)),
        );
  return { pad: i.line - first, stops, last, home, end };
}

/** 0 up to the row before the last, 1 on the last. */
export const endness = (rows: number, y: number): number =>
  rows === 0 ? 0 : Math.min(1, Math.max(0, y - (rows - 2)));

/** The scroll with row `y` where it is read. `risen` is how far the last row has gone from the line to
 * where it rests, 0 to 1, when the player and not a hand moves the page. */
export function scrollOf(page: LogPage, y: number, risen = 0): number {
  const { stops, last, home } = page;
  const n = stops.length;
  if (n === 0) return 0;
  const at = Math.min(n - 1, Math.max(0, y));
  const i = Math.min(Math.max(0, n - 2), Math.floor(at));
  const a = stops[i]!;
  const b = stops[i + 1] ?? a;
  return a + (b - a) * (at - i) + (home - last) * risen * endness(n, at);
}

/** The row on the line at a scroll; the last one from there to the end of the page. */
export function rowAt({ stops, last }: LogPage, scroll: number): number {
  const n = stops.length;
  if (n === 0 || scroll <= 0) return 0;
  if (scroll >= last) return n - 1;
  let i = 0;
  while (stops[i + 1]! <= scroll) i++;
  return i + (scroll - stops[i]!) / (stops[i + 1]! - stops[i]!);
}

/** Where a page at `scroll` may rest: on a row in the log, on Finished board where that stands at rest, and
 * after it anywhere. */
export function restOf(page: LogPage, scroll: number): number {
  const { stops, last, home, end } = page;
  if (scroll >= last) return Math.min(end, Math.max(home, scroll));
  const row = Math.round(rowAt(page, scroll));
  return row === stops.length - 1 ? home : stops[row]!;
}

/** How far the page goes for a row that was pressed at `was` and now stands from `head` to `foot`, its
 * line opened or somebody else's closed over it: with the row, so it stays where it was pressed, and then
 * up by what is under `floor`, but never past `clear`. */
export function heldBy(i: {
  readonly was: number;
  readonly head: number;
  readonly foot: number;
  readonly clear: number;
  readonly floor: number;
}): number {
  const held = i.head - i.was;
  const under = i.foot - held - i.floor;
  return held + Math.max(0, Math.min(under, i.was - i.clear));
}
