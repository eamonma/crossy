// The picker's candidates, and version 2's way of choosing between them (design/post-game/
// ENDGAME.md section 5; vectors/endgame/picks/v2). `gather` finds every candidate of the stall,
// the holdout, the clash, the run, the decision and the break, and the opening and the finish.
// `pickMomentsV2` chooses as versions 1 and 2 did: eight slots, each taking one candidate or
// staying empty, seven picks at most. Version 3 (pick-v3.ts, `pickMoments`) chooses from the same
// candidates and adds its own kinds. Version 2 runs for its frozen vectors only: a stored room is
// never picked again.
//
// Notable means unusual for this game. Each middle slot (stall, holdout, clash, run) compares
// its candidates on one measure and fills only when its largest qualifying candidate stands
// clear of the runner-up: a different moment, CLEAR times smaller or less. The decision and the
// break take their first. The opening and the finish always fill, and are the opening and finish
// of opening-finish.ts. Then the cap, time order, and the lead-ins clamped over the final list.
//
// The owner's answers to section 11 (2026-12-12): a slot with no clear winner stays empty (1);
// CLEAR stays 1.25 (2); the holdout stays, behind its own switch (3); the decision is built as
// specified, behind its own switch, untested on real games when this was cut (4); the clash's
// runner-up is drawn only from the top's own kind (5).
//
// INV-9 by the endgame-is-pure boundary rule: it imports @crossy/engine and nothing else, and
// takes every time and person as data. INV-6: the solution and every typed letter go in; a pick
// has no field a letter could ride in (pick.ts). A wrong letter's typist is never a pick's person
// (section 6.1): the pick names who replaced it, and nobody when the typist did.

import { collapseIdle } from "@crossy/engine";
import type { Solution, SolveEvent } from "@crossy/engine";
import { toMs } from "./clock";
import type { PickerNumbers } from "./numbers";
import { finishPick, openingPick, squareWords } from "./opening-finish";
import type { Unled } from "./opening-finish";
import type {
  BreakPick,
  CheckPick,
  EndgamePick,
  FirstLetterPick,
  LastSquarePick,
  NoPlacementPick,
  PickKind,
  PickSlot,
  RunPick,
  SilencePick,
  TradedPick,
  VotePick,
  WrittenOverPick,
  WrongLetterPick,
} from "./pick";
import { playLog, wordsThrough } from "./play-log";
import type { ClueRef, PlayLog, Word } from "./play-log";

/** A `check_events` row as data: an accepted room check. `at` is epoch milliseconds. */
export interface CheckRow {
  readonly seq: number;
  readonly userId: string;
  readonly at: number;
}

/**
 * A `check_vote_events` row as data. `userId` is the proposer on `opened`, the voter on `cast`,
 * null on `closed`. `electorate` is the frozen list on `opened`. `at` is epoch milliseconds.
 */
export interface VoteRow {
  readonly seq: number;
  readonly kind: "opened" | "cast" | "closed";
  readonly userId: string | null;
  readonly approve: boolean | null;
  readonly voteSeq: number;
  readonly electorate: readonly string[] | null;
  readonly outcome: "passed" | "failed" | "cancelled" | null;
  readonly at: number;
}

/** Slot order: it breaks a tie in time (section 5.3). */
const SLOTS: readonly PickSlot[] = [
  "opening",
  "stall",
  "holdout",
  "clash",
  "run",
  "decision",
  "break",
  "finish",
];
/** Over the cap, the first of these without a stated consequence is dropped (section 5.3). */
const DROP_ORDER: readonly PickSlot[] = [
  "decision",
  "clash",
  "run",
  "holdout",
  "stall",
  "break",
];
/** The order kinds are listed in section 5.2, for a tie after measure, consequence and time. */
const KIND_ORDER: readonly PickKind[] = [
  "silence",
  "no-placement",
  "wrong-letter",
  "written-over",
  "traded",
  "run",
  "check",
  "vote",
  "break",
];

