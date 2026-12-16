// The picker, version 3 (design/post-game/ENDGAME.md section 5.8; vectors/endgame/picks/v3).
// Two tiers. A few full moments keep a caption of their own; one-line beats say what else
// happened and never stop or slow the play. How many a play holds is set by its length.
//
// The steps, in order:
//
// 1. The fixed three always fire: the first letter and ten to go as beats, the finish as a full
//    moment (with its two variants, two hands at the end and full but not done).
// 2. Full moments, one per kind, in the order many hands, surge (or run), quiet then, wiped and
//    back, the check, the break. A kind's top must qualify and stand clear of its runner-up
//    (CLEAR, today's rule). It takes a full place when one is left (FULL_PLACES by the grid; the
//    break is extra), when the trouble group has room (TROUBLE_MAX), and when it fits: outside
//    the end zone, SPACING from every moment and twice that from another full one, and never
//    beside a moment of its own kind.
// 3. Beats fill what is left of the budget: every qualifying candidate that took no full place,
//    and the beat-only kinds. Strongest over its own bar first (a tie goes to family order, then
//    the earlier), so over budget the weakest are the ones not told. BEATS_PER_KIND each; one halfway, one everyone in, one ten to go.
// 4. Time order, ties in slot order, and the lead-ins clamped over the final list (5.4).
//
// The fixed three and the full moments stand even past the budget: a full moment is never
// dropped for a beat, and nothing drops the fixed three.
//
// INV-9 by the endgame-is-pure boundary rule. INV-6: no pick has a field a letter could ride in
// (pick.ts). A wrong letter's typist is never a pick's person (section 6.1).

import type { Solution, SolveEvent } from "@crossy/engine";
import { toMs } from "./clock";
import type { PickerNumbers } from "./numbers";
import type { Unled } from "./opening-finish";
import {
  ascending,
  firstOrder,
  gather,
  leadIns,
  middleOrder,
  q,
  seconds,
} from "./pick-moments";
import type { Candidate, CheckRow, Key, VoteRow } from "./pick-moments";
import type {
  EndgamePick,
  EveryoneInPick,
  FullNotDonePick,
  HalfwayPick,
  LongOnePick,
  ManyHandsPick,
  PickKind,
  PickSlot,
  PickTier,
  SurgePick,
  TenToGoPick,
  TwoAtOncePick,
  TwoHandsPick,
  WrittenOverPick,
} from "./pick";
import type { Word } from "./play-log";

/** Slot order: it breaks a tie in time. */
const SLOTS: readonly PickSlot[] = [
  "opening",
  "everyone",
  "stall",
  "holdout",
  "clash",
  "run",
  "hands",
  "double",
  "long",
  "halfway",
  "togo",
  "decision",
  "break",
  "finish",
];

/** A moment's kind for the caps and for "never twice in a row": a full kind and its forms. */
type Family =
  | "opening"
  | "everyone"
  | "quiet"
  | "wrong"
  | "wiped"
  | "surge"
  | "hands"
  | "double"
  | "long"
  | "halfway"
  | "togo"
  | "check"
  | "break"
  | "finish"
  | "traded";

const FAMILY: Record<PickKind, Family> = {
  "first-letter": "opening",
  "first-square": "opening",
  "everyone-in": "everyone",
  silence: "quiet",
  "no-placement": "quiet",
  "wrong-letter": "wrong",
  "written-over": "wiped",
  traded: "traded",
  surge: "surge",
  run: "surge",
  "many-hands": "hands",
  "two-at-once": "double",
  "long-one": "long",
  halfway: "halfway",
  "ten-to-go": "togo",
  check: "check",
  vote: "check",
  break: "break",
  "last-square": "finish",
  "full-not-done": "finish",
  "two-hands": "finish",
};

