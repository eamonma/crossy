// Pacing by content: the web's reference rule (design/post-game/ENDGAME-SURFACE.md sections
// 2.2, 2.3 and 7). Pure: rows and a play log in, a schedule out. No DOM, no clock.
//
// Play has its own clock, in play seconds, and its length falls out of what is in the log:
//
//   a word row    passes in the dwell, its letters landing in typing order;
//   a pick        has a lead-in, the stretch of real time from where the server says it
//                 starts (`playFromSeconds`) to the pick itself. Inside it the board plays at
//                 the speed it happened, dead air run through, the whole capped at LEAD_CAP;
//   a pick row    arrives under the line, plays the last of its lead-in while it sits there,
//                 and stays until its sentence can be read;
//   a silence     is run through in QUIET_RUN, never waited out.
//
// The device decides no moment here. Where a lead-in starts is content and is sent; how long
// anything takes to show is this file.
//
// **The board and the log are one position.** The board is never read off the play clock. It
// is read off where the log is drawn (`boardAt`), by the same function a scrub uses, so
// however the log's path is smoothed the two move as one, and a word's last letter lands on
// the frame its row's centre reaches the line. The one stretch the log cannot show is a
// lead-in played under a row at rest: the row stays on the line and the board plays up to it.
//
// **What is lit belongs to the row under the line** (owner ruling, 2026-12-11, over section
// 2.3's "lit squares"). A pick's squares light when its row comes to rest on the line and go
// dark when it leaves, so the board never points at squares whose sentence has not arrived.
// The lit set is `litCells` of the row at rest, in play as under a finger; the schedule holds
// no lighting of its own.
import type { LogRow } from "./logRows";
import type { PlayLog } from "./playLog";

/** The play's numbers (ENDGAME-SURFACE.md section 7). Provisional, tuned in device review. */
export interface PlayNumbers {
  /** The most a word row's approach takes, in play seconds. */
  readonly WORD_DWELL: number;
  /** Play seconds shared by all word rows. */
  readonly ROUTINE_BUDGET: number;
  /** The least a word row's approach takes. */
  readonly DWELL_MIN: number;
  /** Words a second a sentence is read at. */
  readonly READ_RATE: number;
  /** The shortest hold. */
  readonly MIN_HOLD: number;
  /** A hold lasts at least this long after its lead-in has played. */
  readonly TAIL: number;
  /** The most live play one lead-in takes before it speeds up. */
  readonly LEAD_CAP: number;
  /** A gap inside a lead-in longer than this is run through. */
  readonly DEAD_AIR: number;
  /** The play time a silence or dead air takes. */
  readonly QUIET_RUN: number;
  /** A gap outside a lead-in that counts as a silence, in solve-clock seconds. */
  readonly QUIET: number;
  /** The centred window a change of speed is averaged over. */
  readonly SMOOTH: number;
}

export const PLAY: PlayNumbers = {
  WORD_DWELL: 0.4,
  ROUTINE_BUDGET: 30,
  DWELL_MIN: 0.2,
  READ_RATE: 3,
  MIN_HOLD: 1.8,
  TAIL: 0.5,
  LEAD_CAP: 4,
  DEAD_AIR: 3,
  QUIET_RUN: 1,
  QUIET: 120,
  SMOOTH: 0.24,
};

/** Travel to a stepped pick, in milliseconds. */
export const GLIDE_MS = 320;
/** A held step button repeats after the first, then at the second, in milliseconds. */
export const STEP_REPEAT_MS: readonly [number, number] = [400, 240];
/** The word detail's replay: between keystrokes, the pause a long real gap earns, the gap that
 * earns it (solve-clock seconds), and the beat before the first keystroke. */
export const WORD_STEP_MS = 300;
export const WORD_PAUSE_MS = 520;
export const WORD_GAP_SECONDS = 60;
export const WORD_START_MS = 380;

