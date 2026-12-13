// The play's clock: Metronome, a TypeScript port of iOS's EndgameClock.swift
// (design/post-game/ENDGAME-SURFACE.md sections 2.3, 2.5 and 2.6; numbers in section 7). Pure: rows,
// a play log, numbers and a speed in; a timeline out. No wall clock.
//
//   one unit      the board advances one keystroke at a time, at one STEP for the whole play: the
//                 count over KEY_RATE, held between PLAY_FLOOR and PLAY_CEIL, over the count.
//   a beat        a keystroke GAP or more solve seconds after the one before takes the longer of
//                 STEP and BEAT and wears a "+M:SS" stamp; all beats keep to BEAT_SHARE.
//   a caption     appears on the first play second the board reaches its row's position; its
//                 squares stay lit for its read time (wall seconds), then it fades over FADE.
//                 The last caption never fades.
//   a collision   a caption due before the last has been read: the collision rule decides
//                 (seams.ts). Today it holds the board on the keystroke before its own for the
//                 rest of that read, the only automatic stop.
//
// Two clocks: play seconds move the board and scale with speed; reading is in wall seconds.
import { Copy } from "@crossy/copy/web";
import type { Knots } from "./collision";
import { spanDigits } from "./sentences";
import type { LogRow } from "./logRows";
import type { PlayLog } from "./playLog";
import { COLLISION } from "./seams";

export interface ClockNumbers {
  keyRate: number;
  floor: number;
  ceil: number;
  start: number;
  gap: number;
  beat: number;
  beatShare: number;
  rowGlide: number;
  readRate: number;
  lightMin: number;
  arrive: number;
  fade: number;
  stamp: number;
  press: number;
}

/** iOS's approved defaults (ENDGAME-SURFACE.md section 7). */
export const NUMBERS: ClockNumbers = {
  keyRate: 8,
  floor: 12,
  ceil: 75,
  start: 0.3,
  gap: 45,
  beat: 0.4,
  beatShare: 0.1,
  rowGlide: 0.18,
  readRate: 2.8,
  lightMin: 2,
  arrive: 0.22,
  fade: 0.3,
  stamp: 1.2,
  press: 0.12,
};

export const wordsIn = (text: string): number =>
  text.split(/\s+/).filter((w) => w !== "").length;

/** A caption's read time in wall seconds: the longer of LIGHT_MIN and its words over READ_RATE. */
export const readTime = (text: string, n: ClockNumbers = NUMBERS): number =>
  Math.max(n.lightMin, wordsIn(text) / n.readRate);

/** "+2:40", floored, never under a second. */
export const stampText = (seconds: number): string =>
  Copy.endgame.play.stamp({ time: spanDigits(seconds) });

/** What a screen reader says for the stamp. */
export function stampSpoken(seconds: number): string {
  const total = Math.max(1, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  const span =
    minutes === 0
      ? Copy.endgame.play.cutSeconds({ count: rest })
      : rest === 0
        ? Copy.endgame.play.cutMinutes({ count: minutes })
        : Copy.endgame.play.cutSpan({
            minutes: Copy.endgame.play.cutMinutes({ count: minutes }),
            seconds: Copy.endgame.play.cutSeconds({ count: rest }),
          });
  return Copy.endgame.play.cut({ span });
}

export const easeOut = (x: number): number => {
  const inv = 1 - Math.min(1, Math.max(0, x));
  return 1 - inv * inv * inv;
};

const textOf = (row: LogRow | undefined): string | null =>
  row?.kind === "pick" ? row.pick.text : null;

/** Each row's position: the keystrokes landed once its moment has passed. A pick's moment is its
 * own `atSeconds`. Never behind the row before. */
export function positions(rows: readonly LogRow[], log: PlayLog): number[] {
  const out: number[] = [];
  let reached = 0;
  let pos = 0;
  for (const row of rows) {
    const own =
      row.kind === "pick" ? Math.max(row.t, row.pick.pick.atSeconds) : row.t;
    reached = Math.max(reached, own);
    pos = Math.max(pos, log.toPosition(reached), log.landedBy(reached));
    out.push(pos);
  }
  return out;
}

export interface Caption {
  row: number;
  pos: number;
  at: number;
  read: number;
  light: number;
}
export interface Beat {
  u0: number;
  u1: number;
  seconds: number;
  pos: number;
  shownAt: number;
}
export interface Hold {
  u0: number;
  u1: number;
  row: number;
}
export interface CaptionUp {
  row: number;
  index: number;
  age: number;
  opacity: number;
  reading: boolean;
}
export interface StampUp {
  index: number;
  seconds: number;
  age: number;
}
export interface Mark {
  index: number;
  age: number;
  gone?: boolean;
}
export interface Resume {
  pos: number;
  caption: Mark | null;
  stamp: Mark | null;
}

// ---- Knots ----------------------------------------------------------------------------------

function uFirstOf(us: number[], ps: number[], p: number): number {
  let lo = 0;
  let hi = ps.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((ps[mid] as number) >= p - 1e-9) hi = mid;
    else lo = mid + 1;
  }
  if (lo >= ps.length) return us[us.length - 1] ?? 0;
  if (lo === 0) return us[0] as number;
  const dp = (ps[lo] as number) - (ps[lo - 1] as number);
  return dp > 0
    ? (us[lo - 1] as number) +
        (((us[lo] as number) - (us[lo - 1] as number)) *
          (p - (ps[lo - 1] as number))) /
          dp
    : (us[lo] as number);
}