/** Beats of one kind are taken in this order on a tie in strength and time. */
const FAMILY_ORDER: readonly Family[] = [
  "opening",
  "everyone",
  "hands",
  "surge",
  "quiet",
  "wiped",
  "check",
  "break",
  "wrong",
  "double",
  "long",
  "halfway",
  "togo",
  "finish",
  "traded",
];

/** Kinds told while they happen: as a full moment their stretch is theirs for spacing. */
const STRETCHES = new Set<PickKind>([
  "silence",
  "no-placement",
  "run",
  "surge",
  "written-over",
]);

/** The group whose full moments TROUBLE_MAX caps. */
const TROUBLE = new Set<Family>(["wiped", "check"]);

/** Kinds with one beat at most. */
const ONE_BEAT = new Set<Family>(["halfway", "everyone", "togo"]);

/** A chosen moment, with the keystrokes it holds. */
interface Placed {
  readonly pick: Unled<EndgamePick>;
  readonly tier: PickTier;
  readonly family: Family;
  readonly lo: number;
  readonly hi: number;
}

/** A beat-only or fixed candidate: a pick, its keystroke, and its strength. */
const instant = <P extends Unled<EndgamePick>>(
  pick: P,
  at: Key,
  strength: number,
): Candidate => ({
  pick,
  at: at.t,
  from: at.t,
  fromIndex: at.i,
  atIndex: at.i,
  measure: 0,
  rank: 0,
  stated: false,
  qualifies: true,
  strength,
});

/**
 * Version 3's picks of a completed game, in time order (ties in slot order), each with its tier
 * and its lead-in. The arguments are version 2's (`pickMomentsV2`); the numbers are read from
 * the whole table of section 5.7.
 */