/** Where the line sits in the log, from the top. It never moves. */
export const LINE = 0.6;
/** The run-up to the first row, in log pixels. */
export const RUN_UP = 44;

/** One stretch of play. `order` lands keystrokes evenly from position a to b; `real` plays
 * solve-clock seconds a to b; `hold` stays at position a. */
export interface Phase {
  readonly u0: number;
  readonly u1: number;
  readonly kind: "order" | "real" | "hold";
  readonly a: number;
  readonly b: number;
}

export interface Leg {
  /** Play second the log leaves the previous row. */
  readonly start: number;
  /** Play second this row reaches the line. */
  readonly arrive: number;
  /** Play second the log leaves this row. */
  readonly depart: number;
  readonly phases: readonly Phase[];
}

export interface Schedule {
  readonly legs: readonly Leg[];
  /** Play seconds, start to finished board. */
  readonly total: number;
  /** The position once each row's moment has passed. */
  readonly at: readonly number[];
}

/** The words in a sentence: its runs of non-space characters. A script that sets no spaces
 * needs its own rate, with translations. */
export const wordsIn = (caption: string): number => {
  const trimmed = caption.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
};

export function buildSchedule(
  rows: readonly LogRow[],
  log: PlayLog,
  numbers: PlayNumbers = PLAY,
): Schedule {
  const ts = log.events.map((e) => e.atSeconds);
  // Routine rows share a budget: one dwell for the whole play, the budget over the count of
  // word rows, held between the minimum and the flat dwell.
  const wordRows = rows.filter((r) => r.kind === "word").length;
  const dwell = Math.max(
    Math.min(numbers.DWELL_MIN, numbers.WORD_DWELL),
    Math.min(
      numbers.WORD_DWELL,
      numbers.ROUTINE_BUDGET / Math.max(1, wordRows),
    ),
  );

  // The solve-clock time the board has reached once each row's leg is over. A word row and
  // the end row reach their own time. A pick reaches its moment, `atSeconds`, wherever its
  // row sits in the log (logRows `pickRowSeconds`): nothing below assumes the two are equal,
  // or that a pick's own keystroke is the last to land before its hold. A running maximum,
  // because a row can sit before a time the board has already reached.
  const reached: number[] = [];
  rows.forEach((row, i) => {
    const own =
      row.kind === "pick" ? Math.max(row.t, row.pick.pick.atSeconds) : row.t;
    reached.push(Math.max(own, i === 0 ? 0 : (reached[i - 1] as number)));
  });

  // Each pick's lead-in: [leadFrom[i], reached[i]]. The start is the server's. The clamp
  // below only keeps the schedule well formed should lead-ins ever arrive overlapping; the
  // server already clamps them.
  const leadFrom = new Array<number>(rows.length).fill(Infinity);
  let lastMoment = 0;
  rows.forEach((row, i) => {
    if (row.kind !== "pick") return;
    const moment = reached[i] as number;
    leadFrom[i] = Math.min(
      moment,
      Math.max(lastMoment, row.pick.pick.playFromSeconds, 0),
    );
    lastMoment = moment;
  });
  /** The next pick at or after each row. */
  const nextPick = new Array<number>(rows.length).fill(-1);
  for (let i = rows.length - 1, seen = -1; i >= 0; i--) {
    if ((rows[i] as LogRow).kind === "pick") seen = i;
    nextPick[i] = seen;
  }

  // The real stretches each row plays inside a lead-in, cut at keystrokes so dead air is known.
  interface Piece {
    r0: number;
    r1: number;
    plays: number;
    live: boolean;
  }
  const pieces: Piece[][] = rows.map(() => []);
  const leadLive = new Map<number, number>();
  rows.forEach((_, i) => {
    const prev = i === 0 ? 0 : (reached[i - 1] as number);
    const to = reached[i] as number;
    const lead = nextPick[i] as number;
    if (lead < 0) return;
    const from = Math.max(prev, leadFrom[lead] as number);
    if (from >= to) return;
    const marks = [from, ...ts.filter((t) => t > from && t < to), to];
    for (let k = 1; k < marks.length; k++) {
      const r0 = marks[k - 1] as number;
      const r1 = marks[k] as number;
      const live = r1 - r0 <= numbers.DEAD_AIR;
      (pieces[i] as Piece[]).push({
        r0,
        r1,
        plays: live ? r1 - r0 : Math.min(numbers.QUIET_RUN, r1 - r0),
        live,
      });
      if (live) leadLive.set(lead, (leadLive.get(lead) ?? 0) + (r1 - r0));
    }
  });
  // At the speed it happened up to the cap; past it a lead-in's live stretches speed up evenly.
  rows.forEach((_, i) => {
    const live = leadLive.get(nextPick[i] as number) ?? 0;
    const squeeze = live > numbers.LEAD_CAP ? numbers.LEAD_CAP / live : 1;
    for (const p of pieces[i] as Piece[]) if (p.live) p.plays *= squeeze;
  });

  const legs: Leg[] = [];
  const at: number[] = [];
  let u = 0;
  let pos = 0;
  rows.forEach((row, i) => {
    const prevT = i === 0 ? 0 : (reached[i - 1] as number);
    const moment = reached[i] as number;
    // A row's place in the log: where its moment falls, between keystrokes if need be (a vote
    // closes at no keystroke), so the clock under the line reads the moment's own time. Every
    // keystroke at or before the moment has landed by it.
    const end = Math.max(pos, log.toPosition(moment), log.landedBy(moment));
    const lead = pieces[i] as Piece[];
    const leadStart = lead[0]?.r0 ?? moment;
    const isPick = row.kind === "pick";
    const phases: Phase[] = [];
    const start = u;

    // The approach: keystrokes land in order, evenly. For a pick with no lead-in of its own
    // to play, whatever lands at its very moment waits for the row to arrive, so it is seen
    // landing under the sentence. Only keystrokes at that instant wait: a pick at no
    // keystroke (a vote) holds nothing back.
    const approachTo =
      lead.length > 0
        ? Math.max(pos, log.toPosition(leadStart))
        : isPick
          ? Math.max(pos, Math.min(end, log.landedBefore(moment)))
          : end;
    const marks = [prevT, ...ts.slice(Math.ceil(pos), log.landedBy(leadStart))];
    if (lead.length === 0) marks.push(moment);
    let quiet = false;
    for (let k = 1; k < marks.length; k++)
      if ((marks[k] as number) - (marks[k - 1] as number) >= numbers.QUIET)
        quiet = true;
    const moved = approachTo > pos + 1e-9 || leadStart > prevT + 1e-9;
    const approach = quiet
      ? Math.max(dwell, numbers.QUIET_RUN)
      : moved || lead.length === 0
        ? dwell * (moved ? 1 : 0.6)
        : // A pick row its lead-in will play under still has to travel to the line.
          isPick
          ? dwell * 0.6
          : 0;
    if (approach > 0)
      phases.push({
        u0: u,
        u1: u + approach,
        kind: "order",
        a: pos,
        b: approachTo,
      });
    u += approach;
    pos = approachTo;

    const playLead = (): void => {
      for (const p of lead) {
        phases.push({ u0: u, u1: u + p.plays, kind: "real", a: p.r0, b: p.r1 });
        u += p.plays;
      }
    };
    // A row on the way to a pick travels through the lead-in. The pick row itself arrives
    // first and plays its last stretch while it sits under the line.
    if (!isPick) playLead();
    const arrive = u;
    if (row.kind === "pick") {
      if (lead.length > 0) {
        // The row sits for half the smoothing window first, so the log is at rest when the
        // stretch starts.
        const settle = numbers.SMOOTH / 2;
        phases.push({ u0: u, u1: u + settle, kind: "hold", a: pos, b: pos });
        u += settle;
        playLead();
      }
      const stay = Math.max(
        u - arrive + numbers.TAIL,
        numbers.MIN_HOLD,
        wordsIn(row.pick.text) / numbers.READ_RATE,
      );
      phases.push({ u0: u, u1: arrive + stay, kind: "hold", a: end, b: end });
      u = arrive + stay;
    }
    pos = end;
    at.push(end);
    legs.push({ start, arrive, depart: u, phases });
  });
  return { legs, total: u, at };
}