/** One keystroke, everything in whole milliseconds. `i` is its index in the play log. */
export interface Key {
  readonly i: number;
  readonly seq: number;
  /** Epoch milliseconds: the wall clock. */
  readonly wall: number;
  /** The solve clock. */
  readonly t: number;
  readonly cell: number;
  readonly userId: string;
  readonly value: string | null;
  readonly correct: boolean;
  readonly first: boolean;
}

/**
 * A candidate. `measure` is what its slot compares (middle slots); `rank` is the decision's and
 * the break's second key; `stated` is whether it states a consequence. `fromIndex` and `atIndex`
 * are the keystrokes its stretch starts and lands on (for a check or a vote, the last keystroke
 * before it). `strength` is its measure over the bar it had to reach, 1 at the bar: what version
 * 3 compares beats of different kinds on.
 */
export interface Candidate {
  readonly pick: Unled<EndgamePick>;
  readonly at: number;
  readonly from: number;
  readonly fromIndex: number;
  readonly atIndex: number;
  readonly measure: number;
  readonly rank: number;
  readonly stated: boolean;
  readonly qualifies: boolean;
  readonly strength: number;
}

/** Everything `gather` finds, for a chooser to choose from. */
export interface Gathered {
  readonly log: PlayLog;
  readonly keys: readonly Key[];
  readonly placements: readonly Key[];
  readonly wordOf: ReadonlyMap<number, ClueRef>;
  readonly lengthMs: number;
  /** The solve length for a rule that divides by it: no less than 1 second (section 4). */
  readonly solveMs: number;
  /** Stall, holdout, clash and run candidates. */
  readonly middle: readonly Candidate[];
  readonly decision: readonly Candidate[];
  readonly breaks: readonly Candidate[];
  readonly opening: Unled<FirstLetterPick> | null;
  readonly finish: Unled<LastSquarePick> | null;
  /** `q(0.5)` of every placement's run window: the run's baseline (section 5.1). */
  readonly usualWindow: number;
}

/** `q(list, p)`: the nearest-rank mark of an ascending list, 0 for an empty one (section 5.1). */
function q(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
}

/** The usual gap for a gap: `q(0.9)` of all gaps with one occurrence of it removed. */
function usualGap(sorted: readonly number[], own: number): number {
  const at = sorted.indexOf(own);
  if (at < 0) return q(sorted, 0.9);
  return q([...sorted.slice(0, at), ...sorted.slice(at + 1)], 0.9);
}

export const ascending = (values: number[]): number[] =>
  values.sort((a, b) => a - b);
export const seconds = (ms: number): number => ms / 1000;
export { q };

/**
 * The picks of a completed game, in time order (ties in slot order), each with its lead-in.
 *
 * `events` are the `cell_events` rows, `solution` the engine's, `words` the clue list: the
 * arguments of `playLog`, which this computes once and reads. `checks` and `votes` are the
 * `check_events` and `check_vote_events` rows, placed on the solve clock by `seq` (section 4).
 * `numbers` is the table of section 5.7, passed in.
 *
 * The function is total over any log. The route serves completed games only, where the
 * opening and the finish always fill.
 */
export function pickMomentsV2(
  events: readonly SolveEvent[],
  solution: Solution,
  words: readonly Word[],
  checks: readonly CheckRow[],
  votes: readonly VoteRow[],
  numbers: PickerNumbers,
): EndgamePick[] {
  const { middle, decision, breaks, opening, finish } = gather(
    events,
    solution,
    words,
    checks,
    votes,
    numbers,
  );
  return chooseV2(middle, decision, breaks, opening, finish, numbers);
}

/**
 * Every candidate of a completed game, with the play log it was read from. The arguments are
 * `pickMomentsV2`'s. Nothing here chooses: a candidate that does not qualify is kept, since a
 * runner-up may be one.
 */
