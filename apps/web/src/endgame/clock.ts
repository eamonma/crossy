// The play's clock: Metronome, after iOS's EndgameClock.swift (design/post-game/ENDGAME-SURFACE.md
// sections 2.3, 2.5, 2.6 and 2.8; numbers in section 7). Pure: rows, a play log, numbers and a
// speed in; a timeline out. No wall clock.
//
//   one unit      the board advances one keystroke at a time, at one STEP for the whole play: the
//                 count over KEY_RATE, held between PLAY_FLOOR and PLAY_CEIL, over the count.
//   a beat        a keystroke GAP or more solve seconds after the one before takes the longer of
//                 STEP and BEAT and wears a "+M:SS" stamp; all beats keep to BEAT_SHARE.
//   quiet         a silence a moment tells rests the board QUIET_BEAT instead, and the moment
//                 says it, not the stamp. Its span lands in the first QUIET_COUNT of the rest
//                 and then stands still (live.ts). A silence told as a one-line beat takes the
//                 plain beat, opens as the quiet begins and wears no stamp. A silence that is not
//                 told is a plain beat with its stamp.
//   a moment      opens at its own start (live.ts): a stretch as its first keystroke lands, a
//                 silence as the quiet begins, an instant as it lands. It stands its reading
//                 time, whatever its tier: READ_LEAD to find it and its words at READ_RATE,
//                 between STAND_MIN and STAND_MAX wall seconds. A stretch also stands until
//                 RESOLVE after its event; one too long for STAND_MAX opens partway. Then it
//                 fades over FADE.
//   one at a time a line is never cut short of its reading time. A line due while another is read
//                 waits for it, the board moving on, at most WAIT_MOST after its event; a
//                 stretch opens partway instead. Past that it is not told in this play and keeps
//                 its row: a one-line beat gives way to a full moment, and of two of a tier the
//                 later gives way. So faster play tells fewer lines, each one whole.
//   rewind        a moment plays only when play crosses its start: one whose start the play has
//                 already passed when it starts is not shown in that play.
//   the end       the last END_KEYS keystrokes or END_PLAY play seconds, whichever is longer,
//                 belong to the finish: no other moment opens or stands there, save ten to go,
//                 the end's own countdown, when it can be read before the last letter lands.
//                 After the last keystroke the finished board holds END_HOLD wall seconds; the
//                 finish never fades.
//
// Two clocks: play seconds move the board and scale with speed; standing is in wall seconds.
import { Copy } from "@crossy/copy/web";
import { liveOf, quietShare } from "./live";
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
  /** READ_LEAD: the time to find a line before reading it, in wall seconds. */
  readLead: number;
  /** READ_RATE: the words a wall second a line is read at. */
  readRate: number;
  /** What this screen says of a moment, and so the words its reading is timed by: a phone's one
   * line (the first sentence), or a desktop's whole caption. */
  says: "line" | "caption";
  /** STAND_MIN and STAND_MAX: the least and the most a line's reading time, in wall seconds. */
  standMin: number;
  standMax: number;
  /** RESOLVE: a stretch stands this long past its event, in wall seconds. */
  resolve: number;
  /** WAIT_MOST: the most a line waits for the one before it to be read, in wall seconds. */
  waitMost: number;
  /** QUIET_BEAT: the board's rest for a silence that is told, in play seconds. */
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

/** The web's numbers (ENDGAME-SURFACE.md section 7.1), a desktop's: it says the whole caption. */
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
  readLead: 0.5,
  readRate: 2.8,
  says: "caption",
  standMin: 1.6,
  standMax: 4.5,
  resolve: 1.2,
  waitMost: 1,
  quietBeat: 1.8,
  endKeys: 12,
  endPlay: 4,
  endHold: 2.5,
  freeze: 0,
};

/** The party TV's numbers: the desktop's, and its board stands still FREEZE on a wrong letter, a
 * writing over and a check, so the sofa sees the wrong state before it is put right. */
export const TV_NUMBERS: ClockNumbers = { ...NUMBERS, freeze: 0.6 };

/** The most of the keystrokes since the room last met that a freeze takes back. */
const TAKE_MOST = 0.5;