/** The position a leg has reached by play second `u`; `after` once it is over. */
function posOn(leg: Leg, after: number, log: PlayLog, u: number): number {
  for (const p of leg.phases) {
    if (u >= p.u1) continue;
    const f = p.u1 > p.u0 ? Math.max(0, (u - p.u0) / (p.u1 - p.u0)) : 1;
    if (p.kind === "order") return p.a + (p.b - p.a) * f;
    if (p.kind === "real") return log.toPosition(p.a + (p.b - p.a) * f);
    return p.a;
  }
  return after;
}

/** The index of the leg in play at second `u`. */
function legAt(s: Schedule, u: number): number {
  let lo = 0;
  let hi = s.legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((s.legs[mid] as Leg).depart <= u) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface Sample {
  /** The row the log is travelling to, or sitting on. */
  readonly row: number;
  /** The position on the schedule's own clock. Play never paints the board from this: the
   * board is read off the drawn log (`drawnAt`). */
  readonly pos: number;
}

export function sampleSchedule(s: Schedule, log: PlayLog, u: number): Sample {
  const row = legAt(s, u);
  const leg = s.legs[row];
  const pos = leg ? posOn(leg, s.at[row] as number, log, u) : 0;
  return { row, pos };
}

/** A point this close to a row's centre, in pixels, is on it. The log's path is an average of
 * sums, so it can arrive a hair past a centre it is coming to rest on; without this the board
 * would read the next row's start for one frame and skip a lead-in about to play. */
const ON_CENTRE = 1e-6;

/** Where a point on the log falls: the row it is on the way to, and how far along. At 1 the
 * row's centre is on the line. */
export function locate(
  centres: readonly number[],
  y: number,
): { row: number; f: number } {
  let lo = 0;
  let hi = Math.max(0, centres.length - 1);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((centres[mid] as number) < y - ON_CENTRE) lo = mid + 1;
    else hi = mid;
  }
  const centre = centres[lo] ?? 0;
  const from = lo === 0 ? centre - RUN_UP : (centres[lo - 1] as number);
  const f =
    centre > from ? Math.max(0, Math.min(1, (y - from) / (centre - from))) : 1;
  return { row: lo, f };
}

