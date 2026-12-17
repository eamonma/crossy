// The play's clock: Metronome, after iOS's EndgameClock.swift (design/post-game/ENDGAME-SURFACE.md
// sections 2.3, 2.5, 2.6 and 2.8; numbers in section 7). Pure: rows, a play log, numbers and a
// speed in; a timeline out. No wall clock.
//
//   one unit      the board advances one keystroke at a time, at one STEP for the whole play: the
//                 count over KEY_RATE, held between PLAY_FLOOR and PLAY_CEIL, over the count.
//   a beat        a keystroke GAP or more solve seconds after the one before takes the longer of
//                 STEP and BEAT and wears a "+M:SS" stamp; all beats keep to BEAT_SHARE. A silence
//                 a moment tells takes QUIET_BEAT instead, and the moment says it, not the stamp.
//   a beat        a one-line moment of picker version 3: told as it lands, whatever its kind,
//                 for BEAT_STAND. It never slows the board, a silence it tells included.
//   a moment      opens at its own start (live.ts): a stretch as its first keystroke lands, a
//                 silence as the quiet begins, an instant as it lands. It stands the screen's
//                 STAND, or a stretch its own play and RESOLVE, held between STAND_MIN and
//                 STAND_MAX wall seconds; a stretch too long for that opens partway. Then it fades
//                 over FADE. One is up at a time: a moment due while another stands takes its
//                 place once that one has stood STAND_MIN, waiting until then while the board
//                 keeps moving; a wait that would reach the end zone drops it.
//   rewind        a moment plays only when play crosses its start: one whose start the play has
//                 already passed when it starts is not shown in that play.
//   the end       the last END_KEYS keystrokes or END_PLAY play seconds, whichever is longer,
//                 belong to the finish: no other moment opens or stands there. After the last
//                 keystroke the finished board holds END_HOLD wall seconds; the finish never fades.
//
// Two clocks: play seconds move the board and scale with speed; standing is in wall seconds.
import { Copy } from "@crossy/copy/web";
import { liveOf } from "./live";
import { stillAt } from "./still";
import type { Live } from "./live";
import { isSaid, spanDigits } from "./sentences";
import type { LogRow } from "./logRows";
import type { PlayLog } from "./playLog";
import { isBeat } from "./wire";

export interface ClockNumbers {
  keyRate: number;
  floor: number;
  ceil: number;
  start: number;
  gap: number;
  beat: number;
  beatShare: number;
  rowGlide: number;
  arrive: number;
  fade: number;
  stamp: number;
  press: number;
  /** STAND: how long an instant stands on this screen, in wall seconds (`standFor`). */
  stand: number;
  /** BEAT_STAND: how long a beat stands, on every screen, in wall seconds (ENDGAME.md 5.8). */
  beatStand: number;
  /** STAND_MIN and STAND_MAX: the least and the most any moment stands, in wall seconds. */
  standMin: number;
  standMax: number;
  /** RESOLVE: a stretch stands this long past its event, in wall seconds. */
  resolve: number;
  /** QUIET_BEAT: a told silence's beat, in play seconds. */
  quietBeat: number;
  /** END_KEYS and END_PLAY (play seconds): the end zone, whichever is longer. */
  endKeys: number;
  endPlay: number;
  /** END_HOLD: the finished board's hold after the last keystroke, in wall seconds. */
  endHold: number;
  /** FREEZE: how long the board stands still on a wrong state, in wall seconds; 0 for none. Only
   * the party TV's board stops (still.ts). */
  freeze: number;
}

/** The web's numbers (ENDGAME-SURFACE.md section 7.1), STAND the desktop's. */
export const NUMBERS: ClockNumbers = {
  keyRate: 8,
  floor: 12,
  ceil: 75,
  start: 0.3,
  gap: 45,
  beat: 0.4,
  beatShare: 0.1,
  rowGlide: 0.18,
  arrive: 0.22,
  fade: 0.3,
  stamp: 1.2,
  press: 0.12,
  stand: 3,
  beatStand: 1.6,
  standMin: 1.6,
  standMax: 3.5,
  resolve: 1.2,
  quietBeat: 1.4,
  endKeys: 12,
  endPlay: 4,
  endHold: 2.5,
  freeze: 0,
};

