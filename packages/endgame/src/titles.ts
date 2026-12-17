// The titles (design/post-game/ENDGAME.md section 5.9; vectors/endgame/titles). Who did what,
// chosen once for a room beside its picks, as kinds and facts; titles-body.ts gives each a
// playful name and the counted fact under it.
//
// The rulings: credits for acts, a room title when one is earned, pair credits from a moment.
// Everyone who placed a square gets one title, the single most telling thing they did in this
// game: an act, or failing one, a word or a region that is theirs. Never a rank and
// never a "most": a person is measured only against the bar of their own act. No two people
// take one kind in a game, so when two earn it, it goes to the one it is strongest for, and the
// other takes their next. Someone who placed nothing gets a bow.
//
// The steps:
//
// 1. Each person's candidates, at most one a kind: their acts (a run, the placement that broke
//    a quiet, fixes, a go of writing over, the check they called, first back after a break,
//    the last square) and their marks (a region their word opened, a region they took, a word
//    all theirs, placements in a row, a region that held out closed, a word they started,
//    their squares in a word).
// 2. A person's list: acts by strength over their own bar, a tie in kind order; then marks in
//    kind order. For a big contributor a region they took goes ahead of a run and fixed. A
//    solver alone has no last square, region, run in a row, word started or squares in a word.
// 3. Kinds go out by deferred acceptance (Gale and Shapley): each person asks for the next
//    kind on their list, a kind keeps the person it is strongest for (then the earlier act,
//    then whoever placed first), and whoever it lets go asks for their next. The result does
//    not depend on who asks first. A person whose list runs out gets a bow.
// 4. Shared credits, up to SHARED_MAX, in the order hands (or a back and forth in a room of
//    two), tug of war, the last two; then the room title, the first that holds of the
//    intermission, back in, the hunt and everybody in. The hands, a back and forth and
//    everybody in are a word built as one moment: its squares within HANDS_WINDOW.
//
// INV-9 by the endgame-is-pure boundary rule. INV-6: a title has no field a letter could ride
// in (title.ts). A wrong letter's typist is never credited by it: fixed counts only letters
// someone else typed.

import type { Solution, SolveEvent } from "@crossy/engine";
import { toMs } from "./clock";
import type { PickerNumbers, TitleNumbers } from "./numbers";
import { gather, seconds } from "./pick-moments";
import type { CheckRow, Key, VoteRow } from "./pick-moments";
import type {
  BreakPick,
  CheckPick,
  NoPlacementPick,
  RunPick,
  SilencePick,
  TradedPick,
  WrittenOverPick,
} from "./pick";
import type { ClueRef, Word } from "./play-log";
import type {
  Credit,
  CreditKind,
  FirstBackCredit,
  Region,
  RoomTitle,
  SharedCredit,
  Titles,
} from "./title";

/** What `titles` reads: the picker's inputs, the room's members, and the grid's shape. */
export interface TitleInputs {
  readonly events: readonly SolveEvent[];
  readonly solution: Solution;
  readonly words: readonly Word[];
  readonly checks: readonly CheckRow[];
  readonly votes: readonly VoteRow[];
  /** Members when the game completed, in the order a device lists them. */
  readonly members: readonly string[];
  /** Squares are numbered row by row: square `r * cols + c`. */
  readonly grid: { readonly rows: number; readonly cols: number };
}

/** Acts, in the order a tie in strength takes them. */
const ACTS: readonly CreditKind[] = [
  "run",
  "broke-quiet",
  "fixed",
  "wrote-over",
  "called-check",
  "first-back",
  "last-square",
];
/** Marks, in the order a person's list takes them. */
const MARKS: readonly CreditKind[] = [
  "opened-region",
  "took-region",
  "whole-word",
  "in-a-row",
  "closed-region",
  "started-word",
  "squares-in",
];
const REGIONS: readonly Region[] = [
  "northwest",
  "north",
  "northeast",
  "west",
  "middle",
  "east",
  "southwest",
  "south",
  "southeast",
];

/** One person's best of one kind: the credit, and its strength against the same kind's. */
interface Candidate {
  readonly credit: Credit;
  readonly strength: number;
}

/** Across before down, then the lower number: the last tie of anything about a word. */
const clueOrder = (a: ClueRef, b: ClueRef): number =>
  (a.direction === b.direction ? 0 : a.direction === "across" ? -1 : 1) ||
  a.number - b.number;