/**
 * The position for a point on the log: the one answer play and a scrub share. Keystrokes land
 * as a row approaches, in the order and at the pace its leg plays them, and a word's last
 * letter lands as its centre reaches the line. With `snap`, a log within that many pixels of a
 * row's centre is at rest on it and shows the row's moment whole.
 */
export function boardAt(
  s: Schedule,
  log: PlayLog,
  centres: readonly number[],
  y: number,
  snap = 0,
): number {
  const { row, f } = locate(centres, y);
  const leg = s.legs[row];
  if (!leg) return 0;
  if (snap > 0) {
    if (Math.abs((centres[row] as number) - y) <= snap)
      return s.at[row] as number;
    if (row > 0 && Math.abs((centres[row - 1] as number) - y) <= snap)
      return s.at[row - 1] as number;
  }
  return posOn(
    leg,
    s.at[row] as number,
    log,
    leg.start + f * (leg.arrive - leg.start),
  );
}

/** The play second the log sits at, for play to start from: a row at rest starts from its
 * arrival, a log between rows from that far along the next row's travel. */
export function playSecondAt(
  s: Schedule,
  centres: readonly number[],
  y: number,
  snap = 1.5,
): number {
  let i = centres.findIndex((centre) => centre >= y - snap);
  if (i < 0) i = centres.length - 1;
  const leg = s.legs[i];
  if (!leg) return 0;
  const centre = centres[i] as number;
  if (Math.abs(centre - y) <= snap) return leg.arrive;
  const from = i === 0 ? centre - RUN_UP : (centres[i - 1] as number);
  const f = Math.max(0, Math.min(1, (y - from) / (centre - from)));
  return leg.start + f * (leg.arrive - leg.start);
}