export function gather(
  events: readonly SolveEvent[],
  solution: Solution,
  words: readonly Word[],
  checks: readonly CheckRow[],
  votes: readonly VoteRow[],
  numbers: PickerNumbers,
): Gathered {
  const log = playLog(events, solution, words);
  // playLog numbers keystrokes in seq order; so does this, so index i is one keystroke in both.
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  const keys: Key[] = log.events.map((e, i) => ({
    i,
    seq: ordered[i]!.seq,
    wall: ordered[i]!.at,
    t: toMs(e.atSeconds),
    cell: e.cell,
    userId: e.userId,
    value: e.value,
    correct: e.correct,
    first: e.first,
  }));
  const placements = keys.filter((k) => k.first);
  const wordOf = squareWords(words);
  const through = wordsThrough(words);
  const rowAt = new Map(log.rows.map((r) => [r.event, r.clues]));
  const grid = solution.size;
  const lengthMs = toMs(log.durationSeconds);
  /** A rule that divides by the solve length uses no less than 1 second (section 4). */
  const solveMs = Math.max(lengthMs, 1000);
  const windowMs = toMs(numbers.windowSeconds);

  /** Placements after keystroke `i` in seq, up to the window's end from its time. */
  const placedAfter = (i: number): number =>
    placements.filter((p) => p.i > i && p.t <= keys[i]!.t + windowMs).length;
  const followedOf = (i: number): number | null => {
    const n = placedAfter(i);
    return n >= numbers.consequenceMin ? n : null;
  };

  /**
   * The first keystroke after `after` at which every square of `cells` stands correct, or null.
   * The board starts as it stood at keystroke `after` (-1: empty).
   */
  const untilCorrect = (
    cells: readonly number[],
    after: number,
  ): number | null => {
    const good = new Map<number, boolean>();
    for (const k of keys) {
      if (k.i > after) break;
      if (cells.includes(k.cell)) good.set(k.cell, k.correct);
    }
    for (const k of keys) {
      if (k.i <= after) continue;
      if (!cells.includes(k.cell)) continue;
      good.set(k.cell, k.correct);
      if (cells.every((c) => good.get(c) === true)) return k.t;
    }
    return null;
  };

  const middle: Candidate[] = [];
  const decision: Candidate[] = [];
  const breaks: Candidate[] = [];

  // ---- The stall (section 5.2): silence and no-placement.
  const gapsMs = ascending(keys.slice(1).map((k, n) => k.t - keys[n]!.t));
  for (const k of keys.slice(1)) {
    const gap = k.t - keys[k.i - 1]!.t;
    if (gap < toMs(numbers.stall.gapFloorSeconds)) continue;
    const clue = wordOf.get(k.cell);
    if (clue === undefined) continue;
    const followed = followedOf(k.i);
    const pick: Unled<SilencePick> = {
      slot: "stall",
      kind: "silence",
      atSeconds: seconds(k.t),
      fromSeconds: seconds(k.t - gap),
      cells: [k.cell],
      gapSeconds: seconds(gap),
      userId: k.userId,
      erased: k.value === null,
      clue,
      followed,
    };
    middle.push(
      stall(pick, gap, usualGap(gapsMs, gap), followed, k.i - 1, k.i),
    );
  }
  const placedGapsMs = ascending(
    placements.slice(1).map((p, n) => p.t - placements[n]!.t),
  );
  placements.slice(1).forEach((p, n) => {
    const before = placements[n]!;
    const gap = p.t - before.t;
    if (gap < toMs(numbers.stall.gapFloorSeconds)) return;
    const typed = keys.filter(
      (k) => k.i > before.i && k.i < p.i && k.value !== null,
    ).length;
    if (typed < numbers.stall.droughtMinLetters) return;
    const clue = wordOf.get(p.cell);
    if (clue === undefined) return;
    const followed = followedOf(p.i);
    const pick: Unled<NoPlacementPick> = {
      slot: "stall",
      kind: "no-placement",
      atSeconds: seconds(p.t),
      fromSeconds: seconds(before.t),
      cells: [p.cell],
      gapSeconds: seconds(gap),
      typed,
      userId: p.userId,
      clue,
      followed,
    };
    middle.push(
      stall(pick, gap, usualGap(placedGapsMs, gap), followed, before.i, p.i),
    );
  });
  function stall(
    pick: Unled<SilencePick | NoPlacementPick>,
    gap: number,
    usual: number,
    followed: number | null,
    fromIndex: number,
    atIndex: number,
  ): Candidate {
    const bar = Math.max(
      numbers.stall.gapRatio * usual,
      numbers.stall.gapShare * solveMs,
    );
    return {
      pick,
      at: toMs(pick.atSeconds),
      from: toMs(pick.fromSeconds),
      fromIndex,
      atIndex,
      measure: gap / solveMs,
      rank: 0,
      stated: followed !== null,
      strength: bar > 0 ? gap / bar : 0,
      // A candidate measured against a baseline of 0 does not qualify (section 5.1).
      qualifies:
        usual > 0 &&
        gap >= numbers.stall.gapRatio * usual &&
        gap >= numbers.stall.gapShare * solveMs,
    };
  }

  // ---- The holdout (wrong-letter) and the clash's written-over: one walk over the board.
  const standing = new Map<number, Key>(); // a square's standing letter: never an erasure
  const owner = new Map<number, string>();
  let go: { userId: string; keys: Key[] } | null = null;
  const closeGo = (): void => {
    if (go !== null && go.keys.length >= numbers.clash.overwriteMin) {
      const first = go.keys[0]!;
      const last = go.keys[go.keys.length - 1]!;
      const cells = [...new Set(go.keys.map((k) => k.cell))];
      const owners = new Set(cells.map((c) => owner.get(c)));
      const restoredAt = untilCorrect(cells, last.i) ?? lengthMs;
      const restored = Math.max(0, restoredAt - last.t);
      const pick: Unled<WrittenOverPick> = {
        slot: "clash",
        kind: "written-over",
        atSeconds: seconds(last.t),
        fromSeconds: seconds(first.t),
        cells,
        userId: go.userId,
        count: cells.length,
        ownerId: owners.size === 1 ? ([...owners][0] ?? null) : null,
        restoredSeconds: seconds(restored),
        stayedWrong: restored >= toMs(numbers.clash.restoreFloorSeconds),
      };
      middle.push({
        pick,
        at: last.t,
        from: first.t,
        fromIndex: first.i,
        atIndex: last.i,
        measure: go.keys.length,
        rank: 0,
        stated: true,
        qualifies: true,
        strength: 1,
      });
    }
    go = null;
  };
  for (const k of keys) {
    const cur = standing.get(k.cell);

    // A wrong letter replaced or erased.
    if (numbers.holdout.on && cur !== undefined && !cur.correct) {
      const stood = k.t - cur.t;
      const clue = wordOf.get(k.cell);
      if (
        stood >= toMs(numbers.holdout.wrongFloorSeconds) &&
        clue !== undefined
      ) {
        middle.push(wrongLetter(cur, k, stood, clue));
      }
    }

    // A finished square written over by someone other than its owner. A rebus's first letter
    // standing before anybody has entered the whole answer has no owner yet, so it is not one.
    if (
      cur !== undefined &&
      cur.correct &&
      !k.correct &&
      owner.has(k.cell) &&
      owner.get(k.cell) !== k.userId
    ) {
      const last = go?.keys[go.keys.length - 1];
      if (
        go === null ||
        go.userId !== k.userId ||
        last === undefined ||
        k.t - last.t > toMs(numbers.clash.overwriteJoinSeconds)
      ) {
        closeGo();
        go = { userId: k.userId, keys: [] };
      }
      go!.keys.push(k);
    }

    if (k.first) owner.set(k.cell, k.userId);
    if (k.value === null) standing.delete(k.cell);
    else standing.set(k.cell, k);
  }
  closeGo();

  function wrongLetter(
    wrong: Key,
    fix: Key,
    stood: number,
    clue: ClueRef,
  ): Candidate {
    const mine = through.get(fix.cell) ?? [];
    const others = new Set(mine.flatMap((w) => [...w.cells]));
    others.delete(fix.cell);
    // Letters typed in the words through it while it stood, after its typist's own run.
    const after = wrong.t + toMs(numbers.holdout.passAfterSeconds);
    const passes = keys.filter(
      (k) =>
        k.i > wrong.i &&
        k.i < fix.i &&
        k.t > after &&
        k.t < fix.t &&
        k.value !== null &&
        others.has(k.cell),
    ).length;
    const wordsFinished = finishedFrom(fix.i, (clueRef) =>
      mine.some((w) => same(w, clueRef)),
    );
    const pick: Unled<WrongLetterPick> = {
      slot: "holdout",
      kind: "wrong-letter",
      atSeconds: seconds(fix.t),
      fromSeconds: seconds(wrong.t),
      cells: [fix.cell],
      stoodSeconds: seconds(stood),
      // Never the typist: nobody, when the typist fixed it (section 6.1).
      userId: fix.userId === wrong.userId ? null : fix.userId,
      erased: fix.value === null,
      clue,
      passes,
      wordsFinished,
    };
    return {
      pick,
      at: fix.t,
      from: wrong.t,
      fromIndex: wrong.i,
      atIndex: fix.i,
      measure: passes,
      rank: 0,
      stated: wordsFinished > 0,
      strength:
        numbers.holdout.passesMin > 0 ? passes / numbers.holdout.passesMin : 0,
      qualifies:
        stood >= numbers.holdout.wrongShare * solveMs &&
        passes >= numbers.holdout.passesMin,
    };
  }
  /** Words finished from keystroke `i`, through the window from its time, that `counts`. */
  function finishedFrom(i: number, counts: (clue: ClueRef) => boolean): number {
    let n = 0;
    for (const row of log.rows) {
      if (row.event < i) continue;
      if (keys[row.event]!.t > keys[i]!.t + windowMs) break;
      n += row.clues.filter(counts).length;
    }
    return n;
  }

  // ---- The clash's traded: per square, the longest stretch alternating between two people.
  const letters = keys.filter((k) => k.value !== null);
  const written = new Set(letters.map((k) => k.cell));
  const writesPerSquare = written.size > 0 ? letters.length / written.size : 0;
  for (const cell of ascending([...written])) {
    let stretch: Key[] = [];
    let best: Key[] = [];
    for (const k of letters) {
      if (k.cell !== cell) continue;
      const prev = stretch[stretch.length - 1];
      const before = stretch[stretch.length - 2];
      if (prev === undefined || prev.userId === k.userId) stretch = [k];
      else if (before === undefined || before.userId === k.userId)
        stretch.push(k);
      else stretch = [prev, k];
      if (stretch.length > best.length) best = [...stretch];
    }
    const switches = best.length - 1;
    if (switches < numbers.clash.tradeMin) continue;
    const clue = wordOf.get(cell);
    if (clue === undefined) continue;
    const first = best[0]!;
    const last = best[best.length - 1]!;
    const pick: Unled<TradedPick> = {
      slot: "clash",
      kind: "traded",
      atSeconds: seconds(last.t),
      fromSeconds: seconds(first.t),
      cells: [cell],
      userIds: [first.userId, best[1]!.userId],
      count: switches,
      clue,
    };
    middle.push({
      pick,
      at: last.t,
      from: first.t,
      fromIndex: first.i,
      atIndex: last.i,
      measure: switches,
      rank: 0,
      stated: false,
      strength: 1,
      qualifies:
        writesPerSquare > 0 &&
        switches >= numbers.clash.rewriteRatio * writesPerSquare,
    });
  }

  // ---- The run.
  const runMs = toMs(numbers.run.windowSeconds);
  const people = [...new Set(placements.map((p) => p.userId))];
  const windows: number[] = [];
  for (const person of people) {
    const mine = placements.filter((p) => p.userId === person);
    mine.forEach((p, n) => {
      windows.push(mine.slice(n).filter((o) => o.t - p.t <= runMs).length);
    });
  }
  const usualWindow = q(ascending(windows), 0.5);
  for (const person of people) {
    let mine = placements.filter((p) => p.userId === person);
    for (;;) {
      // The window holding the most of this person's placements; the earliest wins a tie.
      let best: Key[] = [];
      let lo = 0;
      for (let hi = 0; hi < mine.length; hi++) {
        while (mine[hi]!.t - mine[lo]!.t > runMs) lo++;
        if (hi - lo + 1 > best.length) best = mine.slice(lo, hi + 1);
      }
      if (best.length < numbers.run.floor) break;
      const first = best[0]!;
      const last = best[best.length - 1]!;
      const taken = new Set(best.map((p) => p.i));
      // The words finished by one of the run's own placements.
      const wordsFinished = best.reduce(
        (n, p) => n + (rowAt.get(p.i)?.length ?? 0),
        0,
      );
      const pick: Unled<RunPick> = {
        slot: "run",
        kind: "run",
        atSeconds: seconds(last.t),
        fromSeconds: seconds(first.t),
        cells: best.map((p) => p.cell),
        userId: person,
        count: best.length,
        wordsFinished,
      };
      const runBar = Math.max(
        numbers.run.ratio * usualWindow,
        numbers.run.share * grid,
        numbers.run.floor,
      );
      middle.push({
        pick,
        at: last.t,
        from: first.t,
        fromIndex: first.i,
        atIndex: last.i,
        measure: usualWindow > 0 ? best.length / usualWindow : 0,
        rank: 0,
        stated: wordsFinished > 0,
        strength: runBar > 0 ? best.length / runBar : 0,
        qualifies:
          usualWindow > 0 &&
          best.length >= numbers.run.ratio * usualWindow &&
          best.length >= numbers.run.share * grid,
      });
      mine = mine.filter((p) => !taken.has(p.i));
    }
  }

  // ---- The decision: checks and votes, on the solve clock by seq (section 4).
  /** The last keystroke before `seq`, or -1. */
  const before = (seq: number): number => {
    let found = -1;
    for (const k of keys) {
      if (k.seq >= seq) break;
      found = k.i;
    }
    return found;
  };
  const clockAt = (seq: number, wall: number): number => {
    const i = before(seq);
    if (i < 0) return 0;
    const prev = keys[i]!;
    const t = prev.t + Math.max(0, wall - prev.wall);
    const next = keys[i + 1];
    return next === undefined ? t : Math.min(t, next.t);
  };
  if (numbers.decision.on) {
    interface Vote {
      readonly opened: VoteRow;
      readonly closed: VoteRow;
      readonly approvals: number;
      readonly electorate: number;
    }
    const assembled: Vote[] = [];
    for (const opened of votes) {
      if (opened.kind !== "opened" || opened.userId === null) continue;
      const rows = votes.filter((v) => v.voteSeq === opened.seq);
      const closed = rows.find((v) => v.kind === "closed");
      if (closed === undefined) continue;
      assembled.push({
        opened,
        closed,
        // Opening a vote is the proposer's approval (PROTOCOL.md section 10).
        approvals:
          1 +
          rows.filter((v) => v.kind === "cast" && v.approve === true).length,
        electorate: opened.electorate?.length ?? 0,
      });
    }
    for (const v of assembled) {
      if (v.closed.outcome !== "failed" && v.closed.outcome !== "cancelled")
        continue;
      const from = clockAt(v.opened.seq, v.opened.at);
      const at = clockAt(v.closed.seq, v.closed.at);
      const pick: Unled<VotePick> = {
        slot: "decision",
        kind: "vote",
        atSeconds: seconds(at),
        fromSeconds: seconds(from),
        cells: [],
        userId: v.opened.userId!,
        calledSeconds: seconds(from),
        approvals: v.approvals,
        electorate: v.electorate,
        outcome: v.closed.outcome,
      };
      decision.push({
        pick,
        at,
        from,
        fromIndex: Math.max(0, before(v.opened.seq)),
        atIndex: Math.max(0, before(v.closed.seq)),
        measure: 0,
        rank: 0,
        stated: false,
        qualifies: true,
        strength: 1,
      });
    }
    for (const check of checks) {
      // Its vote: the passing vote that closed at the seq just before it.
      const vote = assembled.find(
        (v) => v.closed.outcome === "passed" && v.closed.seq + 1 === check.seq,
      );
      const at = clockAt(check.seq, check.at);
      const from =
        vote === undefined ? at : clockAt(vote.opened.seq, vote.opened.at);
      const last = before(check.seq);
      // The squares whose standing letter was wrong when it ran.
      const board = new Map<number, Key>();
      for (const k of keys) {
        if (k.i > last) break;
        if (k.value === null) board.delete(k.cell);
        else board.set(k.cell, k);
      }
      const marked = ascending(
        [...board.values()].filter((k) => !k.correct).map((k) => k.cell),
      );
      const cleared =
        marked.length === 0
          ? 0
          : Math.max(0, (untilCorrect(marked, last) ?? lengthMs) - at);
      const pick: Unled<CheckPick> = {
        slot: "decision",
        kind: "check",
        atSeconds: seconds(at),
        fromSeconds: seconds(from),
        cells: marked,
        userId: vote === undefined ? check.userId : vote.opened.userId!,
        vote:
          vote === undefined
            ? null
            : { approvals: vote.approvals, electorate: vote.electorate },
        marked: marked.length,
        clearedSeconds: seconds(cleared),
      };
      decision.push({
        pick,
        at,
        from,
        fromIndex: Math.max(0, last),
        atIndex: Math.max(0, last),
        measure: 0,
        rank: 1 + marked.length,
        stated: marked.length > 0,
        qualifies: true,
        strength: 1,
      });
    }
  }

  // ---- The break: each sitting seam, the engine's own (collapseIdle collapses exactly these).
  const active = collapseIdle(ordered);
  let sitting = 1;
  for (const k of keys.slice(1)) {
    const wallGap = k.wall - keys[k.i - 1]!.wall;
    const activeGap = active[k.i]!.at - active[k.i - 1]!.at;
    if (wallGap - activeGap <= 0) continue;
    sitting += 1;
    // Counted by seq, not by time: the seam is zero on the solve clock, so the old sitting's
    // last keystroke shares its instant (section 5.2).
    const followed = followedOf(k.i);
    const pick: Unled<BreakPick> = {
      slot: "break",
      kind: "break",
      atSeconds: seconds(k.t),
      fromSeconds: seconds(k.t),
      cells: [k.cell],
      gapSeconds: seconds(wallGap),
      userId: k.userId,
      sitting,
      followed,
    };
    breaks.push({
      pick,
      at: k.t,
      from: k.t,
      fromIndex: k.i,
      atIndex: k.i,
      measure: 0,
      rank: wallGap,
      stated: followed !== null,
      qualifies: true,
      strength: 1,
    });
  }

  return {
    log,
    keys,
    placements,
    wordOf,
    lengthMs,
    solveMs,
    middle,
    decision,
    breaks,
    opening: openingPick(log, wordOf),
    finish: finishPick(log, wordOf),
    usualWindow,
  };
}