/** STAND on a phone, where a moment is one line under the board: a glance. */
export const PHONE_STAND = 2;

/** The party TV's numbers: the desktop's, and its board stands still FREEZE on a wrong letter, a
 * writing over and a check, so the sofa sees the wrong state before it is put right. */
export const TV_NUMBERS: ClockNumbers = { ...NUMBERS, freeze: 0.6 };

/** The most of the keystrokes since the room last met that a freeze takes back. */
const TAKE_MOST = 0.5;

const NO_HOLDS: ReadonlyMap<number, number> = new Map();

/** The numbers for a screen: a phone's moments stand shorter than a desktop's. */
export const numbersFor = (phone: boolean): ClockNumbers =>
  phone ? { ...NUMBERS, stand: PHONE_STAND } : NUMBERS;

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

/** A pick this build can say, as the play shows it. A pick it cannot say is a `Moment`: the same
 * times, its squares lit and no sentence. */
export interface Caption {
  row: number;
  /** Its row's position: where its event is over. */
  pos: number;
  /** The position it opens at (live.ts), partway into a stretch too long to stand. */
  open: number;
  /** Where every square it broke stands right again, or null (live.ts). */
  mend: number | null;
  /** The play second it opens. */
  at: number;
  /** How long it stands, in wall seconds. */
  read: number;
  /** How long it stands in this play, in play seconds: cut short when the next takes its place. */
  light: number;
  /** Shown in this play: false when play started past its start, or it falls in the end zone. */
  live: boolean;
}
/** A pick this build cannot say: no sentence, its squares lit while it stands. */
export interface Moment {
  row: number;
  open: number;
  at: number;
  light: number;
  live: boolean;
}
export interface Beat {
  u0: number;
  u1: number;
  seconds: number;
  pos: number;
  shownAt: number;
  /** A silence a moment tells while it lasts: no stamp says it twice. */
  told: boolean;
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
  /** Moments opening before this position are not played: where play started, carried through a
   * change of speed. By default `pos`. */
  from?: number;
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

/** The position at play second `u`. */
function posOf(us: number[], ps: number[], u: number): number {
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

const clamp = (x: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, x));

// ---- The timeline ---------------------------------------------------------------------------

/** The caption up when a play is built again: where it opened, and where it opens now. */
interface Up {
  natural: number;
  at: number;
}

/** One play's time at one speed: knots of (play second, position), every moment and beat, and
 * each row's arrival. Built whole from the top, or from a `Resume`. */
export class Timeline {
  readonly positions: number[];
  readonly arrivals: number[];
  /** Every pick row this build can say, in log order, live or not. */
  readonly captions: Caption[];
  /** Every pick row with no sentence, in log order. */
  readonly moments: Moment[];
  readonly beats: Beat[];
  /** Each row's live reading (live.ts), or null for a row that is no pick. */
  readonly lives: (Live | null)[];
  /** The finish's row: the last pick. -1 with none. */
  readonly finish: number;
  /** The play second the end zone starts. */
  readonly zone: number;
  readonly keyPlay: number;
  readonly step: number;
  readonly total: number;
  readonly resumedAt: number;
  /** Where play started, carried through a change of speed (`Resume.from`). */
  readonly from: number;
  readonly speed: number;
  private readonly us: number[];
  private readonly ps: number[];
  /** The play seconds the board stands still, as [start, end) spans. */
  private readonly stills: (readonly [number, number])[];
  /** The live captions' indexes, in the order they open. */
  private readonly order: number[];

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

    const lives = rows.map((row) =>
      row.kind === "pick" ? liveOf(row.pick.pick, log) : null,
    );
    this.lives = lives;
    let finish = -1;
    rows.forEach((row, i) => {
      if (row.kind === "pick") finish = i;
    });
    this.finish = finish;
    // The keystrokes that break a silence a moment tells: its beat is QUIET_BEAT.
    const quiet = new Set<number>();
    for (const l of lives) if (l?.quiet) quiet.add(l.open + 1);