export interface Track {
  /** Where the line sits on the log at play second `u`, in log pixels. */
  y(u: number): number;
  /** The row the log is at rest on at `u`, or -1 while it moves. */
  rest(u: number): number;
}

/**
 * The log's path through a play. The schedule's own path is straight lines with corners: a
 * row's travel, then a stop. This is that path averaged over `window` seconds centred on the
 * moment, so every change of speed is a glide and the log is never behind: at a steady speed
 * it is exactly where the schedule puts it, and it eases into a stop half the window either
 * side of the schedule's own.
 */
export function buildTrack(
  s: Schedule,
  centres: readonly number[],
  window: number = PLAY.SMOOTH,
): Track {
  const us: number[] = [0];
  const ys: number[] = [(centres[0] ?? RUN_UP) - RUN_UP];
  s.legs.forEach((leg, i) => {
    const c = centres[i] ?? (ys[ys.length - 1] as number);
    us.push(leg.arrive, leg.depart);
    ys.push(c, c);
  });
  const area: number[] = [0];
  for (let k = 1; k < us.length; k++)
    area.push(
      (area[k - 1] as number) +
        (((us[k] as number) - (us[k - 1] as number)) *
          ((ys[k] as number) + (ys[k - 1] as number))) /
          2,
    );
  const last = us.length - 1;
  /** The path's integral from 0 to `u`; the path holds its ends beyond them. */
  const integral = (u: number): number => {
    if (u <= 0) return (ys[0] as number) * u;
    if (u >= (us[last] as number))
      return (
        (area[last] as number) +
        (ys[last] as number) * (u - (us[last] as number))
      );
    let lo = 0;
    let hi = last;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((us[mid] as number) <= u) lo = mid + 1;
      else hi = mid;
    }
    const k = lo - 1;
    const du = u - (us[k] as number);
    const span = (us[k + 1] as number) - (us[k] as number);
    const slope =
      span > 0 ? ((ys[k + 1] as number) - (ys[k] as number)) / span : 0;
    return (area[k] as number) + (ys[k] as number) * du + (slope * du * du) / 2;
  };
  const h = Math.max(1e-4, window / 2);
  return {
    y: (u) => (integral(u + h) - integral(u - h)) / (2 * h),
    rest: (u) => {
      const i = legAt(s, u);
      const leg = s.legs[i];
      return leg && u >= leg.arrive + h && u <= leg.depart - h ? i : -1;
    },
  };
}

export interface Drawn {
  /** Where the line sits on the log, in log pixels. */
  readonly y: number;
  /** The position the board shows. */
  readonly pos: number;
  /** The row the log is at rest on, or -1. */
  readonly rest: number;
}

/**
 * The board for a play second, read off a place on the log. `y` is where the log is drawn,
 * which a browser may have moved to a whole pixel; `rest` is the row at rest there, or -1;
 * `corrected` says the log is not yet on its path (it sat elsewhere when play began).
 *
 * At rest the row's own leg says what the board shows: its moment, or the lead-in still
 * playing up to it. In motion it is `boardAt`, the scrub's own answer.
 */