export function pickMoments(
  events: readonly SolveEvent[],
  solution: Solution,
  words: readonly Word[],
  checks: readonly CheckRow[],
  votes: readonly VoteRow[],
  numbers: PickerNumbers,
): EndgamePick[] {
  const g = gather(events, solution, words, checks, votes, numbers);
  const { log, keys, placements } = g;
  const count = keys.length;
  const grid = solution.size;
  const apartMs = toMs(numbers.apartSeconds);

  // ---- The budget, the end zone and the spacing, from the play's length.
  const play = Math.min(
    Math.max(count / numbers.budget.keyRate, numbers.budget.playFloor),
    numbers.budget.playCeil,
  );
  const budget = Math.min(
    Math.max(
      Math.floor(play / numbers.budget.secondsPer),
      numbers.budget.least,
    ),
    numbers.budget.most,
  );
  const endKeys = Math.max(
    numbers.endZone.keys,
    play > 0 ? Math.ceil((numbers.endZone.playSeconds * count) / play) : 0,
  );
  const zone = count - endKeys;
  const base = Math.max(
    numbers.spacing.keys,
    Math.ceil(numbers.spacing.share * count),
  );
  const fullGap = base * numbers.spacing.fullTimes;
  const fullPlaces =
    grid <= numbers.full.miniSquares
      ? numbers.full.mini
      : grid <= numbers.full.midiSquares
        ? numbers.full.midi
        : numbers.full.daily;

  const people = new Set(placements.map((p) => p.userId));
  const byClue = new Map(words.map((w) => [`${w.number}${w.direction}`, w]));
  const wordFor = (clue: { number: number; direction: string }): Word =>
    byClue.get(`${clue.number}${clue.direction}`)!;
  const placementOf = new Map(placements.map((p) => [p.cell, p]));

  // ---- Wiped and back: a written-over go measured in squares, right again under RESTORE_FLOOR.
  const wiped: Candidate[] = g.middle
    .filter((c) => c.pick.kind === "written-over")
    .map((c) => {
      const pick = c.pick as Unled<WrittenOverPick>;
      return {
        ...c,
        measure: pick.count,
        qualifies: pick.count >= numbers.wiped.min && !pick.stayedWrong,
        strength: numbers.wiped.min > 0 ? pick.count / numbers.wiped.min : 0,
      };
    });
  const stalls = g.middle.filter((c) => c.pick.slot === "stall");
  const runs = g.middle.filter((c) => c.pick.kind === "run");
  const wrongs = g.middle.filter((c) => c.pick.kind === "wrong-letter");

  // ---- The surge: the room's densest SURGE_WINDOW, then the next without its placements.
  const surgeMs = toMs(numbers.surge.windowSeconds);
  const roomWindows = placements.map(
    (p, n) => placements.slice(n).filter((o) => o.t - p.t <= surgeMs).length,
  );
  const middleWindow = q(ascending(roomWindows), 0.5);
  const surgeBar = Math.max(
    numbers.surge.floor,
    numbers.surge.share * grid,
    numbers.surge.ratio * middleWindow,
  );
  const surges: Candidate[] = [];
  let pool = [...placements];
  for (;;) {
    let best: Key[] = [];
    let lo = 0;
    for (let hi = 0; hi < pool.length; hi++) {
      while (pool[hi]!.t - pool[lo]!.t > surgeMs) lo++;
      if (hi - lo + 1 > best.length) best = pool.slice(lo, hi + 1);
    }
    if (best.length === 0 || best.length < numbers.surge.floor) break;
    const first = best[0]!;
    const last = best[best.length - 1]!;
    const tally = new Map<string, { n: number; first: number }>();
    for (const p of best) {
      const t = tally.get(p.userId);
      tally.set(p.userId, { n: (t?.n ?? 0) + 1, first: t?.first ?? p.i });
    }
    const them = [...tally]
      .filter(([, t]) => t.n >= numbers.surge.each)
      .sort(([, a], [, b]) => b.n - a.n || a.first - b.first)
      .map(([userId]) => userId);
    const pick: Unled<SurgePick> = {
      slot: "run",
      kind: "surge",
      atSeconds: seconds(last.t),
      fromSeconds: seconds(first.t),
      cells: best.map((p) => p.cell),
      count: best.length,
      userIds: them,
      everyone: them.length === people.size,
    };
    surges.push({
      pick,
      at: last.t,
      from: first.t,
      fromIndex: first.i,
      atIndex: last.i,
      measure: best.length,
      rank: 0,
      stated: false,
      qualifies:
        middleWindow > 0 &&
        best.length >= surgeBar &&
        them.length >= numbers.surge.people,
      strength: surgeBar > 0 ? best.length / surgeBar : 0,
    });
    const taken = new Set(best.map((p) => p.i));
    pool = pool.filter((p) => !taken.has(p.i));
  }

  // ---- Many hands: at a word's finish, its owners are everyone who had placed a square.
  const handsMs = toMs(numbers.hands.windowSeconds);
  const hands: Candidate[] = [];
  for (const row of log.rows) {
    const so = new Set(
      placements.filter((p) => p.i <= row.event).map((p) => p.userId),
    );
    for (const clue of row.clues) {
      const word = wordFor(clue);
      if (word.cells.length < numbers.hands.min) continue;
      const owned = word.cells.map((c) => placementOf.get(c));
      if (owned.some((p) => p === undefined)) continue;
      const own = owned as Key[];
      const owners = own.map((p) => p.userId);
      const switches = owners.filter(
        (u, n) => n > 0 && u !== owners[n - 1],
      ).length;
      const set = new Set(owners);
      const everyone =
        so.size >= numbers.hands.people
          ? [...so].every((u) => set.has(u))
          : so.size === 2 &&
            set.size === 2 &&
            switches >= numbers.hands.pairSwitches;
      const earliest = own.reduce((a, b) => (b.i < a.i ? b : a));
      const latest = Math.max(...own.map((p) => p.t));
      if (!everyone || latest - earliest.t > handsMs) continue;
      const at = keys[row.event]!;
      const pick: Unled<ManyHandsPick> = {
        slot: "hands",
        kind: "many-hands",
        atSeconds: seconds(at.t),
        fromSeconds: seconds(earliest.t),
        cells: [...word.cells],
        clue: { number: word.number, direction: word.direction },
        userIds: [...set].sort((a, b) => owners.indexOf(a) - owners.indexOf(b)),
        count: set.size,
      };
      hands.push({
        pick,
        at: at.t,
        from: earliest.t,
        fromIndex: earliest.i,
        atIndex: at.i,
        measure: switches,
        rank: 0,
        stated: false,
        qualifies: true,
        strength: word.cells.length / numbers.hands.min,
      });
    }
  }

  // ---- The beat-only kinds.
  const onlyBeats: Candidate[] = [];

  // Everyone in: the placement that gave the last person their first square.
  if (people.size >= numbers.everyoneIn.people) {
    const firsts = new Map<string, Key>();
    for (const p of placements)
      if (!firsts.has(p.userId)) firsts.set(p.userId, p);
    const last = [...firsts.values()].reduce((a, b) => (b.i > a.i ? b : a));
    const pick: Unled<EveryoneInPick> = {
      slot: "everyone",
      kind: "everyone-in",
      atSeconds: seconds(last.t),
      fromSeconds: seconds(last.t),
      cells: [last.cell],
      userId: last.userId,
      count: people.size,
      late: last.t > numbers.everyoneIn.share * g.solveMs,
    };
    onlyBeats.push(instant(pick, last, 1));
  }

  // Halfway: the placement numbered half the grid, rounded up.
  const half = placements[Math.ceil(grid / 2) - 1];
  if (grid >= numbers.halfway.min && half !== undefined) {
    const pick: Unled<HalfwayPick> = {
      slot: "halfway",
      kind: "halfway",
      atSeconds: seconds(half.t),
      fromSeconds: seconds(half.t),
      cells: [half.cell],
    };
    onlyBeats.push(instant(pick, half, 1));
  }

  // The long one: the longest word, at its first completion; the first finished on a tie.
  const longest = Math.max(0, ...words.map((w) => w.cells.length));
  if (longest >= numbers.longOne.min) {
    for (const row of log.rows) {
      const clue = row.clues.find((c) => wordFor(c).cells.length === longest);
      if (clue === undefined) continue;
      const at = keys[row.event]!;
      const pick: Unled<LongOnePick> = {
        slot: "long",
        kind: "long-one",
        atSeconds: seconds(at.t),
        fromSeconds: seconds(at.t),
        cells: [...wordFor(clue).cells],
        clue,
        count: longest,
      };
      onlyBeats.push(instant(pick, at, longest / numbers.longOne.min));
      break;
    }
  }

  // Two at once: one keystroke finishes an across and a down word, built by different hands.
  const solo = people.size <= 1;
  const twoMin = solo ? numbers.twoAtOnce.soloMin : numbers.twoAtOnce.min;
  for (const row of log.rows) {
    const across = row.clues.find((c) => c.direction === "across");
    const down = row.clues.find((c) => c.direction === "down");
    if (across === undefined || down === undefined) continue;
    const at = keys[row.event]!;
    const a = wordFor(across).cells.filter((c) => c !== at.cell);
    const d = wordFor(down).cells.filter((c) => c !== at.cell);
    const shorter = Math.min(a.length, d.length) + 1;
    if (shorter < twoMin) continue;
    if (!solo) {
      const ownersOf = (cells: number[]): Set<string | undefined> =>
        new Set(cells.map((c) => placementOf.get(c)?.userId));
      const mine = ownersOf(a);
      if ([...ownersOf(d)].some((u) => mine.has(u))) continue;
    }
    const pick: Unled<TwoAtOncePick> = {
      slot: "double",
      kind: "two-at-once",
      atSeconds: seconds(at.t),
      fromSeconds: seconds(at.t),
      cells: [at.cell, ...a, ...d],
      clues: [across, down],
    };
    onlyBeats.push(instant(pick, at, shorter / twoMin));
  }

  // ---- The fixed three.
  const fixed: Placed[] = [];
  const firstLetter = log.events.findIndex((e) => e.value !== null);
  if (g.opening !== null) {
    fixed.push(placed(g.opening, "beat", firstLetter, firstLetter));
  }
  // Ten to go: the placement after which TO_GO squares are left, out of the end zone.
  const left = Math.max(
    numbers.toGo.squares,
    Math.ceil(numbers.toGo.share * grid),
  );
  let toGo = placements[grid - left - 1];
  if (toGo !== undefined && toGo.i >= zone) {
    toGo = [...placements].reverse().find((p) => p.i < zone);
  }
  if (grid - left >= 1 && toGo !== undefined) {
    const pick: Unled<TenToGoPick> = {
      slot: "togo",
      kind: "ten-to-go",
      atSeconds: seconds(toGo.t),
      fromSeconds: seconds(toGo.t),
      cells: [toGo.cell],
      count: grid - (placements.indexOf(toGo) + 1),
    };
    fixed.push(placed(pick, "beat", toGo.i, toGo.i));
  }
  if (g.finish !== null) {
    fixed.push(placed(finishForm(g.finish), "full", count - 1, count - 1));
  }

  /** The finish in its form: two hands at the end, or full but not done, or plain. */
  function finishForm(plain: NonNullable<typeof g.finish>): Unled<EndgamePick> {
    const last = placements[placements.length - 1];
    const before = placements[placements.length - 2];
    if (
      last !== undefined &&
      before !== undefined &&
      last.i === count - 1 &&
      last.userId !== before.userId &&
      last.t - before.t <= toMs(numbers.finish.twoHandsSeconds)
    ) {
      const pick: Unled<TwoHandsPick> = {
        ...plain,
        kind: "two-hands",
        cells: [last.cell, before.cell],
        otherId: before.userId,
      };
      return pick;
    }
    // The first keystroke after which every square holds a letter and one is wrong.
    const standing = new Map<number, boolean>();
    for (const k of keys) {
      if (k.value === null) standing.delete(k.cell);
      else standing.set(k.cell, k.correct);
      const wrong = [...standing.values()].filter((ok) => !ok).length;
      if (standing.size < grid || wrong === 0) continue;
      if (g.lengthMs - k.t < toMs(numbers.finish.foundAfterSeconds)) break;
      const pick: Unled<FullNotDonePick> = {
        ...plain,
        kind: "full-not-done",
        fullSeconds: seconds(k.t),
        wrong,
      };
      return pick;
    }
    return plain;
  }

  function placed(
    pick: Unled<EndgamePick>,
    tier: PickTier,
    lo: number,
    hi: number,
  ): Placed {
    return { pick, tier, family: FAMILY[pick.kind], lo, hi };
  }

  const chosen: Placed[] = [...fixed];

  /** Time order, ties in slot order: the order the picks are returned in. */
  const order = (a: Placed, b: Placed): number =>
    toMs(a.pick.atSeconds) - toMs(b.pick.atSeconds) ||
    SLOTS.indexOf(a.pick.slot) - SLOTS.indexOf(b.pick.slot);

  /** The candidate as it would be placed in a tier: a beat is told as an instant. */
  const as = (c: Candidate, tier: PickTier): Placed =>
    tier === "full" && STRETCHES.has(c.pick.kind)
      ? placed(c.pick, tier, c.fromIndex, c.atIndex)
      : placed(c.pick, tier, c.atIndex, c.atIndex);

  /** Out of the end zone, spaced from every moment, and never beside its own kind. */
  const fits = (p: Placed): boolean => {
    if (p.hi >= zone) return false;
    for (const o of chosen) {
      const need = p.tier === "full" && o.tier === "full" ? fullGap : base;
      const gap = p.hi < o.lo ? o.lo - p.hi : o.hi < p.lo ? p.lo - o.hi : 0;
      if (gap < need) return false;
      // Two picks of one response never share a slot and a time (their log rows' keys).
      if (
        o.pick.slot === p.pick.slot &&
        toMs(o.pick.atSeconds) === toMs(p.pick.atSeconds)
      )
        return false;
    }
    const line = [...chosen, p].sort(order);
    const n = line.indexOf(p);
    return line[n - 1]?.family !== p.family && line[n + 1]?.family !== p.family;
  };

  /** The top of a kind's candidates when it qualifies and stands clear (5.3), else null. */
  const clearTop = (cands: readonly Candidate[]): Candidate | null => {
    const top = cands.filter((c) => c.qualifies).sort(middleOrder)[0];
    if (top === undefined) return null;
    const runner = cands
      .filter(
        (c) =>
          c !== top &&
          Math.abs(c.at - top.at) > apartMs &&
          !c.pick.cells.some((cell) => top.pick.cells.includes(cell)),
      )
      .sort((a, b) => b.measure - a.measure)[0];
    if (runner !== undefined && top.measure < numbers.clear * runner.measure)
      return null;
    return top;
  };

  // ---- Full moments, in order. Every qualifying candidate that takes no full place may be a beat.
  const checksOnly = g.decision.filter((c) => c.pick.kind === "check");
  const fulls: [Family, readonly Candidate[], Candidate | null][] = [
    ["hands", hands, clearTop(hands)],
    ["surge", [...surges, ...runs], clearTop(surges) ?? clearTop(runs)],
    ["quiet", stalls, clearTop(stalls)],
    ["wiped", wiped, clearTop(wiped)],
    ["check", checksOnly, [...checksOnly].sort(firstOrder)[0] ?? null],
    ["break", g.breaks, [...g.breaks].sort(firstOrder)[0] ?? null],
  ];
  const beats: Candidate[] = [
    ...onlyBeats,
    ...wrongs.filter((c) => c.qualifies),
    ...g.decision.filter((c) => c.pick.kind === "vote"),
  ];
  let middle = 0;
  let trouble = 0;
  for (const [family, cands, top] of fulls) {
    let took: Candidate | null = null;
    if (top !== null) {
      const room = family === "break" || middle < fullPlaces;
      const calm = !TROUBLE.has(family) || trouble < numbers.troubleMax;
      const p = as(top, "full");
      if (room && calm && fits(p)) {
        chosen.push(p);
        took = top;
        if (family !== "break") middle += 1;
        if (TROUBLE.has(family)) trouble += 1;
      }
    }
    beats.push(...cands.filter((c) => c.qualifies && c !== took));
  }

  // ---- Beats, strongest first, while the budget lasts.
  // On a tie in strength, family order before time: a full kind told as a beat outranks a
  // beat-only kind, so a break that lost its full place is not lost to a halfway beside it.
  beats.sort(
    (a, b) =>
      b.strength - a.strength ||
      FAMILY_ORDER.indexOf(FAMILY[a.pick.kind]) -
        FAMILY_ORDER.indexOf(FAMILY[b.pick.kind]) ||
      a.at - b.at ||
      (a.pick.cells[0] ?? -1) - (b.pick.cells[0] ?? -1),
  );
  for (const c of beats) {
    if (chosen.length >= budget) break;
    const family = FAMILY[c.pick.kind];
    const cap = ONE_BEAT.has(family) ? 1 : numbers.beatsPerKind;
    const told = chosen.filter(
      (o) => o.family === family && o.tier === "beat",
    ).length;
    if (told >= cap) continue;
    const p = as(c, "beat");
    if (fits(p)) chosen.push(p);
  }

  return leadIns(
    chosen.sort(order).map((p) => ({ ...p.pick, tier: p.tier })),
    numbers,
  );
}