function uLastOf(us: number[], ps: number[], p: number): number {
  let lo = 0;
  let hi = ps.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((ps[mid] as number) <= p + 1e-9) lo = mid + 1;
    else hi = mid;
  }
  const j = lo - 1;
  if (j < 0) return us[0] ?? 0;
  if (Math.abs((ps[j] as number) - p) <= 1e-9 || j === ps.length - 1)
    return us[j] as number;
  const dp = (ps[j + 1] as number) - (ps[j] as number);
  return (
    (us[j] as number) +
    (((us[j + 1] as number) - (us[j] as number)) * (p - (ps[j] as number))) / dp
  );
}

/** Hold the knots still at position `p` for `d` seconds; everything after moves later. Returns
 * where the hold starts. */
function insertFlat(us: number[], ps: number[], p: number, d: number): number {
  const from = uLastOf(us, ps, p);
  let lo = 0;
  let hi = ps.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((ps[mid] as number) <= p + 1e-9) lo = mid + 1;
    else hi = mid;
  }
  const j = lo - 1;
  if (j < 0) return from;
  for (let k = j + 1; k < us.length; k++) us[k] = (us[k] as number) + d;
  if (Math.abs((ps[j] as number) - p) <= 1e-9) {
    us.splice(j + 1, 0, from + d);
    ps.splice(j + 1, 0, p);
  } else {
    us.splice(j + 1, 0, from, from + d);
    ps.splice(j + 1, 0, p, p);
  }
  return from;
}

// ---- The timeline ---------------------------------------------------------------------------

/** One play's time at one speed: knots of (play second, position), every caption, beat and hold,
 * and each row's arrival. Built whole from the top, or from a `Resume`. */
export class Timeline {
  readonly positions: number[];
  readonly arrivals: number[];
  readonly captions: Caption[];
  readonly beats: Beat[];
  readonly holds: Hold[];
  readonly keyPlay: number;
  readonly step: number;
  readonly total: number;
  readonly resumedAt: number;
  private readonly us: number[];
  private readonly ps: number[];