export function boardDrawn(
  s: Schedule,
  log: PlayLog,
  centres: readonly number[],
  u: number,
  y: number,
  rest: number,
  corrected = false,
): number {
  const leg = rest >= 0 ? s.legs[rest] : undefined;
  if (leg) return posOn(leg, s.at[rest] as number, log, u);
  const pos = boardAt(s, log, centres, y);
  if (corrected) return pos;
  // A row that plays its lead-in while it rests has two boards at its centre: the one it
  // arrived with and the one it leaves with. The place alone cannot tell them apart in the
  // instant the log starts to leave, so the play second does: past the middle of its stay,
  // the board is never behind the row's moment.
  const k = legAt(s, u);
  const current = s.legs[k];
  return current !== undefined && u >= (current.arrive + current.depart) / 2
    ? Math.max(pos, s.at[k] as number)
    : pos;
}

/**
 * One position for a play second: where the log is drawn, and the board for exactly that
 * place. `offset` is a correction to the log (it sat somewhere else when play began); the
 * board follows the log as drawn, correction and all.
 */
export function drawnAt(
  s: Schedule,
  log: PlayLog,
  track: Track,
  centres: readonly number[],
  u: number,
  offset = 0,
): Drawn {
  const y = track.y(u) + offset;
  const rest = offset === 0 ? track.rest(u) : -1;
  return {
    y,
    pos: boardDrawn(s, log, centres, u, y, rest, offset !== 0),
    rest,
  };
}

/**
 * The squares lit on the board: a pure function of the row at rest under the line. A pick
 * lights its squares, a word row lights its words, and the end row and a log in motion light
 * nothing (pass `undefined` while no row is at rest). Play and a scrub both ask this, so a
 * pick's squares are lit exactly while its sentence sits on the line, its lead-in included,
 * and never while another row is there.
 */
export function litCells(row: LogRow | undefined): readonly number[] {
  if (row === undefined || row.kind === "end") return [];
  if (row.kind === "pick") return row.pick.pick.cells;
  return row.words.flatMap((word) => word.cells);
}

/** The row nearest a point on the log: the row in full ink at rest or under a finger. */
export function rowNearest(centres: readonly number[], y: number): number {
  let best = 0;
  for (let i = 1; i < centres.length; i++)
    if (
      Math.abs((centres[i] as number) - y) <
      Math.abs((centres[best] as number) - y)
    )
      best = i;
  return best;
}

/** The last row whose centre the line has reached, or -1: the row in full ink during play, so
 * a row turns to full ink on the frame its last letter lands. */
export function rowCrossed(centres: readonly number[], y: number): number {
  let best = -1;
  for (let i = 0; i < centres.length && (centres[i] as number) <= y + 1e-6; i++)
    best = i;
  return best;
}

/**
 * A tap on the board during play moves on (ENDGAME-SURFACE.md section 2.4): it ends the hold
 * under the line, or between holds jumps to the next pick's arrival. With no pick ahead it goes
 * to the end. Returns the play second to continue from.
 */
export function skipAhead(
  s: Schedule,
  rows: readonly LogRow[],
  u: number,
): number {
  const i = legAt(s, u);
  const leg = s.legs[i];
  if (!leg) return s.total;
  if ((rows[i] as LogRow | undefined)?.kind === "pick" && u >= leg.arrive)
    return leg.depart;
  for (let k = i; k < rows.length; k++)
    if ((rows[k] as LogRow).kind === "pick" && (s.legs[k] as Leg).arrive > u)
      return (s.legs[k] as Leg).arrive;
  return s.total;
}

/**
 * The row a step lands on. The steps are the pick rows and the end row, and they form a ring:
 * from the end row, forward is the first pick and back is the last; past the last pick is the
 * end row.
 */
export function stepRow(
  rows: readonly LogRow[],
  from: number,
  direction: 1 | -1,
): number {
  const stops = rows.flatMap((row, i) => (row.kind === "word" ? [] : [i]));
  if (stops.length === 0) return Math.max(0, rows.length - 1);
  if (direction === 1) {
    const next = stops.find((i) => i > from);
    return next ?? (stops[0] as number);
  }
  const before = stops.filter((i) => i < from);
  return before[before.length - 1] ?? (stops[stops.length - 1] as number);
}
