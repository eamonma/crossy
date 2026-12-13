// Story, the word view, as data: a TypeScript port of iOS's EndgameWordStory.swift
// (design/post-game/ENDGAME-SURFACE.md section 5). One word's keystrokes cut into goes, the word as
// each go left it, one person's back-to-back goes merged into a row, the Steady replay clock and
// the tape that is that clock's time axis. Pure.
//
// A go is presentation: one person's run of keystrokes in the word, unbroken by anyone else or by
// TAKE_GAP of solve-clock quiet. Story groups what the device holds and changes no pick.
import type { Keystroke } from "./wire";

/** Story's numbers (ENDGAME-SURFACE.md section 7, part "word"). */
export const STORY = {
  goGap: 20,
  wordStep: 0.25,
  goBeat: 0.25,
  wordCap: 12,
  wordFloor: 0.08,
  restInk: 0.2,
  ahead: 0.4,
  tapeAhead: 0.3,
  tick: 24,
  wordSquare: 26,
} as const;

export type Mark =
  | { k: "empty" }
  /** A letter this go did not touch. */
  | { k: "stands"; letter: string; correct: boolean; by: string }
  /** A letter this go left standing. */
  | { k: "typed"; letter: string; correct: boolean }
  /** This go erased the letter and left the square empty. */
  | { k: "erased"; letter: string };

export interface Go {
  id: number;
  userId: string;
  /** Keys [from, to). */
  from: number;
  to: number;
  at: number;
  last: number;
}

interface Band {
  square: number;
  from: number;
  to: number;
  correct: boolean;
}

/** The keystrokes that open a go: the first, and any by another person or after `goGap`. */
export function goStarts(keys: readonly Keystroke[], goGap: number): number[] {
  const out: number[] = [];
  keys.forEach((e, i) => {
    const prev = keys[i - 1];
    if (
      i === 0 ||
      prev === undefined ||
      e.userId !== prev.userId ||
      e.atSeconds - prev.atSeconds >= goGap
    )
      out.push(i);
  });
  return out;
}

export class WordStory {
  readonly goes: Go[];
  readonly after: Mark[][];
  readonly bands: Band[];

  constructor(
    /** The word's keystrokes, in order. */
    readonly keys: readonly Keystroke[],
    readonly cells: readonly number[],
    /** When the log says the word was finished: its word row's time. */
    readonly finishedAt: number | null,
    goGap: number = STORY.goGap,
  ) {
    const place = new Map<number, number>();
    cells.forEach((c, i) => {
      if (!place.has(c)) place.set(c, i);
    });
    const starts = new Set(goStarts(keys, goGap));
    const goes: Go[] = [];
    let start = 0;
    keys.forEach((_, i) => {
      if (i + 1 === keys.length || starts.has(i + 1)) {
        goes.push({
          id: goes.length,
          userId: (keys[start] as Keystroke).userId,
          from: start,
          to: i + 1,
          at: (keys[start] as Keystroke).atSeconds,
          last: (keys[i] as Keystroke).atSeconds,
        });
        start = i + 1;
      }
    });
    this.goes = goes;

    const standing: (Keystroke | null)[] = cells.map(() => null);
    const wroteAt: number[] = cells.map(() => 0);
    const after: Mark[][] = [];
    const bands: Band[] = [];
    for (const go of goes) {
      const touched = new Map<number, Mark>();
      for (let i = go.from; i < go.to; i++) {
        const e = keys[i] as Keystroke;
        const square = place.get(e.cell);
        if (square === undefined) continue;
        const before = standing[square];
        if (before && before.value !== null) {
          bands.push({
            square,
            from: wroteAt[square] as number,
            to: i,
            correct: before.correct,
          });
          if (e.value === null)
            touched.set(square, { k: "erased", letter: before.value });
        }
        if (e.value !== null) {
          standing[square] = e;
          wroteAt[square] = i;
          touched.set(square, {
            k: "typed",
            letter: e.value,
            correct: e.correct,
          });
        } else standing[square] = null;
      }
      after.push(
        standing.map((e, square): Mark => {
          const mark = touched.get(square);
          if (mark) return mark;
          if (!e || e.value === null) return { k: "empty" };
          return {
            k: "stands",
            letter: e.value,
            correct: e.correct,
            by: e.userId,
          };
        }),
      );
    }
    standing.forEach((e, square) => {
      if (e && e.value !== null)
        bands.push({
          square,
          from: wroteAt[square] as number,
          to: keys.length,
          correct: e.correct,
        });
    });
    this.after = after;
    this.bands = bands;
  }

  /** The go a step sits in: the one holding the last keystroke landed. Null before the first. */
  goAtStep(step: number): number | null {
    if (step <= 0 || this.keys.length === 0) return null;
    const i = Math.min(step, this.keys.length) - 1;
    const g = this.goes.findIndex((go) => i >= go.from && i < go.to);
    return g < 0 ? null : g;
  }

