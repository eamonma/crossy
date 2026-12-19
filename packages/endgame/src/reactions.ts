// The room's recorded reactions on the replay's clock (PROTOCOL.md sections 9 and 12;
// DESIGN.md D34; vectors/reactions/replay.json). The `reactions` of
// GET /games/{id}/keystrokes: each record the session wrote, placed after the keystroke the
// game had applied when it was made, and its time offset into the gap before the next.
//
// The clock is the play log's (`solveClockMs` over the engine's `collapseIdle`), so a reaction
// and a keystroke are on one axis and a device plays them off one clock. A reaction is never
// before the keystroke it follows and never past the next one; a gap the sittings rule
// collapses (D29) holds every reaction in it at the seam. After the last keystroke is the
// curtain call: its silences are kept up to CURTAIN_GAP_MS and cut to it past that, so the
// room's applause plays back as one run however long the room lingered.
//
// INV-9 by the endgame-is-pure boundary rule: timestamps and user ids arrive as data. INV-6:
// a reaction is a user id, an emoji, a square, a count and a time; the keystrokes are read
// for their `seq` and `at` only.

import { collapseIdle } from "@crossy/engine";
import type { SolveEvent } from "@crossy/engine";
import { solveClockMs } from "./play-log";

/** The longest silence the curtain call keeps, in milliseconds (PROTOCOL.md section 12). */
export const CURTAIN_GAP_MS = 2000;

/** One `reaction_events` row as data, `at` in epoch milliseconds. `id` only breaks ties. */
export interface ReactionRecord {
  readonly id: number;
  readonly afterSeq: number;
  readonly at: number;
  readonly userId: string;
  readonly emoji: string;
  readonly cell: number;
  readonly count: number;
}

/** One entry of the keystrokes body's `reactions` (PROTOCOL.md section 12), exactly. */
export interface ReplayReaction {
  /** The index in `events` of the keystroke it follows; -1 before the first. */
  readonly afterEvent: number;
  /** Its place on the solve clock, unrounded seconds. */
  readonly atSeconds: number;
  readonly userId: string;
  readonly emoji: string;
  readonly cell: number;
  readonly count: number;
}

/**
 * Project a game's reaction records onto its replay's clock, in playing order: `afterEvent`,
 * then `atSeconds`, then the record's `at`, then `id`.
 *
 * `events` are the game's `cell_events` rows as data, in any order; `records` its
 * `reaction_events` rows, in any order. Neither is mutated.
 */
export function replayReactions(
  events: readonly SolveEvent[],
  records: readonly ReactionRecord[],
): ReplayReaction[] {
  const active = collapseIdle(events);
  const clock = solveClockMs(active);
  // The raw keystrokes in the same seq order: collapseIdle keeps `seq` and moves only `at`.
  const raw = [...events].sort((a, b) => a.seq - b.seq);
  const last = active.length - 1;

  // Each record's keystroke: the last whose seq is at most its afterSeq.
  const placed = [...records]
    .sort((a, b) => a.at - b.at || a.id - b.id)
    .map((record) => ({ record, after: lastAtOrBefore(raw, record.afterSeq) }));

  // The curtain call's running clock, from the end, in at order.
  let curtainMs = clock[last] ?? 0;
  let curtainPrevAt = raw[last]?.at ?? 0;

  const out = placed.map(({ record, after }) => {
    let ms: number;
    if (after < 0) {
      ms = 0;
    } else if (after === last) {
      curtainMs += Math.min(
        Math.max(record.at - curtainPrevAt, 0),
        CURTAIN_GAP_MS,
      );
      curtainPrevAt = Math.max(curtainPrevAt, record.at);
      ms = curtainMs;
    } else if (isSeam(raw, active, after)) {
      ms = clock[after]!;
    } else {
      const offset = Math.max(record.at - raw[after]!.at, 0);
      ms = Math.min(clock[after]! + offset, clock[after + 1]!);
    }
    return {
      order: record,
      reaction: {
        afterEvent: after,
        atSeconds: ms / 1000,
        userId: record.userId,
        emoji: record.emoji,
        cell: record.cell,
        count: record.count,
      },
    };
  });

  return out
    .sort(
      (a, b) =>
        a.reaction.afterEvent - b.reaction.afterEvent ||
        a.reaction.atSeconds - b.reaction.atSeconds ||
        a.order.at - b.order.at ||
        a.order.id - b.order.id,
    )
    .map((entry) => entry.reaction);
}

/** The index of the last keystroke (in seq order) whose seq is at most `seq`, or -1. */
function lastAtOrBefore(raw: readonly SolveEvent[], seq: number): number {
  let lo = 0;
  let hi = raw.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (raw[mid]!.seq <= seq) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/**
 * Whether the gap after keystroke `k` is a seam: one the sittings rule collapsed. Read off
 * `collapseIdle`'s own output, the shift it applied growing across the gap, so this file never
 * restates the threshold and the partition keeps its one definition (D29).
 */
function isSeam(
  raw: readonly SolveEvent[],
  active: readonly SolveEvent[],
  k: number,
): boolean {
  const shiftBefore = raw[k]!.at - active[k]!.at;
  const shiftAfter = raw[k + 1]!.at - active[k + 1]!.at;
  return shiftAfter > shiftBefore;
}
