// One replay of a completed room's log for the titles (design/post-game/ENDGAME.md section 5.9),
// shared by every detector: each keystroke on the solve clock and the wall clock, what stood in its
// square before it, each square's placement, sittings, when each word was finished, and the checks
// and votes placed on the solve clock.
//
// Nothing here defines a sitting, a placement or correctness: the clock and the placements are
// `playLog`'s, so the titles and the log a device replays cannot disagree. This adds the window
// clock: the solve clock with a long seam at every sitting, so a short window can never reach
// across a break that the solve clock collapses to one instant.
//
// INV-9 by the endgame-is-pure boundary rule. INV-6: the solution and the typed letters go in, and
// only booleans about them come out.

import { SITTING_GAP_MS } from "@crossy/engine";
import type { Solution, SolveEvent } from "@crossy/engine";
import type { CheckRow, VoteRow } from "./pick-moments";
import { playLog, wordsThrough } from "./play-log";
import type { Word } from "./play-log";

/** Longer than any window a detector uses: the window clock's step at each sitting. */
const SEAM_MS = 100_000_000;

/** One keystroke. Times are whole milliseconds. */
export interface TitleKey {
  readonly i: number;
  readonly seq: number;
  /** Wall clock from the first keystroke. */
  readonly wall: number;
  /** The solve clock (playLog's). */
  readonly t: number;
  /** The window clock: the solve clock plus a seam at every sitting. */
  readonly w: number;
  readonly cell: number;
  readonly userId: string;
  /** A letter was typed; false for an erasure. */
  readonly letter: boolean;
  readonly correct: boolean;
  /** This keystroke placed its square: the first right letter it ever got. */
  readonly first: boolean;
  readonly sitting: number;
  /** What stood in the square just before: nothing, a right letter or a wrong one. */
  readonly before: "empty" | "right" | "wrong";
  /** Who typed what stood there, and when on the solve clock; null and 0 when empty. */
  readonly beforeBy: string | null;
  readonly beforeAt: number;
  /** The square's owner before this keystroke, or null when it was never placed. */
  readonly ownerBefore: string | null;
  /** After this keystroke: squares not standing right, squares holding a letter, wrong letters standing. */
  readonly toGo: number;
  readonly filled: number;
  readonly wrong: number;
}

/** An accepted check: who called it, when on the solve clock, the wrong squares standing. */
export interface TitleCheck {
  readonly caller: string;
  readonly t: number;
  readonly marked: readonly number[];
}

/** A check vote closed failed: when on the solve clock, and the wrong squares standing then. */
export interface TitleVeto {
  readonly t: number;
  readonly wrong: readonly number[];
}

export interface TitleLog {
  readonly squares: number;
  /** The clue list, across first, then by number. */
  readonly words: readonly Word[];
  readonly keys: readonly TitleKey[];
  readonly placements: readonly TitleKey[];
  readonly placementOf: ReadonlyMap<number, TitleKey>;
  /** People who placed a square, in the order of their first. */
  readonly placers: readonly string[];
  /** Each finished word and the keystroke that finished it, in that order (a row's across first). */
  readonly finished: readonly { readonly word: Word; readonly key: TitleKey }[];
  readonly finishedAt: ReadonlyMap<Word, TitleKey>;
  /** Each square's words, across first. */
  readonly through: ReadonlyMap<number, readonly Word[]>;
  readonly sittings: number;
  /** The solve clock at the last keystroke. */
  readonly lengthMs: number;
  readonly checks: readonly TitleCheck[];
  /** Votes closed failed, in the order they closed. */
  readonly vetoes: readonly TitleVeto[];
  /** Every square stood right after the last keystroke. */
  readonly complete: boolean;
}