  constructor(
    readonly rows: readonly LogRow[],
    log: PlayLog,
    readonly numbers: ClockNumbers = NUMBERS,
    speed = 1,
    resume: Resume | null = null,
  ) {
    const n = numbers;
    const s = Math.max(1e-6, speed);
    this.speed = s;
    const at = positions(rows, log);
    this.positions = at;
    const count = log.count;
    const ts = log.events.map((e) => e.atSeconds);
    const keyPlay =
      count === 0 ? 0 : Math.min(Math.max(count / n.keyRate, n.floor), n.ceil);
    const step = count === 0 ? 0 : keyPlay / count;
    this.keyPlay = keyPlay;
    this.step = step;

    const gaps: number[] = [];
    for (let p = 2; p <= count; p++)
      if ((ts[p - 1] as number) - (ts[p - 2] as number) >= n.gap) gaps.push(p);
    const asked = gaps.length * n.beat;
    const allowed = n.beatShare * keyPlay;
    const beat =
      asked > allowed && gaps.length > 0 ? allowed / gaps.length : n.beat;
    const isGap = new Set(gaps);

    const us = [0];
    const ps = [0];
    let u = 0;
    for (let p = 1; p <= count; p++) {
      const rise =
        p === 1 ? n.start : isGap.has(p) ? Math.max(step, beat) : step;
      u += Math.max(rise, 1e-6);
      us.push(u);
      ps.push(p);
    }

    const knots: Knots = {
      uFirst: (p) => uFirstOf(us, ps, p),
      uLast: (p) => uLastOf(us, ps, p),
      hold: (p, d) => insertFlat(us, ps, p, d),
    };
    const captions: Caption[] = [];
    const holds: Hold[] = [];
    let lastEnd = -Infinity;
    let lastPos = -Infinity;
    let resumedAt = 0;
    if (resume !== null && resume.caption === null) {
      resumedAt = uFirstOf(us, ps, resume.pos);
      lastPos = resume.pos;
    }
    let index = 0;
    rows.forEach((row, i) => {
      const text = textOf(row);
      if (text === null) return;
      const p = Math.min(at[i] as number, count);
      const read = readTime(text, n);
      const light = read * s;
      const mark = resume?.caption;
      if (resume && mark && mark.index === index) {
        resumedAt = uLastOf(us, ps, resume.pos);
        const age = mark.gone
          ? Math.max(mark.age, read + n.fade + 1e-6)
          : mark.age;
        const shown = resumedAt - age * s;
        captions.push({ row: i, pos: p, at: shown, read, light });
        lastEnd = shown + light;
        lastPos = Math.max(p, resume.pos);
        index += 1;
        return;
      }
      // A caption due while the last is read: the collision rule decides (seams.ts).
      const { arrive, hold } = COLLISION(
        {
          pos: p,
          arrive: uFirstOf(us, ps, p),
          readEnd: lastEnd,
          reached: lastPos,
        },
        knots,
      );
      if (hold !== null) holds.push({ ...hold, row: i });
      captions.push({ row: i, pos: p, at: arrive, read, light });
      lastEnd = arrive + light;
      lastPos = Math.max(lastPos, p);
      index += 1;
    });

    const beats: Beat[] = gaps.map((p) => {
      const u0 = uLastOf(us, ps, p - 1);
      return {
        u0,
        u1: uFirstOf(us, ps, p),
        seconds: (ts[p - 1] as number) - (ts[p - 2] as number),
        pos: p,
        shownAt: u0,
      };
    });
    const sm = resume?.stamp;
    if (sm && beats[sm.index]) {
      const b = beats[sm.index] as Beat;
      beats[sm.index] = { ...b, shownAt: resumedAt - sm.age * s };
    }

    const arrivals: number[] = [];
    let c = 0;
    rows.forEach((row, i) => {
      let a = uFirstOf(us, ps, Math.min(at[i] as number, count));
      if (
        row.kind === "pick" &&
        c < captions.length &&
        captions[c]!.row === i
      ) {
        a = captions[c]!.at;
        c += 1;
      }
      arrivals.push(Math.max(a, arrivals[arrivals.length - 1] ?? 0));
    });

    this.us = us;
    this.ps = ps;
    this.captions = captions;
    this.holds = holds;
    this.beats = beats;
    this.arrivals = arrivals;
    this.resumedAt = resumedAt;
    this.total = Math.max(
      us[us.length - 1] ?? 0,
      arrivals[arrivals.length - 1] ?? 0,
    );
  }

  readonly speed: number;

  /** Wall seconds for a span of play seconds. */
  wall(du: number): number {
    return du / this.speed;
  }