const NO_HOLDS: ReadonlyMap<number, number> = new Map();

/** The numbers for a screen: a phone says a moment in one line, so its reading is that line's. */
export const numbersFor = (phone: boolean): ClockNumbers =>
  phone ? { ...NUMBERS, says: "line" } : NUMBERS;

/** The words of a line: its runs of non-space characters. */
export const wordsOf = (line: string): number =>
  line.split(/\s+/).filter((w) => w !== "").length;

/** A line's reading time, in wall seconds: READ_LEAD to find it and its words at READ_RATE, held
 * between STAND_MIN and STAND_MAX. */
export const readTime = (words: number, n: ClockNumbers = NUMBERS): number =>
  clamp(
    n.readLead + words / Math.max(n.readRate, 1e-6),
    n.standMin,
    n.standMax,
  );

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
  /** The board rests QUIET_BEAT here and the line counts the quiet: the clock runs with it
   * (`Timeline.clock`). */
  counted: boolean;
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

// ---- Laying a play out ------------------------------------------------------------------------

/** A moment due in a play, while the play is laid out. */
interface Due {
  /** Its place in `captions`. */
  index: number;
  row: number;
  /** The position it opens at. */
  open: number;
  /** The play second it is due, then the one it opens. */
  at: number;
  /** The wall seconds its line needs. */
  need: number;
  /** The play second it stands through at the least: RESOLVE past its event for a stretch, else
   * where it is due. */
  until: number;
  /** The last play second it may open: WAIT_MOST after its event, which for a stretch is its end. */
  latest: number;
  /** The play second the TV's board stands still for it, or null: a beat never moves it past. */
  by: number | null;
  stretch: boolean;
  finish: boolean;
  /** A full moment; a one-line beat is not. */
  full: boolean;
  /** Ten to go: it may be told in the end zone. */
  toGo: boolean;
  /** The caption up when the play was built again: it stands as it was told. */
  fixed: boolean;
  /** The play second it has been read. */
  end: number;
}

/**
 * One at a time, each read whole. Full moments are laid first, in time order, then the one-line
 * beats in what is left, then the finish, which takes the room as the last letter lands. A line
 * due while another is read opens as that one ends, when that is at most WAIT_MOST after its
 * event: for a stretch that is its end, so it opens partway into it. Otherwise it is not told. A
 * beat never moves a full moment, save to let a stretch open partway, and then only when the
 * stretch still fits before the line after it and is up by the stand the TV takes for it. No
 * moment but the finish ends past `zone`, save ten to go, which ends by `landed`. Returns the
 * moments told, in the order they open.
 */
function plan(
  dues: readonly Due[],
  up: Due | null,
  o: {
    zone: number;
    landed: number;
    /** A play built again opens nothing before this. */
    floor: number | null;
    pos: (u: number) => number;
    speed: number;
    waitMost: number;
  },
): Due[] {
  const s = o.speed;
  let told: Due[] = up === null ? [] : [{ ...up }];
  const place = (due: Due): void => {
    const d = { ...due };
    if (d.finish) {
      // The end belongs to the finish: whatever is up gives way to it.
      told = told
        .filter((x) => x.at < d.at - 1e-9)
        .map((x) => ({ ...x, end: Math.min(x.end, d.at) }));
      told.push(d);
      return;
    }
    let t = Math.max(d.at, o.floor ?? d.at);
    for (;;) {
      const x = told.find((k) => k.at <= t + 1e-9 && k.end > t + 1e-9);
      if (x === undefined) break;
      t = x.end;
    }
    if (t > d.latest + 1e-9) return;
    const end = Math.max(d.until, t + d.need * s);
    if (end > (d.toGo ? o.landed : o.zone) + 1e-9) return;
    const next = told.findIndex((k) => k.at > t + 1e-9 && k.at < end - 1e-9);
    if (next >= 0) {
      // The line after it would cut it short. A stretch opens partway instead, when it can still
      // be read whole before whatever follows it.
      const y = told[next] as Due;
      const after = Math.max(y.until, end + y.need * s);
      if (
        !y.stretch ||
        y.fixed ||
        y.finish ||
        end > y.latest + 1e-9 ||
        (y.by !== null && end > y.by + 1e-9) ||
        after > o.zone + 1e-9 ||
        told.some((k) => k.at > y.at + 1e-9 && k.at < after - 1e-9)
      )
        return;
      told[next] = {
        ...y,
        at: end,
        end: after,
        open: Math.max(y.open, o.pos(end)),
      };
    }
    if (t > d.at + 1e-9) d.open = Math.max(d.open, o.pos(t));
    d.at = t;
    d.end = end;
    told.push(d);
    told.sort((a, b) => a.at - b.at);
  };
  const inOrder = [...dues].sort((a, b) => a.at - b.at || a.row - b.row);
  for (const d of inOrder) if (d.full && !d.finish) place(d);
  for (const d of inOrder) if (!d.full) place(d);
  for (const d of inOrder) if (d.finish) place(d);
  return told;
}