export function titleLog(
  events: readonly SolveEvent[],
  solution: Solution,
  words: readonly Word[],
  checks: readonly CheckRow[],
  votes: readonly VoteRow[],
): TitleLog {
  const log = playLog(events, solution, words);
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  const zero = ordered[0]?.at ?? 0;
  const through = wordsThrough(words);
  const squares = solution.size;

  const standing = new Map<
    number,
    { correct: boolean; by: string; t: number }
  >();
  const owner = new Map<number, string>();
  const keys: TitleKey[] = [];
  const placements: TitleKey[] = [];
  const placementOf = new Map<number, TitleKey>();
  const placers: string[] = [];
  let right = 0;
  let wrong = 0;
  let sitting = 0;
  for (const [i, e] of ordered.entries()) {
    const prev = ordered[i - 1];
    if (prev !== undefined && e.at - prev.at >= SITTING_GAP_MS) sitting++;
    const row = log.events[i]!;
    const t = Math.round(row.atSeconds * 1000);
    const cur = standing.get(e.cell);
    if (cur !== undefined) {
      if (cur.correct) right--;
      else wrong--;
    }
    const letter = e.value !== null;
    if (letter) {
      standing.set(e.cell, { correct: row.correct, by: e.userId, t });
      if (row.correct) right++;
      else wrong++;
    } else standing.delete(e.cell);
    const key: TitleKey = {
      i,
      seq: e.seq,
      wall: e.at - zero,
      t,
      w: t + sitting * SEAM_MS,
      cell: e.cell,
      userId: e.userId,
      letter,
      correct: row.correct,
      first: row.first,
      sitting,
      before: cur === undefined ? "empty" : cur.correct ? "right" : "wrong",
      beforeBy: cur?.by ?? null,
      beforeAt: cur?.t ?? 0,
      ownerBefore: owner.get(e.cell) ?? null,
      toGo: squares - right,
      filled: standing.size,
      wrong,
    };
    if (row.first) {
      owner.set(e.cell, e.userId);
      placements.push(key);
      placementOf.set(e.cell, key);
      if (!placers.includes(e.userId)) placers.push(e.userId);
    }
    keys.push(key);
  }

  const byClue = new Map(words.map((w) => [`${w.number}${w.direction}`, w]));
  const finished: { word: Word; key: TitleKey }[] = [];
  const finishedAt = new Map<Word, TitleKey>();
  for (const row of log.rows)
    for (const c of row.clues) {
      const word = byClue.get(`${c.number}${c.direction}`);
      if (word === undefined || finishedAt.has(word)) continue;
      finished.push({ word, key: keys[row.event]! });
      finishedAt.set(word, keys[row.event]!);
    }

  // Checks and votes sit on the solve clock by seq: after the keystroke before them by their own
  // wall time, never past the keystroke after (the picker's rule, ENDGAME.md section 4).
  const before = (seq: number): number => {
    let found = -1;
    for (const k of keys) {
      if (k.seq >= seq) break;
      found = k.i;
    }
    return found;
  };
  const clockAt = (seq: number, at: number): number => {
    const i = before(seq);
    if (i < 0) return 0;
    const prev = keys[i]!;
    const t = prev.t + Math.max(0, at - zero - prev.wall);
    const next = keys[i + 1];
    return next === undefined ? t : Math.min(t, next.t);
  };
  /** The squares standing wrong just before `seq`, in square order. */
  const wrongAt = (seq: number): number[] => {
    const last = before(seq);
    const board = new Map<number, boolean>();
    for (const k of keys) {
      if (k.i > last) break;
      if (k.letter) board.set(k.cell, k.correct);
      else board.delete(k.cell);
    }
    return [...board]
      .filter(([, ok]) => !ok)
      .map(([cell]) => cell)
      .sort((a, b) => a - b);
  };
  const opened = votes.filter((v) => v.kind === "opened");
  const titleChecks: TitleCheck[] = checks.map((check) => {
    // Its vote: the passing vote that closed at the seq just before it. The proposer called it.
    const closed = votes.find(
      (v) =>
        v.kind === "closed" &&
        v.outcome === "passed" &&
        v.seq + 1 === check.seq,
    );
    const proposer =
      closed === undefined
        ? undefined
        : opened.find((v) => v.seq === closed.voteSeq)?.userId;
    return {
      caller: proposer ?? check.userId,
      t: clockAt(check.seq, check.at),
      marked: wrongAt(check.seq),
    };
  });
  const vetoes: TitleVeto[] = votes
    .filter((v) => v.kind === "closed" && v.outcome === "failed")
    .map((v) => ({ t: clockAt(v.seq, v.at), wrong: wrongAt(v.seq) }));

  const last = keys[keys.length - 1];
  return {
    squares,
    words: [...words].sort(
      (a, b) =>
        (a.direction === b.direction ? 0 : a.direction === "across" ? -1 : 1) ||
        a.number - b.number,
    ),
    keys,
    placements,
    placementOf,
    placers,
    finished,
    finishedAt,
    through,
    sittings: sitting + 1,
    lengthMs: last?.t ?? 0,
    checks: titleChecks,
    vetoes,
    complete: last !== undefined && last.toGo === 0,
  };
}