  /** The board's position at play second `u`. */
  pos(u: number): number {
    const { us, ps } = this;
    if (!(u > (us[0] ?? 0))) return ps[0] ?? 0;
    if (u >= (us[us.length - 1] as number)) return ps[ps.length - 1] as number;
    let lo = 0;
    let hi = us.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((us[mid] as number) <= u) lo = mid;
      else hi = mid - 1;
    }
    const span = (us[lo + 1] as number) - (us[lo] as number);
    return span > 0
      ? (ps[lo] as number) +
          (((ps[lo + 1] as number) - (ps[lo] as number)) *
            (u - (us[lo] as number))) /
            span
      : (ps[lo + 1] as number);
  }

  uFirst(p: number): number {
    return uFirstOf(this.us, this.ps, p);
  }
  uLast(p: number): number {
    return uLastOf(this.us, this.ps, p);
  }

  /** The caption up at `u`: whole for its read time, then fading, then gone. The last stays. */
  caption(u: number): CaptionUp | null {
    let i = -1;
    for (let k = this.captions.length - 1; k >= 0; k--)
      if ((this.captions[k] as Caption).at <= u + 1e-9) {
        i = k;
        break;
      }
    if (i < 0) return null;
    const c = this.captions[i] as Caption;
    const age = Math.max(0, u - c.at) / this.speed;
    const reading = age < c.read - 1e-12;
    if (reading || i === this.captions.length - 1)
      return { row: c.row, index: i, age, opacity: 1, reading };
    const out = 1 - (age - c.read) / Math.max(1e-6, this.numbers.fade);
    return out > 0
      ? { row: c.row, index: i, age, opacity: out, reading: false }
      : null;
  }

  /** The row whose squares are lit at `u`: a caption's, for its read time. Else -1. */
  lit(u: number): number {
    const c = this.caption(u);
    return c !== null && c.reading ? c.row : -1;
  }

  stamp(u: number): StampUp | null {
    let i = -1;
    for (let k = this.beats.length - 1; k >= 0; k--)
      if ((this.beats[k] as Beat).shownAt <= u + 1e-9) {
        i = k;
        break;
      }
    if (i < 0) return null;
    const b = this.beats[i] as Beat;
    const age = Math.max(0, u - b.shownAt) / this.speed;
    return age < this.numbers.stamp
      ? { index: i, seconds: b.seconds, age }
      : null;
  }

  /** A tap during play moves on: to the next caption's appearance, or the end. */
  skipAhead(u: number): number {
    return this.captions.find((c) => c.at > u + 1e-6)?.at ?? this.total;
  }

  /** Where the play stands at `u`, to go on from on another timeline. */
  state(u: number): Resume {
    const up = this.caption(u);
    let ci = -1;
    for (let k = this.captions.length - 1; k >= 0; k--)
      if ((this.captions[k] as Caption).at <= u + 1e-9) {
        ci = k;
        break;
      }
    const caption: Mark | null =
      ci < 0
        ? null
        : {
            index: ci,
            age:
              Math.max(0, u - (this.captions[ci] as Caption).at) / this.speed,
            gone: up?.index !== ci,
          };
    const st = this.stamp(u);
    return {
      pos: this.pos(u),
      caption,
      stamp: st === null ? null : { index: st.index, age: st.age },
    };
  }
}

// ---- The log, arriving ----------------------------------------------------------------------

interface Glide {
  t0: number;
  t1: number;
  from: number;
  to: number;
}

/** The log's path during play: one glide a row, each ending on its arrival, a later one taking
 * over from wherever the earlier stood. `centres` are in whatever unit the log is drawn in. */
export class Feed {
  readonly glides: Glide[];
  readonly top: number;

  constructor(tl: Timeline, centres: readonly number[], glide: number) {
    const start = (centres[0] ?? 0) - 1;
    const out: Glide[] = [];
    tl.arrivals.forEach((a, i) => {
      if (i >= centres.length) return;
      const t0 = a - glide;
      let prev: Glide | undefined;
      for (let k = out.length - 1; k >= 0; k--)
        if ((out[k] as Glide).t0 <= t0) {
          prev = out[k];
          break;
        }
      const from = prev ? Feed.evaluate(prev, t0) : start;
      out.push({ t0, t1: a, from, to: centres[i] as number });
    });
    this.top = start;
    this.glides = out;
  }

  static evaluate(g: Glide, u: number): number {
    if (!(g.t1 > g.t0)) return g.to;
    return g.from + (g.to - g.from) * easeOut((u - g.t0) / (g.t1 - g.t0));
  }

  private last(u: number): number {
    let lo = 0;
    let hi = this.glides.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((this.glides[mid] as Glide).t0 <= u) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }

  /** The row the log is arriving at or resting on at `u`, or -1 before the first. */
  heading(u: number): number {
    return this.last(u);
  }

  y(u: number): number {
    const i = this.last(u);
    return i < 0 ? this.top : Feed.evaluate(this.glides[i] as Glide, u);
  }
}