// ---- The timeline ---------------------------------------------------------------------------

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
    const from = resume === null ? 0 : (resume.from ?? resume.pos);
    this.from = from;

    const gaps: number[] = [];
    for (let p = 2; p <= count; p++)
      if ((ts[p - 1] as number) - (ts[p - 2] as number) >= n.gap) gaps.push(p);
    const isGap = new Set(gaps);

    // Silences the board may rest for, by the keystroke that breaks each: a silence with a line
    // to say it, still ahead of a play built again. One told as a one-line beat never slows the
    // board: it keeps the plain beat.
    const quiet = new Map<number, number>();
    const quietBeats = new Map<number, number>();
    rows.forEach((row, i) => {
      const l = lives[i];
      if (row.kind !== "pick" || !l || !isSaid(row.pick)) return;
      const pick = row.pick.pick;
      if (l.quiet) {
        const p = l.open + 1;
        if (resume === null || p > resume.pos + 1e-9) quiet.set(p, i);
      } else if (isBeat(pick) && pick.kind === "silence")
        quietBeats.set(Math.min(at[i] as number, count), i);
    });

    const risesOf = (rest: ReadonlyMap<number, number>): number[] => {
      const plain = gaps.filter((p) => !rest.has(p));
      const asked = plain.length * n.beat;
      const allowed = n.beatShare * keyPlay;
      const beat =
        asked > allowed && plain.length > 0 ? allowed / plain.length : n.beat;
      const out = [0];
      for (let p = 1; p <= count; p++)
        out.push(
          Math.max(
            p === 1
              ? n.start
              : rest.has(p)
                ? Math.max(step, n.quietBeat)
                : isGap.has(p)
                  ? Math.max(step, beat)
                  : step,
            1e-6,
          ),
        );
      return out;
    };
    // Where the room meets: each moment's row, where a following device waits for the room's cue.
    const meets = rows.flatMap((row, i) =>
      row.kind === "pick" ? [Math.min(at[i] as number, count)] : [],
    );
    const knotsOf = (
      rises: readonly number[],
      holds: ReadonlyMap<number, number>,
    ) => {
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

    // The board rests only for a silence that is told. One that cannot be (the line before it is
    // still being read) goes back to a plain beat with its stamp, and the play is laid out again
    // without its rest. The TV's stand is the same: the board stops only under a moment that is
    // up while it stops, so a moment not told in this play never freezes the board.
    const untold = new Set<number>();
    const unheld = new Set<number>();
    let us: number[] = [0];
    let ps: number[] = [0];
    let holds = new Map<number, number>();
    let zone = 0;
    let resumedAt = 0;
    let captions: Caption[] = [];
    let moments: Moment[] = [];
    let order: number[] = [];
    for (let pass = 0; ; pass++) {
      const rises = risesOf(quiet);
      ({ us, ps } = knotsOf(rises, NO_HOLDS));
      // The TV stands still FREEZE on a wrong state (still.ts), for a moment play crosses, before
      // the end zone. A phone's numbers have no freeze.
      holds = new Map<number, number>();
      const heldFor = new Map<number, number>();
      if (n.freeze > 0 && count > 0) {
        const before = zoneOf(us, ps);
        rows.forEach((row, i) => {
          const l = lives[i];
          if (row.kind !== "pick" || i === finish || !l || unheld.has(i))
            return;
          const p = stillAt(row.pick.pick, log);
          if (p === null || p > count) return;
          if (l.open < from - 1e-9 || p < (resume?.pos ?? 0) - 1e-9) return;
          if (uFirstOf(us, ps, p) + n.freeze * s > before + 1e-9) return;
          holds.set(p, n.freeze * s);
          heldFor.set(p, i);
        });
        if (holds.size > 0) ({ us, ps } = knotsOf(rises, holds));
      }
      zone = zoneOf(us, ps);
      resumedAt = startOf(us, ps);
      const landed = uFirstOf(us, ps, count);

      // Every pick row, with the time its line needs and where it is due.
      const stands = new Map([...heldFor].map(([p, row]) => [row, p]));
      captions = [];
      moments = [];
      const dues: Due[] = [];
      /** Said picks that opened before a play built again: told only if they were waiting. */
      const early: Due[] = [];
      let up: (Due & { natural: number }) | null = null;
      rows.forEach((row, i) => {
        if (row.kind !== "pick") return;
        const l = lives[i] as Live;
        const pick = row.pick.pick;
        const close = Math.min(at[i] as number, count);
        const last = i === finish;
        const beat = isBeat(pick);
        const rests = l.quiet && quiet.get(l.open + 1) === i;
        let open = last ? close : Math.min(l.open, close);
        // A silence told as a beat opens as the quiet begins, on the plain beat, so its line
        // says the rest the board takes.
        if (!last && beat && pick.kind === "silence" && close >= 2)
          open = close - 1;
        let uOpen = uFirstOf(us, ps, open);
        const uClose = uFirstOf(us, ps, close);
        const mend = !last && l.mend !== null ? Math.min(l.mend, count) : null;
        const said = isSaid(row.pick);
        const need = said
          ? readTime(
              wordsOf(
                n.says === "line"
                  ? (row.pick.lead ?? row.pick.text)
                  : row.pick.text,
              ),
              n,
            )
          : n.standMin;
        // A stretch stands until RESOLVE after its event, or its mend while that fits.
        let until = uOpen;
        let stretch = false;
        if (!last && !beat && (uOpen < uClose - 1e-9 || mend !== null)) {
          stretch = true;
          let through = (uClose - uOpen) / s + n.resolve;
          if (through > n.standMax && !rests) {
            // Too long to stand: open partway, so it goes RESOLVE after its event.
            uOpen = uClose - (n.standMax - n.resolve) * s;
            open = posOf(us, ps, uOpen);
            through = n.standMax;
          }
          if (mend !== null)
            through = Math.min(
              n.standMax,
              (uFirstOf(us, ps, mend) - uOpen) / s + n.resolve,
            );
          until = uOpen + through * s;
        }
        const read = Math.max(need, (until - uOpen) / s);
        const rewound = posOf(us, ps, uOpen) < from - 1e-9;
        if (!said) {
          const fits = !rewound && uOpen + (read + n.fade) * s <= zone + 1e-9;
          moments.push({
            row: i,
            open,
            at: uOpen,
            light: read * s,
            live: (last ? !rewound : fits) && uOpen >= resumedAt - 1e-9,
          });
          return;
        }
        const index = captions.length;
        captions.push({
          row: i,
          pos: close,
          open,
          mend,
          at: uOpen,
          read,
          light: read * s,
          live: false,
        });
        const due: Due = {
          index,
          row: i,
          open,
          at: uOpen,
          need,
          until,
          latest: (stretch ? until - n.resolve * s : uOpen) + n.waitMost * s,
          by: stands.has(i) ? uFirstOf(us, ps, stands.get(i) as number) : null,
          stretch,
          finish: last,
          full: last || !beat,
          toGo: pick.kind === "ten-to-go",
          fixed: false,
          end: uOpen + read * s,
        };
        const mark = resume?.caption;
        if (mark && mark.index === index) {
          // The caption up when the play was rebuilt keeps its age in wall seconds.
          const age = mark.gone
            ? Math.max(mark.age, read + n.fade + 1e-6)
            : mark.age;
          const shown = resumedAt - age * s;
          up = {
            ...due,
            natural: uOpen,
            at: shown,
            fixed: true,
            end: shown + read * s,
          };
          return;
        }
        if (rewound || untold.has(i)) return;
        if (uOpen >= resumedAt - 1e-9) dues.push(due);
        else early.push(due);
      });
      // A play built again keeps what waited behind the caption up waiting.
      // (Set inside the loop above, which narrowing does not see.)
      const held = up as (Due & { natural: number }) | null;
      if (held !== null)
        for (const d of early) if (d.at > held.natural + 1e-9) dues.push(d);

      const told = plan(dues, held, {
        zone: zone - n.fade * s,
        landed,
        floor: resume === null ? null : resumedAt,
        pos: (u) => posOf(us, ps, u),
        speed: s,
        waitMost: n.waitMost,
      });
      for (const d of told) {
        const c = captions[d.index] as Caption;
        c.live = true;
        c.at = d.at;
        c.open = d.open;
        c.light = Math.max(0, d.end - d.at);
        if (!d.fixed) c.read = c.light / s;
      }
      order = told.map((d) => d.index);
      const missed = [...quiet].filter(
        ([, row]) => !told.some((d) => d.row === row),
      );
      /** Whether the row's moment is up from play second `a` through `b`. */
      const up_ = (row: number, a: number, b: number): boolean =>
        [...captions, ...moments].some(
          (c) =>
            c.row === row &&
            c.live &&
            c.at <= a + 1e-9 &&
            c.at + c.light >= b - 1e-9,
        );
      const stale = [...heldFor].filter(
        ([p, row]) => !up_(row, uFirstOf(us, ps, p), uLastOf(us, ps, p)),
      );
      if ((missed.length === 0 && stale.length === 0) || pass > 2 * rows.length)
        break;
      for (const [p, row] of missed) {
        quiet.delete(p);
        untold.add(row);
      }
      for (const [, row] of stale) unheld.add(row);
    }
    this.us = us;
    this.ps = ps;
    this.stills = [...holds.keys()].map((p) => [
      uFirstOf(us, ps, p),
      uLastOf(us, ps, p),
    ]);
    this.zone = zone;
    this.resumedAt = resumedAt;
    this.order = order;
    const uEnd = us[us.length - 1] ?? 0;

    // A silence its line tells wears no stamp, and the clock counts the one the board rests for.
    // A play built again stamps no gap it has passed, save the stamp that was up.
    const toldRows = new Set(captions.filter((c) => c.live).map((c) => c.row));
    const tells = (lines: ReadonlyMap<number, number>, p: number): boolean => {
      const row = lines.get(p);
      return row !== undefined && toldRows.has(row);
    };
    const beats: Beat[] = gaps.map((p) => {
      const u0 = uLastOf(us, ps, p - 1);
      const rests = tells(quiet, p);
      const passed = resume !== null && p <= resume.pos + 1e-9;
      return {
        u0,
        u1: uFirstOf(us, ps, p),
        seconds: (ts[p - 1] as number) - (ts[p - 2] as number),
        pos: p,
        shownAt: u0,
        told: rests || tells(quietBeats, p) || passed,
        counted: rests,
      };
    });
    const sm = resume?.stamp;
    if (sm && beats[sm.index]) {
      const b = beats[sm.index] as Beat;
      beats[sm.index] = { ...b, shownAt: resumedAt - sm.age * s, told: false };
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

  /** The solve clock at position `pos`, for the room's time pill. Through a silence the board
   * rests for it runs with the line's own count (live.ts `quietShare`), so the two land together
   * and stand still for the rest of the quiet. */
  clock(log: PlayLog, pos: number): number {
    const b = this.beats.find(
      (x) => x.counted && pos > x.pos - 1 && pos < x.pos,
    );
    return b === undefined
      ? log.toSeconds(pos)
      : log.toSeconds(b.pos - 1) + b.seconds * quietShare(pos - (b.pos - 1));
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