/** The best of a list by `order`, or undefined. */
function best<T>(
  list: readonly T[],
  order: (a: T, b: T) => number,
): T | undefined {
  return [...list].sort(order)[0];
}

/**
 * A completed game's titles. The picker's numbers decide the acts it shares with the picks
 * (a run, a stall, a go, a check, a break, the finish's variants); the title numbers the rest.
 * Total over any log.
 */
export function titles(
  input: TitleInputs,
  picker: PickerNumbers,
  numbers: TitleNumbers,
): Titles {
  const { solution, words, members, grid } = input;
  const g = gather(
    input.events,
    solution,
    words,
    input.checks,
    input.votes,
    picker,
  );
  const { log, keys, placements } = g;

  const placers: string[] = [];
  for (const p of placements)
    if (!placers.includes(p.userId)) placers.push(p.userId);
  const solo = placers.length === 1;
  const placedFirst = (u: string): number => placers.indexOf(u);

  const placementOf = new Map(placements.map((p) => [p.cell, p]));
  const clueOf = (w: Word): ClueRef => ({
    number: w.number,
    direction: w.direction,
  });
  // Every word is finished exactly once in a completed game: its row's keystroke.
  const finishedAt = new Map<Word, Key>();
  {
    const byClue = new Map(words.map((w) => [`${w.number}${w.direction}`, w]));
    for (const row of log.rows)
      for (const c of row.clues) {
        const w = byClue.get(`${c.number}${c.direction}`);
        if (w !== undefined) finishedAt.set(w, keys[row.event]!);
      }
  }
  /** Words in the order they were finished, a row's own across before down. */
  const finishedWords = [...finishedAt.entries()]
    .sort(([wa, a], [wb, b]) => a.i - b.i || clueOrder(clueOf(wa), clueOf(wb)))
    .map(([w]) => w);
  const ownersOf = (w: Word): (string | undefined)[] =>
    w.cells.map((c) => placementOf.get(c)?.userId);

  const candidates = new Map<string, Map<CreditKind, Candidate>>();
  for (const u of placers) candidates.set(u, new Map());
  const offer = (credit: Credit, strength: number): void => {
    const mine = candidates.get(credit.userId);
    if (mine === undefined || mine.has(credit.kind)) return;
    mine.set(credit.kind, { credit, strength });
  };
  /** Stronger, then earlier: how one person's candidates of one kind are ordered. */
  const stronger = (a: Candidate, b: Candidate): number =>
    b.strength - a.strength ||
    toMs(a.credit.atSeconds) - toMs(b.credit.atSeconds);
  const offerBest = (
    list: Candidate[],
    order: (a: Candidate, b: Candidate) => number = stronger,
  ): void => {
    for (const u of placers) {
      const top = best(
        list.filter((c) => c.credit.userId === u),
        order,
      );
      if (top !== undefined) offer(top.credit, top.strength);
    }
  };

  // ---- Acts.

  // A run: 5.2's, qualifying.
  offerBest(
    g.middle
      .filter((c) => c.pick.kind === "run" && c.qualifies)
      .map((c) => {
        const p = c.pick as RunPick;
        return {
          strength: c.strength,
          credit: {
            userId: p.userId,
            kind: "run",
            atSeconds: p.atSeconds,
            cells: p.cells,
            count: p.count,
            spanSeconds: seconds(toMs(p.atSeconds) - toMs(p.fromSeconds)),
          },
        };
      }),
  );

  // Broke the quiet: a qualifying stall ended by a placement.
  offerBest(
    g.middle
      .filter(
        (c) => c.pick.slot === "stall" && c.qualifies && keys[c.atIndex]!.first,
      )
      .map((c) => {
        const p = c.pick as SilencePick | NoPlacementPick;
        return {
          strength: c.strength,
          credit: {
            userId: p.userId,
            kind: "broke-quiet",
            atSeconds: p.atSeconds,
            cells: p.cells,
            quiet: p.kind,
            gapSeconds: p.gapSeconds,
            clue: p.clue,
            followed: p.followed,
          },
        };
      }),
  );

  // Fixed: a right letter where someone else's wrong letter stood, or where this person
  // erased it, before anyone else touched the square.
  {
    const standing = new Map<number, Key>();
    const cleared = new Map<number, string>();
    const fixed = new Map<string, { cells: number[]; at: number }>();
    for (const k of keys) {
      const cur = standing.get(k.cell);
      const wrongOfOther =
        cur !== undefined && !cur.correct && cur.userId !== k.userId;
      if (k.value !== null && k.correct) {
        if (
          wrongOfOther ||
          (cur === undefined && cleared.get(k.cell) === k.userId)
        ) {
          const mine = fixed.get(k.userId) ?? { cells: [], at: k.t };
          if (!mine.cells.includes(k.cell)) mine.cells.push(k.cell);
          fixed.set(k.userId, { cells: mine.cells, at: k.t });
        }
      }
      if (k.value === null && wrongOfOther) cleared.set(k.cell, k.userId);
      else cleared.delete(k.cell);
      if (k.value === null) standing.delete(k.cell);
      else standing.set(k.cell, k);
    }
    for (const [userId, { cells, at }] of fixed) {
      if (cells.length < numbers.fixMin) continue;
      const holding = best(
        words.filter((w) => cells.every((c) => w.cells.includes(c))),
        (a, b) => clueOrder(clueOf(a), clueOf(b)),
      );
      offer(
        {
          userId,
          kind: "fixed",
          atSeconds: seconds(at),
          cells,
          count: cells.length,
          clue: holding === undefined ? null : clueOf(holding),
        },
        cells.length / numbers.fixMin,
      );
    }
  }

  // Wrote over: one go over finished squares someone else placed.
  offerBest(
    g.middle
      .filter((c) => c.pick.kind === "written-over")
      .map((c) => c.pick as WrittenOverPick)
      .filter((p) => p.count >= numbers.wroteOverMin)
      .map((p) => ({
        strength: p.count / numbers.wroteOverMin,
        credit: {
          userId: p.userId,
          kind: "wrote-over",
          atSeconds: p.atSeconds,
          cells: p.cells,
          count: p.count,
          backSeconds: p.restoredSeconds,
        },
      })),
  );

  // Called the check: the first accepted check each person called.
  offerBest(
    g.decision
      .filter((c) => c.pick.kind === "check")
      .map((c) => c.pick as CheckPick)
      .map((p) => ({
        strength: 1,
        credit: {
          userId: p.userId,
          kind: "called-check",
          atSeconds: p.atSeconds,
          cells: p.cells,
          marked: p.marked,
        },
      })),
  );

  // First back: typed first after a break; a person's longest.
  offerBest(
    g.breaks
      .map((c) => c.pick as BreakPick)
      .map((p) => ({
        strength: 1,
        credit: {
          userId: p.userId,
          kind: "first-back",
          atSeconds: p.atSeconds,
          cells: p.cells,
          gapSeconds: p.gapSeconds,
          followed: p.followed,
        },
      })),
    (a, b) =>
      (b.credit as FirstBackCredit).gapSeconds -
        (a.credit as FirstBackCredit).gapSeconds || stronger(a, b),
  );

  // The first keystroke after which every square holds a letter and one is wrong.
  const full = ((): { key: Key; wrong: number[] } | null => {
    const standing = new Map<number, boolean>();
    for (const k of keys) {
      if (k.value === null) standing.delete(k.cell);
      else standing.set(k.cell, k.correct);
      if (standing.size < solution.size) continue;
      const wrong = [...standing]
        .filter(([, ok]) => !ok)
        .map(([cell]) => cell)
        .sort((a, b) => a - b);
      if (wrong.length > 0) return { key: k, wrong };
    }
    return null;
  })();

  // The last square, never alone.
  if (!solo && g.finish !== null) {
    const f = g.finish;
    const found =
      full !== null &&
      g.lengthMs - full.key.t >= toMs(picker.finish.foundAfterSeconds);
    offer(
      {
        userId: f.userId,
        kind: "last-square",
        atSeconds: f.atSeconds,
        cells: f.cells,
        clue: f.clue,
        fullSeconds: found ? seconds(full.key.t) : null,
      },
      1,
    );
  }

  // ---- Marks.

  const regions =
    !solo &&
    grid.rows >= numbers.region.minSide &&
    grid.cols >= numbers.region.minSide;
  const regionOf = (cell: number): Region => {
    const r = Math.floor(cell / grid.cols);
    const c = cell % grid.cols;
    return REGIONS[
      Math.floor((3 * r) / grid.rows) * 3 + Math.floor((3 * c) / grid.cols)
    ]!;
  };
  const regionSize = new Map<Region, number>();
  for (const cell of solution.keys()) {
    const r = regionOf(cell);
    regionSize.set(r, (regionSize.get(r) ?? 0) + 1);
  }
  const wordRegion = (w: Word): Region =>
    regionOf(w.cells[Math.floor((w.cells.length - 1) / 2)]!);
  /** Longer, then finished earlier, then clue order: how words of one kind compare. */
  const wordFirst =
    (at: (w: Word) => number) =>
    (a: Word, b: Word): number =>
      b.cells.length - a.cells.length ||
      at(a) - at(b) ||
      clueOrder(clueOf(a), clueOf(b));
  const whole = (w: Word): string | null => {
    const owners = new Set(ownersOf(w));
    const [only] = [...owners];
    return owners.size === 1 && only !== undefined ? only : null;
  };

  // Opened a region: every square of the first word finished in it.
  if (regions) {
    const seen = new Set<Region>();
    const opened: Word[] = [];
    for (const w of finishedWords) {
      const r = wordRegion(w);
      if (seen.has(r)) continue;
      seen.add(r);
      if (
        w.cells.length >= numbers.wordMin &&
        (regionSize.get(r) ?? 0) >= numbers.region.minSquares &&
        whole(w) !== null
      )
        opened.push(w);
    }
    for (const u of placers) {
      const w = best(
        opened.filter((o) => whole(o) === u),
        wordFirst((o) => finishedAt.get(o)!.i),
      );
      if (w === undefined) continue;
      offer(
        {
          userId: u,
          kind: "opened-region",
          atSeconds: seconds(finishedAt.get(w)!.t),
          cells: w.cells,
          clue: clueOf(w),
          region: wordRegion(w),
        },
        w.cells.length,
      );
    }
  }

  // Took a region: REGION_SHARE of its squares or more.
  if (regions) {
    for (const u of placers) {
      const took: { region: Region; cells: number[]; at: Key }[] = [];
      for (const region of REGIONS) {
        const size = regionSize.get(region) ?? 0;
        if (size < numbers.region.minSquares) continue;
        const bar = Math.ceil(numbers.region.share * size - 1e-9);
        const mine = placements.filter(
          (p) => p.userId === u && regionOf(p.cell) === region,
        );
        if (mine.length < bar || bar < 1) continue;
        took.push({
          region,
          cells: mine.map((p) => p.cell),
          at: mine[bar - 1]!,
        });
      }
      const top = best(
        took,
        (a, b) =>
          b.cells.length - a.cells.length ||
          a.at.i - b.at.i ||
          REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region),
      );
      if (top === undefined) continue;
      offer(
        {
          userId: u,
          kind: "took-region",
          atSeconds: seconds(top.at.t),
          cells: top.cells,
          region: top.region,
          count: top.cells.length,
        },
        top.cells.length,
      );
    }
  }

  // A whole word: every square theirs, the longest. Alone, this is the one mark.
  for (const u of placers) {
    const w = best(
      words.filter(
        (o) =>
          o.cells.length >= numbers.wordMin &&
          whole(o) === u &&
          finishedAt.has(o),
      ),
      wordFirst((o) => finishedAt.get(o)!.i),
    );
    if (w === undefined) continue;
    offer(
      {
        userId: u,
        kind: "whole-word",
        atSeconds: seconds(finishedAt.get(w)!.t),
        cells: w.cells,
        clue: clueOf(w),
        count: w.cells.length,
      },
      w.cells.length,
    );
  }

  if (!solo) {
    // In a row: the longest stretch of placements that are all theirs, nobody else's between.
    for (const u of placers) {
      let top: Key[] = [];
      let stretch: Key[] = [];
      for (const p of placements) {
        stretch = p.userId === u ? [...stretch, p] : [];
        if (stretch.length > top.length) top = stretch;
      }
      if (top.length < numbers.inARowMin) continue;
      offer(
        {
          userId: u,
          kind: "in-a-row",
          atSeconds: seconds(top[top.length - 1]!.t),
          cells: top.map((p) => p.cell),
          count: top.length,
        },
        top.length,
      );
    }

    // Closed a region: its last square to go in, when the region held out (HOLDOUT_SHARE of the
    // grid or fewer still to go after it); the largest region, then the earliest.
    if (regions) {
      const closed: {
        region: Region;
        last: Key;
        cells: number[];
        left: number;
      }[] = [];
      for (const region of REGIONS) {
        if ((regionSize.get(region) ?? 0) < numbers.region.minSquares) continue;
        const inIt = placements.filter((p) => regionOf(p.cell) === region);
        const last = inIt[inIt.length - 1];
        if (last === undefined || inIt.length < (regionSize.get(region) ?? 0))
          continue;
        const left = solution.size - (placements.indexOf(last) + 1);
        if (left > numbers.region.holdoutShare * solution.size + 1e-9) continue;
        closed.push({
          region,
          last,
          cells: [last.cell, ...inIt.slice(0, -1).map((p) => p.cell)],
          left,
        });
      }
      for (const u of placers) {
        const top = best(
          closed.filter((c) => c.last.userId === u),
          (a, b) =>
            (regionSize.get(b.region) ?? 0) - (regionSize.get(a.region) ?? 0) ||
            a.last.i - b.last.i ||
            REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region),
        );
        if (top === undefined) continue;
        offer(
          {
            userId: u,
            kind: "closed-region",
            atSeconds: seconds(top.last.t),
            cells: top.cells,
            region: top.region,
            left: top.left,
          },
          regionSize.get(top.region) ?? 0,
        );
      }
    }

    // A word started: the first placement in it, the longest.
    const firstIn = (w: Word): Key | undefined =>
      best(
        w.cells.map((c) => placementOf.get(c)).filter((p) => p !== undefined),
        (a, b) => a.i - b.i,
      );
    for (const u of placers) {
      const w = best(
        words.filter(
          (o) => o.cells.length >= numbers.wordMin && firstIn(o)?.userId === u,
        ),
        wordFirst((o) => firstIn(o)!.i),
      );
      if (w === undefined) continue;
      offer(
        {
          userId: u,
          kind: "started-word",
          atSeconds: seconds(firstIn(w)!.t),
          cells: w.cells,
          clue: clueOf(w),
        },
        w.cells.length,
      );
    }

    // Squares in a word: the word holding most of theirs, then the longer, then the earlier.
    for (const u of placers) {
      const held = words
        .map((w) => {
          const mine = w.cells
            .map((c) => placementOf.get(c))
            .filter((p) => p !== undefined && p.userId === u) as Key[];
          return { w, mine };
        })
        .filter((h) => h.mine.length > 0);
      const lastOf = (h: { mine: Key[] }): Key =>
        h.mine.reduce((a, b) => (b.i > a.i ? b : a));
      const top = best(
        held,
        (a, b) =>
          b.mine.length - a.mine.length ||
          b.w.cells.length - a.w.cells.length ||
          lastOf(a).i - lastOf(b).i ||
          clueOrder(clueOf(a.w), clueOf(b.w)),
      );
      if (top === undefined) continue;
      offer(
        {
          userId: u,
          kind: "squares-in",
          atSeconds: seconds(lastOf(top).t),
          cells: [...top.mine].sort((a, b) => a.i - b.i).map((p) => p.cell),
          clue: clueOf(top.w),
          count: top.mine.length,
        },
        top.mine.length,
      );
    }
  }

  // ---- Each person's list, then deferred acceptance. For a big contributor, BIG_SHARE of the
  // grid's squares or more, a region they took goes ahead of a run and fixed: a count says less
  // about them than the part of the grid that was theirs.
  const lists = new Map<string, Candidate[]>();
  for (const u of placers) {
    const mine = candidates.get(u)!;
    const acts = ACTS.map((k) => mine.get(k))
      .filter((c) => c !== undefined)
      .sort(
        (a, b) =>
          b.strength - a.strength ||
          ACTS.indexOf(a.credit.kind) - ACTS.indexOf(b.credit.kind),
      );
    const marks = MARKS.map((k) => mine.get(k)).filter((c) => c !== undefined);
    const list = [...acts, ...marks];
    const took = mine.get("took-region");
    const placed = placements.filter((p) => p.userId === u).length;
    if (
      took !== undefined &&
      placed >= numbers.bigShare * solution.size - 1e-9
    ) {
      const count = list.findIndex(
        (c) => c.credit.kind === "run" || c.credit.kind === "fixed",
      );
      if (count !== -1) {
        list.splice(list.indexOf(took), 1);
        list.splice(count, 0, took);
      }
    }
    lists.set(u, list);
  }
  /** Whether `a` (by `ua`) keeps a kind over `b` (by `ub`). */
  const keeps = (
    a: Candidate,
    ua: string,
    b: Candidate,
    ub: string,
  ): boolean =>
    a.strength !== b.strength
      ? a.strength > b.strength
      : toMs(a.credit.atSeconds) !== toMs(b.credit.atSeconds)
        ? toMs(a.credit.atSeconds) < toMs(b.credit.atSeconds)
        : placedFirst(ua) < placedFirst(ub);
  const held = new Map<CreditKind, { userId: string; c: Candidate }>();
  const next = new Map<string, number>();
  const asking = [...placers];
  while (asking.length > 0) {
    const u = asking.shift()!;
    const list = lists.get(u)!;
    const n = next.get(u) ?? 0;
    if (n >= list.length) continue;
    next.set(u, n + 1);
    const c = list[n]!;
    const holder = held.get(c.credit.kind);
    if (holder === undefined) {
      held.set(c.credit.kind, { userId: u, c });
    } else if (keeps(c, u, holder.c, holder.userId)) {
      held.set(c.credit.kind, { userId: u, c });
      asking.push(holder.userId);
    } else {
      asking.push(u);
    }
  }
  const credits = [...held.values()]
    .map((h) => h.c.credit)
    .sort(
      (a, b) =>
        toMs(a.atSeconds) - toMs(b.atSeconds) ||
        placedFirst(a.userId) - placedFirst(b.userId),
    );
  const credited = new Set(credits.map((c) => c.userId));
  const bows = members.filter((m) => !credited.has(m));

  // ---- Shared credits.
  const shared: SharedCredit[] = [];
  const inWordOrder = (w: Word): string[] => {
    const out: string[] = [];
    for (const u of ownersOf(w))
      if (u !== undefined && !out.includes(u)) out.push(u);
    return out;
  };
  const switchesOf = (w: Word): number => {
    const owners = ownersOf(w);
    return owners.filter((u, n) => n > 0 && u !== owners[n - 1]).length;
  };
  const finishOrder = (a: Word, b: Word): number =>
    finishedAt.get(a)!.i - finishedAt.get(b)!.i ||
    clueOrder(clueOf(a), clueOf(b));
  /** A word built as one moment: its first placement to its last within HANDS_WINDOW. */
  const together = (w: Word): boolean => {
    const ts = w.cells.map((c) => placementOf.get(c)?.t ?? Infinity);
    return (
      Math.max(...ts) - Math.min(...ts) <= toMs(picker.hands.windowSeconds)
    );
  };
  const sharing = words.filter(
    (w) =>
      w.cells.length >= numbers.hands.squares &&
      finishedAt.has(w) &&
      together(w),
  );
  if (placers.length >= 3) {
    const w = best(
      sharing.filter((o) => {
        const n = inWordOrder(o).length;
        return n >= numbers.hands.people && n >= Math.ceil(placers.length / 2);
      }),
      (a, b) =>
        inWordOrder(b).length - inWordOrder(a).length ||
        b.cells.length - a.cells.length ||
        finishOrder(a, b),
    );
    if (w !== undefined)
      shared.push({
        kind: "hands",
        userIds: inWordOrder(w),
        atSeconds: seconds(finishedAt.get(w)!.t),
        cells: w.cells,
        clue: clueOf(w),
        count: inWordOrder(w).length,
      });
  } else if (placers.length === 2) {
    const w = best(
      sharing.filter(
        (o) =>
          inWordOrder(o).length === 2 &&
          switchesOf(o) >= numbers.hands.pairSwitches,
      ),
      (a, b) =>
        switchesOf(b) - switchesOf(a) ||
        b.cells.length - a.cells.length ||
        finishOrder(a, b),
    );
    if (w !== undefined)
      shared.push({
        kind: "back-and-forth",
        userIds: inWordOrder(w),
        atSeconds: seconds(finishedAt.get(w)!.t),
        cells: w.cells,
        clue: clueOf(w),
        count: switchesOf(w),
      });
  }
  const tug = best(
    g.middle.filter((c) => c.pick.kind === "traded" && c.qualifies),
    (a, b) => b.measure - a.measure || a.at - b.at,
  );
  if (tug !== undefined) {
    const p = tug.pick as TradedPick;
    shared.push({
      kind: "tug-of-war",
      userIds: p.userIds,
      atSeconds: p.atSeconds,
      cells: p.cells,
      clue: p.clue,
      count: p.count,
    });
  }
  {
    const last = placements[placements.length - 1];
    const before = placements[placements.length - 2];
    if (
      last !== undefined &&
      before !== undefined &&
      last.i === keys.length - 1 &&
      last.userId !== before.userId &&
      last.t - before.t <= toMs(picker.finish.twoHandsSeconds)
    )
      shared.push({
        kind: "last-two",
        userIds: [before.userId, last.userId],
        atSeconds: seconds(last.t),
        cells: [last.cell, before.cell],
      });
  }
  const told = shared
    .slice(0, numbers.sharedMax)
    .map((s, n) => ({ s, n }))
    .sort((a, b) => toMs(a.s.atSeconds) - toMs(b.s.atSeconds) || a.n - b.n)
    .map(({ s }) => s);

  return { credits, shared: told, bows, room: roomTitle() };

  /** The first that holds of the intermission, back in, the hunt and everybody in. */
  function roomTitle(): RoomTitle | null {
    return intermission() ?? backIn() ?? hunt() ?? everybodyIn();
  }

  /** Back in: a go of writing over, BACK_MIN squares or more, all right again in BACK_SECONDS. */
  function backIn(): RoomTitle | null {
    const wipe = best(
      g.middle
        .filter((c) => c.pick.kind === "written-over")
        .map((c) => c.pick as WrittenOverPick)
        .filter(
          (p) =>
            p.count >= numbers.room.backMin &&
            toMs(p.restoredSeconds) < toMs(numbers.room.backSeconds),
        ),
      (a, b) => b.count - a.count || toMs(a.atSeconds) - toMs(b.atSeconds),
    );
    if (wipe !== undefined) {
      const back = toMs(wipe.restoredSeconds);
      return {
        kind: "back-in",
        atSeconds: seconds(toMs(wipe.atSeconds) + back),
        cells: wipe.cells,
        count: wipe.count,
        seconds: back < 1000 ? 0 : Math.round(back / 1000),
        backSeconds: wipe.restoredSeconds,
      };
    }
    return null;
  }

  /** Everybody in: a word every placer placed a square of, built as one moment. */
  function everybodyIn(): RoomTitle | null {
    if (placers.length < 3) return null;
    const w = best(
      finishedWords.filter(
        (o) => together(o) && inWordOrder(o).length === placers.length,
      ),
      (a, b) => b.cells.length - a.cells.length || finishOrder(a, b),
    );
    if (w === undefined) return null;
    return {
      kind: "everybody-in",
      atSeconds: seconds(finishedAt.get(w)!.t),
      cells: w.cells,
      clue: clueOf(w),
      count: placers.length,
    };
  }

  /** The intermission: the longest break, INTERMISSION_HOURS or more, in whole hours or days. */
  function intermission(): RoomTitle | null {
    const away = best(
      g.breaks
        .map((c) => c.pick as BreakPick)
        .filter((p) => p.gapSeconds >= numbers.room.intermissionHours * 3600),
      (a, b) =>
        b.gapSeconds - a.gapSeconds || toMs(a.atSeconds) - toMs(b.atSeconds),
    );
    if (away !== undefined) {
      const days = away.gapSeconds >= numbers.room.dayHours * 3600;
      return {
        kind: "intermission",
        atSeconds: away.atSeconds,
        cells: away.cells,
        unit: days ? "days" : "hours",
        count: Math.floor(away.gapSeconds / (days ? 86400 : 3600)),
        gapSeconds: away.gapSeconds,
      };
    }
    return null;
  }

  /** The hunt: a full grid with a wrong square, finished HUNT_SECONDS or more later. */
  function hunt(): RoomTitle | null {
    if (full === null) return null;
    const span = g.lengthMs - full.key.t;
    if (span < toMs(numbers.room.huntSeconds)) return null;
    return {
      kind: "hunt",
      atSeconds: seconds(g.lengthMs),
      cells: full.wrong,
      count: Math.floor(span / 60000),
      fullSeconds: seconds(full.key.t),
      huntSeconds: seconds(span),
    };
  }
}
