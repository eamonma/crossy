// The keystrokes laid out for playback. A position in the log is a count of keystrokes landed,
// fractions included, so position 12.4 is "twelve have landed and the thirteenth is on its way".
// The board, the readout and every pacing function speak in positions; the solve clock (real
// active seconds, what sentences cite) maps to and from them here.
//
// Pure, and it derives nothing the server decides: `correct`, `first` and the word rows arrive
// on the wire (design/post-game/ENDGAME.md section 7.1). This file only indexes them, so a
// scrub in either direction touches the squares that changed and nothing else.
import type { Keystroke, KeystrokesResponse } from "./wire";

export interface PlayLog {
  readonly events: readonly Keystroke[];
  /** How many keystrokes there are: the largest position. */
  readonly count: number;
  /** The solve length, in seconds on the solve clock. */
  readonly durationSeconds: number;
  /** Squares whose standing letter is correct once `index` keystrokes have landed. */
  readonly placed: Uint16Array;
  /** Whole keystrokes landed at position `pos`. */
  indexAt(pos: number): number;
  /** The keystroke standing in `cell` once `index` have landed: its latest, unless that was an
   * erasure. Null for an empty square. */
  standing(cell: number, index: number): Keystroke | null;
  /** Who placed the square: the author of its first correct entry. */
  ownerOf(cell: number): string | null;
  /** The squares touched by keystrokes in [from, to), in either direction. */
  touched(from: number, to: number): Set<number>;
  /** Solve-clock seconds to a position, interpolated between keystrokes. */
  toPosition(seconds: number): number;
  /** A position to solve-clock seconds, interpolated between keystrokes. */
  toSeconds(pos: number): number;
  /** Keystrokes landed by solve-clock second `seconds`. */
  landedBy(seconds: number): number;
  /** Keystrokes that landed strictly before solve-clock second `seconds`. */
  landedBefore(seconds: number): number;
}

/** The board as the last keystroke left it. */
export function lettersLeft(
  events: readonly Keystroke[],
): ReadonlyMap<number, string> {
  const letters = new Map<number, string>();
  for (const { cell, value } of events)
    if (value === null) letters.delete(cell);
    else letters.set(cell, value);
  return letters;
}

/** Piecewise-linear lookup through ascending knots, held at both ends. */
function lerp(xs: readonly number[], ys: readonly number[], x: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  if (x <= (xs[0] as number)) return ys[0] as number;
  if (x >= (xs[hi] as number)) return ys[hi] as number;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((xs[mid] as number) <= x) lo = mid;
    else hi = mid;
  }
  const x0 = xs[lo] as number;
  const x1 = xs[hi] as number;
  const f = x1 > x0 ? (x - x0) / (x1 - x0) : 1;
  return (ys[lo] as number) + ((ys[hi] as number) - (ys[lo] as number)) * f;
}

export function buildPlayLog(response: KeystrokesResponse): PlayLog {
  const events = response.events;
  const n = events.length;
  const durationSeconds = Math.max(
    response.durationSeconds,
    events[n - 1]?.atSeconds ?? 0,
  );

  const byCell = new Map<number, number[]>();
  const owners = new Map<number, string>();
  const placed = new Uint16Array(n + 1);
  {
    const right = new Map<number, boolean>();
    let count = 0;
    events.forEach((e, i) => {
      const list = byCell.get(e.cell);
      if (list) list.push(i);
      else byCell.set(e.cell, [i]);
      if (e.first && !owners.has(e.cell)) owners.set(e.cell, e.userId);
      const was = right.get(e.cell) === true;
      if (was !== e.correct) count += e.correct ? 1 : -1;
      right.set(e.cell, e.correct);
      placed[i + 1] = count;
    });
  }

  // The two clocks meet at the keystrokes: keystroke i lands at position i + 1.
  const times = events.map((e) => e.atSeconds);
  /** How many keystroke times are at most `limit`. */
  const countThrough = (limit: number): number => {
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((times[mid] as number) <= limit) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const knotSeconds = [0, ...times, durationSeconds];
  const knotPosition = [0, ...times.map((_, i) => i + 1), n];

  return {
    events,
    count: n,
    durationSeconds,
    placed,
    indexAt: (pos) => Math.max(0, Math.min(n, Math.floor(pos + 1e-9))),
    standing(cell, index) {
      const list = byCell.get(cell);
      if (!list) return null;
      let lo = 0;
      let hi = list.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if ((list[mid] as number) < index) lo = mid + 1;
        else hi = mid;
      }
      const e = lo > 0 ? (events[list[lo - 1] as number] as Keystroke) : null;
      return e !== null && e.value !== null ? e : null;
    },
    ownerOf: (cell) => owners.get(cell) ?? null,
    touched(from, to) {
      const out = new Set<number>();
      const a = Math.max(0, Math.min(from, to));
      const b = Math.min(n, Math.max(from, to));
      for (let i = a; i < b; i++) out.add((events[i] as Keystroke).cell);
      return out;
    },
    toPosition: (seconds) => lerp(knotSeconds, knotPosition, seconds),
    toSeconds: (pos) => lerp(knotPosition, knotSeconds, pos),
    landedBy: (seconds) => countThrough(seconds + 1e-9),
    landedBefore: (seconds) => countThrough(seconds - 1e-9),
  };
}