/** Version 2's choosing (section 5.3), the cap, the order and the lead-ins. */
function chooseV2(
  middle: readonly Candidate[],
  decision: readonly Candidate[],
  breaks: readonly Candidate[],
  opening: Unled<FirstLetterPick> | null,
  finish: Unled<LastSquarePick> | null,
  numbers: PickerNumbers,
): EndgamePick[] {
  // ---- Choosing (section 5.3).
  const chosen = new Map<PickSlot, Candidate>();
  for (const slot of ["stall", "holdout", "clash", "run"] as const) {
    const mine = middle.filter((c) => c.pick.slot === slot);
    const top = mine.filter((c) => c.qualifies).sort(middleOrder)[0];
    if (top === undefined) continue;
    // The runner-up: the largest other candidate, qualified or not, that is a different moment.
    // In the clash slot only the top's own kind: keystrokes and switches are not one unit
    // (open question 5).
    const runner = mine
      .filter(
        (c) =>
          c !== top &&
          (slot !== "clash" || c.pick.kind === top.pick.kind) &&
          Math.abs(c.at - top.at) > toMs(numbers.apartSeconds) &&
          !c.pick.cells.some((cell) => top.pick.cells.includes(cell)),
      )
      .sort((a, b) => b.measure - a.measure)[0];
    if (runner !== undefined && top.measure < numbers.clear * runner.measure)
      continue;
    chosen.set(slot, top);
  }
  const firstDecision = [...decision].sort(firstOrder)[0];
  if (firstDecision !== undefined) chosen.set("decision", firstDecision);
  const firstBreak = [...breaks].sort(firstOrder)[0];
  if (firstBreak !== undefined) chosen.set("break", firstBreak);

  // The cap. The opening and the finish are never dropped.
  const ends = (opening === null ? 0 : 1) + (finish === null ? 0 : 1);
  while (chosen.size + ends > numbers.maxPicks) {
    const present = DROP_ORDER.filter((slot) => chosen.has(slot));
    if (present.length === 0) break;
    chosen.delete(
      present.find((slot) => !chosen.get(slot)!.stated) ?? present[0]!,
    );
  }

  // Time order, ties in slot order, then the lead-ins clamped over the final list (5.4).
  const unled: Unled<EndgamePick>[] = [
    ...(opening === null ? [] : [opening]),
    ...[...chosen.values()].map((c) => c.pick),
    ...(finish === null ? [] : [finish]),
  ].sort(
    (a, b) =>
      toMs(a.atSeconds) - toMs(b.atSeconds) ||
      SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot),
  );
  return leadIns(unled, numbers);
}