  /** A wrong letter appeared in this go, or one was replaced or erased in it. */
  eventful(go: number): boolean {
    const g = this.goes[go] as Go;
    const inside = (i: number) => i >= g.from && i < g.to;
    return this.bands.some(
      (b) => !b.correct && (inside(b.from) || inside(b.to)),
    );
  }

  get firstAt(): number | null {
    return this.keys[0]?.atSeconds ?? null;
  }
  get lastAt(): number | null {
    return this.keys[this.keys.length - 1]?.atSeconds ?? null;
  }
  /** Someone typed in the word after the log has it finished. */
  get changedAfterFinish(): boolean {
    const last = this.lastAt;
    return (
      this.finishedAt !== null && last !== null && last > this.finishedAt + 0.5
    );
  }
  get typed(): number {
    return this.keys.filter((e) => e.value !== null).length;
  }
  get people(): number {
    return new Set(this.keys.map((e) => e.userId)).size;
  }
}

// ---- The rows, back-to-back goes merged -----------------------------------------------------

export interface StoryRow {
  id: number;
  /** Goes [goFrom, goTo). */
  goFrom: number;
  goTo: number;
  userId: string;
  /** Keys [from, to). */
  from: number;
  to: number;
  at: number;
  last: number;
  marks: Mark[];
}

/** Consecutive goes by one person merge into one row when no wrong letter appeared or was fixed
 * in any of them. A row remains where the word changed hands and where a wrong letter appeared or
 * was fixed. */
export function storyRows(story: WordStory): StoryRow[] {
  const groups: [number, number][] = [];
  story.goes.forEach((go, i) => {
    const open = groups[groups.length - 1];
    if (
      open &&
      (story.goes[open[0]] as Go).userId === go.userId &&
      !story.eventful(i) &&
      Array.from({ length: open[1] - open[0] }, (_, j) => open[0] + j).every(
        (g) => !story.eventful(g),
      )
    )
      open[1] = i + 1;
    else groups.push([i, i + 1]);
  });
  return groups.map(([gFrom, gTo], id) => {
    const first = story.goes[gFrom] as Go;
    const last = story.goes[gTo - 1] as Go;
    const marks = [...(story.after[gTo - 1] as Mark[])];
    for (let g = gFrom; g < gTo - 1; g++)
      (story.after[g] as Mark[]).forEach((mark, square) => {
        const now = marks[square] as Mark;
        if (mark.k === "typed" && now.k === "stands")
          marks[square] = {
            k: "typed",
            letter: now.letter,
            correct: now.correct,
          };
        else if (mark.k === "erased" && now.k === "empty")
          marks[square] = { k: "erased", letter: mark.letter };
      });
    return {
      id,
      goFrom: gFrom,
      goTo: gTo,
      userId: first.userId,
      from: first.from,
      to: last.to,
      at: first.at,
      last: last.last,
      marks,
    };
  });
}

/** The row a step sits in. Null before the first keystroke. */
export function rowAtStep(
  rows: readonly StoryRow[],
  story: WordStory,
  step: number,
): number | null {
  const go = story.goAtStep(step);
  if (go === null) return null;
  const r = rows.findIndex((row) => go >= row.goFrom && go < row.goTo);
  return r < 0 ? null : r;
}

// ---- The Steady clock -----------------------------------------------------------------------

/** Story's replay clock: one step a keystroke, one beat a change of go, nothing else pauses. A
 * replay past the cap takes a shorter step for all of it, down to the floor. Play seconds. */
export class SteadyClock {
  readonly step: number;
  readonly beat: number;
  readonly opens: boolean[];

  constructor(
    story: WordStory,
    step: number = STORY.wordStep,
    beat: number = STORY.goBeat,
    cap: number = STORY.wordCap,
  ) {
    const opens = story.keys.map(() => false);
    for (const g of story.goes) opens[g.from] = true;
    this.opens = opens;
    this.beat = beat;
    const n = Math.max(1, story.keys.length);
    const beats = Math.max(0, story.goes.length - 1) * beat;
    const fits = (cap - beats) / n;
    this.step =
      n * step + beats > cap
        ? Math.min(step, Math.max(STORY.wordFloor, fits))
        : step;
  }

  get beatRatio(): number {
    return this.step > 0 ? this.beat / this.step : 0;
  }

  /** Seconds from a run's start to each keystroke from `from` up to `to`. The first lands one
   * step in, and a beat later if it opens a go. `step` and `beat` default to the clock's. */
  lands(
    from: number,
    to: number = this.opens.length,
    step: number = this.step,
    beat: number = this.beat,
  ): number[] {
    const out: number[] = [];
    let t = 0;
    for (let i = Math.max(0, from); i < Math.min(to, this.opens.length); i++) {
      t += step + (this.opens[i] && i > 0 ? beat : 0);
      out.push(t);
    }
    return out;
  }

  /** How long a run from `from` lasts: its last landing and a closing step to see it. */
  duration(from: number): number {
    const l = this.lands(from);
    return (l[l.length - 1] ?? 0) + this.step;
  }

