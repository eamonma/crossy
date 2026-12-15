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
//                 (collision.ts, chosen at seams.ts). Two at a time (B+A): it appears beside
//                 the one being read, on time, both rows lit, the board keeping pace, each in
//                 its own half of the caption room (`slots`) for its whole life. A third waits
//                 for the older of the two by A's rule: the keystrokes before it slow, slow to
//                 quick, none past OPEN_STEP; what is left holds at most HOLD_CAP wall seconds,
//                 and the older's read is cut by the rest.
//
// Two clocks: play seconds move the board and scale with speed; reading is in wall seconds.
import { Copy } from "@crossy/copy/web";
import type { CollisionRule } from "./collision";
import { isSaid, spanDigits } from "./sentences";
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
  /** OPEN_STEP: the slowest a keystroke plays while a collision slows it, in play seconds. */
  openStep: number;
  /** HOLD_CAP: the most a collision holds the board once the keystrokes before it have slowed,
   * in wall seconds. Only a rule that slows caps its holds. */
  holdCap: number;
}

/** iOS's approved defaults (ENDGAME-SURFACE.md section 7; OPEN_STEP and HOLD_CAP the iOS
 * pacing lab's). */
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
  openStep: 0.75,
  holdCap: 0.5,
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

/** A row's caption text, or null for a row that has none: a word row, the end, and a pick this
 * build cannot say, which plays as a moment of lit squares (`Moment`). */
const textOf = (row: LogRow | undefined): string | null =>
  row?.kind === "pick" && isSaid(row.pick) ? row.pick.text : null;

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
/** A pick this build cannot say: no caption, no half of the room, nothing waits for it. Its
 * squares light from the frame its row arrives for LIGHT_MIN wall seconds. */
export interface Moment {
  row: number;
  at: number;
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
/** A caption due before the read it must wait for was over, and how the play met it: the
 * keystrokes before it slowed, the board held, the earlier read cut, or (two at a time) shown
 * beside it. In play seconds. */
export interface Collision {
  row: number;
  /** What it would have waited, held flat: `slowed + held + cut`, or nothing when paired. */
  wanted: number;
  slowed: number;
  held: number;
  cut: number;
  paired: boolean;
}
export interface CaptionUp {
  row: number;
  index: number;
  age: number;
  opacity: number;
  reading: boolean;
  /** Its half of the caption room for its whole life (`Timeline.slots`). */
  slot: number;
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

/**
 * Slow the keystrokes a waiting caption reads over: those landing past position `origin` (the
 * caption being read), through position `through`, by up to `d` seconds in all. Each keystroke k
 * has a weight that falls from the first to the last, `through - k + 1`, so the play goes slow to
 * quick, and takes `min(room, level × weight)` more, its room what keeps it under `most`. A play
 * built again past `origin` (`after`) slows only what is still to come, the keystroke in flight
 * in proportion. Returns the seconds added. A port of iOS's `Timeline.stretch`.
 */
function stretch(
  us: number[],
  ps: number[],
  origin: number,
  after: number,
  through: number,
  d: number,
  most: number,
): number {
  const first = Math.ceil(origin - 1e-9) + 1;
  const last = Math.floor(through + 1e-9);
  if (first > last || d <= 1e-12) return 0;
  // The keystroke in flight is cut where the play stands, so only its rest grows.
  const j = ps.findIndex((q) => q > after + 1e-9);
  if (j > 0) {
    const a = ps[j - 1] as number;
    const b = ps[j] as number;
    if (a < after - 1e-9 && b - a > 0) {
      const f = (after - a) / (b - a);
      const ua = us[j - 1] as number;
      us.splice(j, 0, ua + ((us[j] as number) - ua) * f);
      ps.splice(j, 0, after);
    }
  }
  // Each piece: the knot that ends it, its weight and its room.
  const pieces: { knot: number; weight: number; room: number }[] = [];
  for (let k = first; k <= last; k++) {
    if (!(k > after + 1e-9)) continue;
    const at = ps.findIndex((q) => Math.abs(q - k) <= 1e-9);
    if (at <= 0) continue;
    const share = Math.min(1, k - Math.max(after, k - 1));
    const rise =
      ((us[at] as number) - (us[at - 1] as number)) / Math.max(1e-12, share);
    pieces.push({
      knot: at,
      weight: share * (last - k + 1),
      room: share * Math.max(0, most - rise),
    });
  }
  if (pieces.length === 0) return 0;
  // The level, found by halving: the seconds `min(room, level × weight)` adds up to.
  const added = (level: number) =>
    pieces.reduce((s, p) => s + Math.min(p.room, level * p.weight), 0);
  const full = pieces.reduce((s, p) => s + p.room, 0);
  let extra: number[];
  if (d >= full - 1e-12) extra = pieces.map((p) => p.room);
  else {
    let lo = 0;
    let hi = 1;
    while (added(hi) < d) hi *= 2;
    for (let n = 0; n < 80; n++) {
      const mid = (lo + hi) / 2;
      if (added(mid) < d) lo = mid;
      else hi = mid;
    }
    extra = pieces.map((p) => Math.min(p.room, hi * p.weight));
  }
  let shift = 0;
  let next = 0;
  for (let k = 0; k < us.length; k++) {
    while (
      next < pieces.length &&
      k === (pieces[next] as { knot: number }).knot
    ) {
      shift += extra[next] as number;
      next += 1;
    }
    us[k] = (us[k] as number) + shift;
  }
  return extra.reduce((s, x) => s + x, 0);
}

// ---- The timeline ---------------------------------------------------------------------------

/** One play's time at one speed: knots of (play second, position), every caption, beat and hold,
 * and each row's arrival. Built whole from the top, or from a `Resume`. */
export class Timeline {
  readonly positions: number[];
  readonly arrivals: number[];
  readonly captions: Caption[];
  /** Every pick row with no caption, in log order. */
  readonly moments: Moment[];
  readonly beats: Beat[];
  readonly holds: Hold[];
  /** Every collision, in log order, and how it was met. */
  readonly collisions: Collision[];
  /** Each caption's half of the caption room (collision.ts `slot`), for its whole life. */
  readonly slots: number[];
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
    readonly rule: CollisionRule = COLLISION,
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