/**
 * The lead-ins (section 5.4), over a final list in time order: a silence's at its own time, a
 * stretch of typing's RUN_IN before it starts, any other LEAD before it lands; then no earlier
 * than the previous pick's time, no earlier than 0 and no later than the pick.
 */
export function leadIns(
  unled: readonly Unled<EndgamePick>[],
  numbers: Pick<PickerNumbers, "leadSeconds" | "runInSeconds">,
): EndgamePick[] {
  const leadMs = toMs(numbers.leadSeconds);
  const runInMs = toMs(numbers.runInSeconds);
  let previous = 0;
  return unled.map((pick) => {
    const at = toMs(pick.atSeconds);
    const start =
      pick.kind === "silence"
        ? at
        : pick.kind === "run" ||
            pick.kind === "written-over" ||
            pick.kind === "surge"
          ? toMs(pick.fromSeconds) - runInMs
          : at - leadMs;
    const playFrom = Math.min(at, Math.max(start, previous, 0));
    previous = at;
    return { ...pick, playFromSeconds: seconds(playFrom) } as EndgamePick;
  });
}

/** Order within a middle slot: measure, a stated consequence, earlier, kind, lower square. */
export function middleOrder(a: Candidate, b: Candidate): number {
  return (
    b.measure - a.measure ||
    Number(b.stated) - Number(a.stated) ||
    a.at - b.at ||
    tail(a, b)
  );
}

/** The decision's and the break's first: a stated consequence, the larger rank, earlier. */
export function firstOrder(a: Candidate, b: Candidate): number {
  return (
    Number(b.stated) - Number(a.stated) ||
    b.rank - a.rank ||
    a.at - b.at ||
    tail(a, b)
  );
}

/** The last two steps of every order: the kind listed first, then the lower first square. */
function tail(a: Candidate, b: Candidate): number {
  return (
    KIND_ORDER.indexOf(a.pick.kind) - KIND_ORDER.indexOf(b.pick.kind) ||
    (a.pick.cells[0] ?? -1) - (b.pick.cells[0] ?? -1)
  );
}

function same(word: Word, clue: ClueRef): boolean {
  return word.number === clue.number && word.direction === clue.direction;
}