  /** Keystrokes landed `elapsed` seconds into a run from `from`. */
  stepAt(elapsed: number, from: number): number {
    return from + this.lands(from).filter((t) => t <= elapsed + 1e-9).length;
  }

  /** The playhead as a position: whole keystrokes landed and how far the next is on its way. */
  position(elapsed: number, from: number): number {
    const lands = this.lands(from);
    const landed = lands.filter((t) => t <= elapsed + 1e-9).length;
    if (landed >= lands.length) return from + lands.length;
    const before = landed === 0 ? 0 : (lands[landed - 1] as number);
    const next = lands[landed] as number;
    const f = next > before ? (elapsed - before) / (next - before) : 1;
    return from + landed + Math.min(1, Math.max(0, f));
  }

  /** `position`, and past the last landing the closing step carrying the playhead across the
   * last bar: count + 1 when the run is over. */
  head(elapsed: number, from: number): number {
    const lands = this.lands(from);
    const lastLand = lands[lands.length - 1];
    if (lastLand === undefined) return this.opens.length + 1;
    if (elapsed <= lastLand + 1e-12) return this.position(elapsed, from);
    return (
      this.opens.length +
      Math.min(1, (elapsed - lastLand) / Math.max(1e-6, this.step))
    );
  }
}

// ---- The tape -------------------------------------------------------------------------------

export interface Tick {
  x: number;
  width: number;
}

/** Where each keystroke's tick sits on the tape. A tick is played once the playhead reaches its
 * leading edge. Evenly spaced, a change of go a gap as wide as the beat is to the step, so the
 * tape is the Steady clock's time axis. */
export class TapeLayout {
  static readonly lead = 5;
  readonly ticks: Tick[];
  readonly width: number;

  constructor(story: WordStory, fit: number, beatRatio: number) {
    const lead = TapeLayout.lead;
    const n = Math.max(1, story.keys.length);
    const breaks = Math.max(0, story.goes.length - 1);
    const pitch = Math.min(
      22,
      Math.max(0.8, (fit - lead) / (n + breaks * beatRatio)),
    );
    const gap = pitch * beatRatio;
    // A fine tick, never a block: the iOS pitch, with the bar drawn as a hairline of ink at most
    // 3 px wide, so a word with few keystrokes still reads as a ruler of keystrokes.
    const bar = Math.max(0.8, Math.min(3, pitch * 0.42));
    const ticks: Tick[] = [];
    let x = lead;
    for (const go of story.goes) {
      for (let i = go.from; i < go.to; i++) {
        ticks.push({ x, width: bar });
        x += pitch;
      }
      x += gap;
    }
    this.ticks = ticks;
    this.width = Math.max(0, x - gap - (pitch - bar));
  }

  /** The end of a step's last bar: where the playhead parks once that step has played. */
  barEnd(step: number): number {
    if (step <= 0 || this.ticks.length === 0) return 0;
    const t = this.ticks[Math.min(step, this.ticks.length) - 1] as Tick;
    return t.x + t.width;
  }

  /** Where the playhead stands: under a thumb (within the tape); at rest with the word whole, or
   * held at a tapped go's end, on the end of that bar; otherwise at its paced position. */
  head(at: {
    position: number;
    rest: boolean;
    held: boolean;
    thumb?: number | undefined;
  }): number {
    if (at.thumb !== undefined)
      return Math.min(this.width, Math.max(0, at.thumb));
    const n = this.ticks.length;
    if (at.rest && (at.held || at.position >= n))
      return this.barEnd(Math.min(n, Math.round(at.position)));
    return this.x(at.position);
  }

  played(i: number, head: number): boolean {
    return (this.ticks[i] as Tick).x <= head;
  }

  /** Ticks played with the playhead at `x`. */
  stepAt(x: number): number {
    let lo = 0;
    let hi = this.ticks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.played(mid, x)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** The playhead at a paced position: on the leading edge of the last tick landed, travelling
   * to the next one's. Past the count (the closing step) it crosses the last bar, so at the end
   * it stands on the last bar's trailing edge. */
  x(position: number): number {
    const ticks = this.ticks;
    if (ticks.length === 0) return 0;
    const n = ticks.length;
    const last = ticks[n - 1] as Tick;
    if (position >= n) {
      const f = Math.min(1, Math.max(0, position - n));
      return last.x + last.width * f;
    }
    const edge = (step: number) =>
      step > 0 ? (ticks[Math.min(step, n) - 1] as Tick).x : 0;
    const whole = Math.max(0, Math.floor(position));
    const from = edge(whole);
    const to = edge(whole + 1);
    const x = from + (to - from) * Math.min(1, Math.max(0, position - whole));
    return Math.min(x, to - 1e-6);
  }
}

/** Where a word sits in the order the log meets the words, and its neighbours. A ring. */
export function ring<T>(
  order: readonly T[],
  at: number,
): { previous: T; next: T } | null {
  if (at < 0 || order.length === 0) return null;
  return {
    previous: order[(at - 1 + order.length) % order.length] as T,
    next: order[(at + 1) % order.length] as T,
  };
}