    // Captions in log order. One too soon (due before the read it waits for is over: the last
    // one's, or two at a time the one before it) is met by the rule: slowed, then held on the
    // keystroke before its own (or, on the last one's keystroke, just after it), the hold capped
    // when the rule slows. One due while only the last is read, two at a time, shows beside it.
    const captions: Caption[] = [];
    const holds: Hold[] = [];
    const collisions: Collision[] = [];
    // Each caption's read end, in play seconds.
    const ends: number[] = [];
    let lastPos = -Infinity;
    let resumedAt = 0;
    if (resume !== null && resume.caption === null) {
      resumedAt = uFirstOf(us, ps, resume.pos);
      lastPos = resume.pos;
    }
    const cap = rule.slows ? n.holdCap * s : Infinity;
    let index = 0;
    rows.forEach((row, i) => {
      const text = textOf(row);
      if (text === null) return;
      const p = Math.min(at[i] as number, count);
      const read = readTime(text, n);
      const light = read * s;
      const mark = resume?.caption;
      if (resume && mark && mark.index === index) {
        // The caption up when the play was resumed keeps its age in wall seconds, and nothing
        // later holds the board anywhere it has already passed.
        resumedAt = uLastOf(us, ps, resume.pos);
        const age = mark.gone
          ? Math.max(mark.age, read + n.fade + 1e-6)
          : mark.age;
        const shown = resumedAt - age * s;
        captions.push({ row: i, pos: p, at: shown, read, light });
        ends.push(shown + light);
        lastPos = Math.max(p, resume.pos);
        index += 1;
        return;
      }
      let arrive = uFirstOf(us, ps, p);
      const due =
        ends.length >= rule.together
          ? (ends[ends.length - rule.together] as number)
          : -Infinity;
      const lastEnd = ends[ends.length - 1];
      if (arrive < due - 1e-9) {
        const hp = Math.max(lastPos, p - 1);
        let wanted = 0;
        let slowed = 0;
        let held = 0;
        let cut = 0;
        if (hp < p - 1e-9) {
          let hold = due - arrive;
          wanted = hold;
          const reading = captions[captions.length - 1];
          if (reading && rule.slows) {
            slowed = stretch(us, ps, reading.pos, lastPos, p, hold, n.openStep);
            hold -= slowed;
          }
          if (hold > cap) {
            cut = hold - cap;
            hold = cap;
          }
          if (hold > 1e-9) {
            const from = insertFlat(us, ps, hp, hold);
            holds.push({ u0: from, u1: from + hold, row: i });
            held = hold;
          }
          arrive = uFirstOf(us, ps, p);
        } else {
          const from = uLastOf(us, ps, hp);
          let hold = due - from;
          wanted = Math.max(0, hold);
          if (hold > cap) {
            cut = hold - cap;
            hold = cap;
          }
          if (hold > 1e-9) {
            insertFlat(us, ps, hp, hold);
            holds.push({ u0: from, u1: from + hold, row: i });
            held = hold;
          }
          arrive = due - cut;
        }
        collisions.push({ row: i, wanted, slowed, held, cut, paired: false });
      } else if (lastEnd !== undefined && arrive < lastEnd - 1e-9) {
        // Two at a time: shown beside the one being read, on time.
        collisions.push({
          row: i,
          wanted: lastEnd - arrive,
          slowed: 0,
          held: 0,
          cut: 0,
          paired: true,
        });
      }
      captions.push({ row: i, pos: p, at: arrive, read, light });
      ends.push(arrive + light);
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
    const moments: Moment[] = [];
    rows.forEach((row, i) => {
      if (row.kind === "pick" && textOf(row) === null)
        moments.push({
          row: i,
          at: arrivals[i] as number,
          light: n.lightMin * s,
        });
    });

    // Each caption's half for its whole life: two at a time, the top unless the caption before
    // it is still up (read or fading), then the other. One at a time, all 0, the whole room.
    const slots: number[] = [];
    captions.forEach((c, i) => {
      const before = captions[i - 1];
      if (rule.together <= 1 || !before) {
        slots.push(0);
        return;
      }
      const up = c.at < before.at + before.light + n.fade * s - 1e-9;
      slots.push(up ? 1 - (slots[i - 1] as number) : 0);
    });

    this.us = us;
    this.ps = ps;
    this.captions = captions;
    this.moments = moments;
    this.collisions = collisions;
    this.slots = slots;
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
    const i = this.lastShown(u);
    if (i < 0) return null;
    return this.up(i, u, i === this.captions.length - 1);
  }

  /** Two at a time: the caption before the one up, while it is still read or fading out beside
   * it. Null under a one-at-a-time rule. */
  partner(u: number): CaptionUp | null {
    if (this.rule.together <= 1) return null;
    const i = this.lastShown(u);
    return i > 0 ? this.up(i - 1, u, false) : null;
  }

  /** The row whose squares are lit at `u`: a caption's, for its read time. Else -1. */
  lit(u: number): number {
    const c = this.caption(u);
    return c !== null && c.reading ? c.row : -1;
  }

  /** Every row whose squares are lit at `u`: the caption's, its partner's while read, and any
   * unsaid pick's in its moment. In log order. */
  litRows(u: number): number[] {
    const first = this.lit(u);
    const out = first >= 0 ? [first] : [];
    const p = this.partner(u);
    if (p !== null && p.reading && p.row !== first) out.unshift(p.row);
    const quiet = this.moments.filter(
      (m) => m.at <= u + 1e-9 && u < m.at + m.light - 1e-12,
    );
    if (quiet.length === 0) return out;
    return [...out, ...quiet.map((m) => m.row)].sort((a, b) => a - b);
  }

  /** The last caption to have appeared by `u`, or -1. */
  private lastShown(u: number): number {
    for (let k = this.captions.length - 1; k >= 0; k--)
      if ((this.captions[k] as Caption).at <= u + 1e-9) return k;
    return -1;
  }

  /** Caption `i` at `u`: whole for its read time, then fading over FADE, then gone. `stays`: it
   * never fades (the last). */
  private up(i: number, u: number, stays: boolean): CaptionUp | null {
    const c = this.captions[i] as Caption;
    const slot = this.slots[i] ?? 0;
    const age = Math.max(0, u - c.at) / this.speed;
    const reading = age < c.read - 1e-12;
    if (reading || stays)
      return { row: c.row, index: i, age, opacity: 1, reading, slot };
    const out = 1 - (age - c.read) / Math.max(1e-6, this.numbers.fade);
    return out > 0
      ? { row: c.row, index: i, age, opacity: out, reading: false, slot }
      : null;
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
