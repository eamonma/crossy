// The log goes on past its last row (ENDGAME.md 5.10): under Finished board come
// what everyone was like and the next puzzle, and the three are one page under a finger. The board is
// read off the log's rows (player.ts), and past the last of them it is finished whatever moves. So a
// scroll is two numbers: the row, in the player's own units, and `past`, the pixels beyond the last one.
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

export interface Track {
  /** Each row's middle, from the log's top. */
  readonly centres: readonly number[];
  /** How far the last row rises from the line. */
  readonly rise: number;
}

/** 0 up to the row before the last, 1 on the last. */
export const endness = (rows: number, y: number): number =>
  rows === 0 ? 0 : Math.min(1, Math.max(0, y - (rows - 2)));

/** How many pixels of the log have gone by with row `y` where it is read. */
export function travelOf({ centres, rise }: Track, y: number): number {
  const n = centres.length;
  if (n === 0) return 0;
  const i = Math.min(Math.max(0, n - 2), Math.max(0, Math.floor(y)));
  const a = centres[i]!;
  const b = centres[i + 1] ?? a + 52;
  return a + (b - a) * (y - i) + rise * endness(n, y);
}

/** The row that is there after `travel`. The other way round from `travelOf`. */
export function rowAt(track: Track, travel: number): number {
  const n = track.centres.length;
  if (n === 0) return 0;
  let i = 0;
  while (i < n - 2 && travelOf(track, i + 1) < travel) i++;
  const a = travelOf(track, i);
  const b = travelOf(track, i + 1);
  return b === a ? i : i + (travel - a) / (b - a);
}

/** The most `past` can be: until the foot of what follows stands clear of the bar. `bottom` is how far
 * that is under the middle of Finished board, and `rest` where that stands. */
export const pastOf = (i: {
  readonly height: number;
  readonly foot: number;
  readonly rest: number;
  readonly bottom: number;
}): number => Math.max(0, i.rest + i.bottom - (i.height - i.foot));

/** How slowly a throw runs down, and how fast a pull past the end comes back, in seconds. */
const THROW = 0.325;
const BACK = 0.07;

/** The pixels past the last row, under a finger, a wheel or a throw. */
export class TailScroll {
  past = 0;
  private v = 0;
  private held = false;

  /** Under a finger. Beyond the end it follows less and less. */
  hold(past: number, max: number): void {
    this.held = true;
    this.v = 0;
    this.past = past > max ? max + (past - max) * 0.35 : Math.max(0, past);
  }

  /** The finger is up, moving at `v` pixels a millisecond. */
  let(v: number): void {
    this.held = false;
    this.v = Math.abs(v) < 0.05 ? 0 : v * 1000;
  }

  /** A wheel. What it returns is left for the log, and is never more than nothing. */
  by(dy: number, max: number): number {
    this.v = 0;
    this.held = false;
    const to = this.past + dy;
    this.past = Math.min(max, Math.max(0, to));
    return Math.min(0, to);
  }

  /** One frame on. */
  frame(dt: number, max: number): number {
    if (this.held) return this.past;
    if (this.v !== 0) {
      this.past += this.v * dt;
      this.v *= Math.exp(-dt / THROW);
      if (this.past <= 0 || this.past >= max || Math.abs(this.v) < 8)
        this.v = 0;
      this.past = Math.max(0, this.past);
    }
    if (this.past > max) {
      this.past = max + (this.past - max) * Math.exp(-dt / BACK);
      if (this.past - max < 0.3) this.past = max;
    }
    return this.past;
  }
}