    const gaps: number[] = [];
    for (let p = 2; p <= count; p++)
      if ((ts[p - 1] as number) - (ts[p - 2] as number) >= n.gap) gaps.push(p);
    const plain = gaps.filter((p) => !quiet.has(p));
    const asked = plain.length * n.beat;
    const allowed = n.beatShare * keyPlay;
    const beat =
      asked > allowed && plain.length > 0 ? allowed / plain.length : n.beat;
    const isGap = new Set(gaps);

    const rises = [0];
    for (let p = 1; p <= count; p++)
      rises.push(
        Math.max(
          p === 1
            ? n.start
            : quiet.has(p)
              ? Math.max(step, n.quietBeat)
              : isGap.has(p)
                ? Math.max(step, beat)
                : step,
          1e-6,
        ),
      );
    // Where the room meets: each moment's row, where a following device waits for the room's cue.
    const meets = rows.flatMap((row, i) =>
      row.kind === "pick" ? [Math.min(at[i] as number, count)] : [],
    );
    const knotsOf = (holds: ReadonlyMap<number, number>) => {
      const r = [...rises];
      // A stop is taken back from the keystrokes since the room last met, so the board still
      // reaches the next moment's row when every other screen does: at most TAKE_MOST of them.
      for (const [p, h] of holds) {
        const met = Math.max(
          resume?.pos ?? 0,
          ...meets.filter((m) => m < p - 1e-9),
          ...[...holds.keys()].filter((m) => m < p - 1e-9),
        );
        const lo = Math.max(2, Math.floor(met) + 1);
        let w = 0;
        for (let k = lo; k <= p; k++) w += r[k] as number;
        const take = Math.min(h, w * TAKE_MOST);
        if (w > 0)
          for (let k = lo; k <= p; k++)
            r[k] = ((r[k] as number) * (w - take)) / w;
      }
      const us = [0];
      const ps = [0];
      let u = holds.get(0) ?? 0;
      if (u > 0) {
        us.push(u);
        ps.push(0);
      }
      for (let p = 1; p <= count; p++) {
        u += r[p] as number;
        us.push(u);
        ps.push(p);
        const h = holds.get(p);
        if (h !== undefined) {
          u += h;
          us.push(u);
          ps.push(p);
        }
      }
      return { us, ps };
    };
    const zoneOf = (us: number[], ps: number[]): number =>
      count === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              uFirstOf(us, ps, Math.max(0, count - n.endKeys)),
              (us[us.length - 1] ?? 0) - n.endPlay,
            ),
          );
    // Where play starts, and the moments it has already passed.
    const startOf = (us: number[], ps: number[]): number =>
      resume === null
        ? 0
        : resume.caption === null
          ? uFirstOf(us, ps, resume.pos)
          : uLastOf(us, ps, resume.pos);
    const from = resume === null ? 0 : (resume.from ?? resume.pos);

    let { us, ps } = knotsOf(NO_HOLDS);
    // The TV stands still FREEZE on a wrong state (still.ts), for a moment play crosses, before
    // the end zone. A phone's numbers have no freeze.
    const holds = new Map<number, number>();
    if (n.freeze > 0 && count > 0) {
      const zone = zoneOf(us, ps);
      rows.forEach((row, i) => {
        const l = lives[i];
        if (row.kind !== "pick" || i === finish || !l) return;
        const p = stillAt(row.pick.pick, log);
        if (p === null || p > count) return;
        if (l.open < from - 1e-9 || p < (resume?.pos ?? 0) - 1e-9) return;
        if (uFirstOf(us, ps, p) + n.freeze * s > zone + 1e-9) return;
        holds.set(p, n.freeze * s);
      });
      if (holds.size > 0) ({ us, ps } = knotsOf(holds));
    }
    this.us = us;
    this.ps = ps;
    this.stills = [...holds.keys()].map((p) => [
      uFirstOf(us, ps, p),
      uLastOf(us, ps, p),
    ]);
    this.zone = zoneOf(us, ps);
    const uEnd = us[us.length - 1] ?? 0;
    const resumedAt = startOf(us, ps);
    this.resumedAt = resumedAt;
    this.from = from;

    const instant = clamp(n.stand, n.standMin, n.standMax);
    /** The caption up when the play was rebuilt: where it opened in this play, and where it
     * opens now that it keeps its age. */
    let up: Up | null = null;
    const waiting: { index: number; natural: number }[] = [];
    const captions: Caption[] = [];
    const moments: Moment[] = [];
    rows.forEach((row, i) => {
      if (row.kind !== "pick") return;
      const l = lives[i] as Live;
      const close = Math.min(at[i] as number, count);
      const last = i === finish;
      let open = last ? close : Math.min(l.open, close);
      let uOpen = uFirstOf(us, ps, open);
      const uClose = uFirstOf(us, ps, close);
      const mend = !last && l.mend !== null ? Math.min(l.mend, count) : null;
      // A beat is one line at its own moment (live.ts makes it an instant) and stands shorter.
      let read = isBeat(row.pick.pick) ? n.beatStand : instant;
      if (uOpen < uClose - 1e-9 || mend !== null) {
        let through = (uClose - uOpen) / s + n.resolve;
        if (through > n.standMax) {
          // Too long to stand: open partway, so it goes RESOLVE after its event.
          uOpen = uClose - (n.standMax - n.resolve) * s;
          open = posOf(us, ps, uOpen);
          through = n.standMax;
        }
        if (mend !== null)
          through = (uFirstOf(us, ps, mend) - uOpen) / s + n.resolve;
        read = clamp(Math.max(instant, through), n.standMin, n.standMax);
      }
      const said = isSaid(row.pick);
      const index = captions.length;
      const mark = said ? resume?.caption : undefined;
      let live: boolean;
      if (mark && mark.index === index) {
        // The caption up when the play was rebuilt keeps its age in wall seconds.
        const age = mark.gone
          ? Math.max(mark.age, read + n.fade + 1e-6)
          : mark.age;
        up = { natural: uOpen, at: resumedAt - age * s };
        uOpen = up.at;
        live = true;
      } else {
        const fits =
          posOf(us, ps, uOpen) >= from - 1e-9 &&
          (last || uOpen + (read + n.fade) * s <= this.zone + 1e-9);
        live = fits && uOpen >= resumedAt - 1e-9;
        // Opened before the rebuild, after the caption up: it may still be waiting for it.
        if (said && fits && !live) waiting.push({ index, natural: uOpen });
      }
      if (said)
        captions.push({
          row: i,
          pos: close,
          open,
          mend,
          at: uOpen,
          read,
          light: read * s,
          live,
        });
      else moments.push({ row: i, open, at: uOpen, light: read * s, live });
    });

    // A play built again keeps what waited behind the caption up waiting.
    // (Set inside the loop above, which narrowing does not see.)
    const held = up as Up | null;
    if (held !== null)
      for (const w of waiting)
        if (w.natural > held.natural + 1e-9) {
          const c = captions[w.index] as Caption;
          c.live = true;
          c.at = Math.max(c.at, held.at);
        }

    // One at a time: a moment due while another stands takes its place, once that one has stood
    // STAND_MIN. Until then it waits, the board keeping pace; a wait that would carry it into the
    // end zone drops it.
    const due = captions
      .map((_, k) => k)
      .filter((k) => (captions[k] as Caption).live)
      .sort(
        (a, b) =>
          (captions[a] as Caption).at - (captions[b] as Caption).at ||
          (captions[a] as Caption).row - (captions[b] as Caption).row,
      );
    const order: number[] = [];
    for (const k of due) {
      const c = captions[k] as Caption;
      const prev = order.length > 0 ? captions[order.at(-1) as number] : null;
      if (prev && c.at < prev.at + prev.light - 1e-9) {
        const free = prev.at + Math.min(prev.light, n.standMin * s);
        if (c.at < free - 1e-9) {
          if (
            c.row !== finish &&
            free + (c.read + n.fade) * s > this.zone + 1e-9
          ) {
            c.live = false;
            continue;
          }
          c.at = free;
        }
        prev.light = Math.max(0, c.at - prev.at);
      }
      order.push(k);
    }
    this.order = order;

    const told = new Set(
      captions
        .filter((c) => c.live && (lives[c.row] as Live).quiet)
        .map((c) => c.pos),
    );
    const beats: Beat[] = gaps.map((p) => {
      const u0 = uLastOf(us, ps, p - 1);
      return {
        u0,
        u1: uFirstOf(us, ps, p),
        seconds: (ts[p - 1] as number) - (ts[p - 2] as number),
        pos: p,
        shownAt: u0,
        told: told.has(p),
      };
    });
    const sm = resume?.stamp;
    if (sm && beats[sm.index]) {
      const b = beats[sm.index] as Beat;
      beats[sm.index] = { ...b, shownAt: resumedAt - sm.age * s };
    }

    const arrivals: number[] = [];
    rows.forEach((_, i) => {
      const a = uFirstOf(us, ps, Math.min(at[i] as number, count));
      arrivals.push(Math.max(a, arrivals[arrivals.length - 1] ?? 0));
    });

    this.captions = captions;
    this.moments = moments;
    this.beats = beats;
    this.arrivals = arrivals;
    this.total = Math.max(
      count === 0 ? 0 : uEnd + n.endHold * s,
      arrivals[arrivals.length - 1] ?? 0,
    );
  }

  /** Wall seconds for a span of play seconds. */
  wall(du: number): number {
    return du / this.speed;
  }

  /** The board's position at play second `u`. */
  pos(u: number): number {
    return posOf(this.us, this.ps, u);
  }

  /** Whether the board stands still at `u` (the TV's freeze). */
  still(u: number): boolean {
    return this.stills.some(([a, b]) => u >= a - 1e-9 && u < b - 1e-9);
  }

  uFirst(p: number): number {
    return uFirstOf(this.us, this.ps, p);
  }
  uLast(p: number): number {
    return uLastOf(this.us, this.ps, p);
  }

  /** Where a pick row's moment opens in this play, as a position; null for any other row. */
  openOf(row: number): number | null {
    const c = this.captions.find((k) => k.row === row);
    if (c) return c.open;
    return this.moments.find((m) => m.row === row)?.open ?? null;
  }

  /** The caption up at `u`: whole while it stands, then fading, then gone. The finish stays. */
  caption(u: number): CaptionUp | null {
    const i = this.lastShown(u);
    if (i < 0) return null;
    const c = this.captions[i] as Caption;
    const age = Math.max(0, u - c.at) / this.speed;
    const reading = u < c.at + c.light - 1e-12;
    if (reading || c.row === this.finish)
      return { row: c.row, index: i, age, opacity: 1, reading };
    const out = 1 - (u - c.at - c.light) / (this.numbers.fade * this.speed);
    return out > 0
      ? { row: c.row, index: i, age, opacity: Math.min(1, out), reading: false }
      : null;
  }

  /** The row whose squares are lit at `u`: a caption's, while it stands. Else -1. */
  lit(u: number): number {
    const c = this.caption(u);
    return c !== null && c.reading ? c.row : -1;
  }

  /** Every row whose squares are lit at `u`: the caption's, and any unsaid pick's while it
   * stands. In log order. */
  litRows(u: number): number[] {
    const first = this.lit(u);
    const out = first >= 0 ? [first] : [];
    const quiet = this.moments.filter(
      (m) => m.live && m.at <= u + 1e-9 && u < m.at + m.light - 1e-12,
    );
    if (quiet.length === 0) return out;
    return [...out, ...quiet.map((m) => m.row)].sort((a, b) => a - b);
  }

  /** The last live caption to have opened by `u`, or -1. */
  private lastShown(u: number): number {
    for (let k = this.order.length - 1; k >= 0; k--) {
      const i = this.order[k] as number;
      if ((this.captions[i] as Caption).at <= u + 1e-9) return i;
    }
    return -1;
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
    if (b.told) return null;
    const age = Math.max(0, u - b.shownAt) / this.speed;
    return age < this.numbers.stamp
      ? { index: i, seconds: b.seconds, age }
      : null;
  }

  /** Where the play stands at `u`, to go on from on another timeline. */
  state(u: number): Resume {
    const up = this.caption(u);
    const ci = this.lastShown(u);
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
      from: this.from,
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
