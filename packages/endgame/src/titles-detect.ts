// The titles' detectors (design/post-game/ENDGAME.md section 5.9; vectors/endgame/titles/
// detect.json): every kind's rule over one replayed room. Each returns every candidate over the
// kind's floor; whether it plays is its bar's and the selection's (titles.ts).
//
// Short windows are on the window clock, so none reaches across a break. Breaks and sittings are
// on the wall clock. A detector reads the catalogue's floors (TITLE_KINDS) and nothing else.
//
// INV-9 by the endgame-is-pure boundary rule. INV-6: a candidate names a word by its clue and
// holds user ids, squares, seconds, whole numbers and booleans. A wrong letter's typist is never
// named for it: the proofreader names who put it right, and never says whose it was.

import { TITLE_KINDS, TITLE_RULES } from "./numbers";
import type { ClueRef, Word } from "./play-log";
import type { TitleCandidate, TitleKind } from "./title";
import type { TitleKey, TitleLog } from "./titles-log";

/** A floor by kind and name: the catalogue's, in seconds where it is a time. */
function floor(kind: TitleKind, name: string): number {
  const value = TITLE_KINDS.find((k) => k.kind === kind)?.floor[name];
  if (value === undefined) throw new Error(`no floor ${kind}.${name}`);
  return value;
}
const ms = (seconds: number): number => Math.round(seconds * 1000);
const secs = (msValue: number): number => msValue / 1000;
const uniq = <T>(xs: readonly T[]): T[] => [...new Set(xs)];
const clueOf = (w: Word): ClueRef => ({
  number: w.number,
  direction: w.direction,
});

/** The candidates of a completed room, in no order: titles.ts sorts them. */
export function detect(log: TitleLog, members: number): TitleCandidate[] {
  const out: TitleCandidate[] = [];
  const { keys, placements, placers, placementOf } = log;
  if (
    !log.complete ||
    keys.length === 0 ||
    log.squares < TITLE_RULES.minSquares
  )
    return out;
  const solo = placers.length <= 1;
  const end = keys[keys.length - 1]!;
  const N = log.squares;
  const allWords = log.words;
  const wordOf = (cell: number): Word | undefined => log.through.get(cell)?.[0];
  const clueAt = (cell: number): ClueRef => clueOf(wordOf(cell)!);
  const minGap = ms(TITLE_RULES.minKeyGapSeconds);
  /** A word's placements in the order they went in, or null when a square was never placed. */
  const built = (w: Word): TitleKey[] | null => {
    const ks: TitleKey[] = [];
    for (const c of w.cells) {
      const k = placementOf.get(c);
      if (k === undefined) return null;
      ks.push(k);
    }
    return ks.sort((a, b) => a.i - b.i);
  };

  // ---------------------------------------------------------------- feats

  // The sprinter: one person's placements, each within the join of their last and no closer than
  // the minimum key gap, eight or more, not all in one answer.
  for (const u of placers) {
    let chain: TitleKey[] = [];
    const flush = (): void => {
      if (chain.length >= floor("sprinter", "count")) {
        const cells = chain.map((k) => k.cell);
        const oneWord = allWords.some((w) =>
          cells.every((c) => w.cells.includes(c)),
        );
        if (!oneWord) {
          const last = chain[chain.length - 1]!;
          out.push({
            kind: "sprinter",
            userIds: [u],
            atSeconds: secs(last.t),
            cells,
            measure: chain.length,
            facts: {
              count: chain.length,
              spanSeconds: secs(last.t - chain[0]!.t),
            },
          });
        }
      }
      chain = [];
    };
    for (const k of placements) {
      if (k.userId !== u) continue;
      const prev = chain[chain.length - 1];
      if (
        prev !== undefined &&
        (k.w - prev.w > ms(floor("sprinter", "joinSeconds")) ||
          k.w - prev.w < minGap)
      )
        flush();
      chain.push(k);
    }
    flush();
  }

  // The headliner: every square of one of the grid's longest answers, one person, inside the
  // window, no two of its placements bunched.
  {
    const lengths = allWords.map((w) => w.cells.length).sort((a, b) => b - a);
    const among = floor("headliner", "amongLongest");
    const cut = Math.max(
      floor("headliner", "length"),
      lengths[Math.min(lengths.length, among) - 1] ?? 0,
    );
    for (const w of allWords) {
      if (w.cells.length < cut) continue;
      const ks = built(w);
      if (ks === null || uniq(ks.map((k) => k.userId)).length !== 1) continue;
      const span = ks[ks.length - 1]!.w - ks[0]!.w;
      if (span > ms(floor("headliner", "withinSeconds"))) continue;
      if (ks.some((k, n) => n > 0 && k.w - ks[n - 1]!.w < minGap)) continue;
      out.push({
        kind: "headliner",
        userIds: [ks[0]!.userId],
        atSeconds: secs(ks[ks.length - 1]!.t),
        cells: [...w.cells],
        measure: w.cells.length - span / 3000,
        facts: {
          clue: clueOf(w),
          count: w.cells.length,
          spanSeconds: secs(ks[ks.length - 1]!.t - ks[0]!.t),
        },
      });
    }
  }

  // The ice breaker and the can opener: a stretch of one sitting with no new right square, ended
  // by a placement. A silence of five minutes inside it was a pause, and a stretch the game's last
  // keystroke ends is the finish's.
  for (let j = 1; j < placements.length; j++) {
    const a = placements[j - 1]!;
    const b = placements[j]!;
    if (a.sitting !== b.sitting || b.i === end.i) continue;
    const quiet = b.t - a.t;
    if (
      quiet <
      ms(
        Math.min(
          floor("ice-breaker", "quietSeconds"),
          floor("can-opener", "quietSeconds"),
        ),
      )
    )
      continue;
    let silence = 0;
    for (let i = a.i + 1; i <= b.i; i++)
      silence = Math.max(silence, keys[i]!.t - keys[i - 1]!.t);
    if (silence >= ms(floor("ice-breaker", "pauseSeconds"))) continue;
    if (quiet >= ms(floor("ice-breaker", "quietSeconds")))
      out.push({
        kind: "ice-breaker",
        userIds: [b.userId],
        atSeconds: secs(b.t),
        cells: [b.cell],
        measure: quiet / 1000,
        facts: { clue: clueAt(b.cell), quietSeconds: secs(quiet) },
      });
    if (quiet >= ms(floor("can-opener", "quietSeconds"))) {
      const followed = placements.filter(
        (k) =>
          k.i > b.i &&
          k.w - b.w <= ms(floor("can-opener", "followedWithinSeconds")),
      ).length;
      if (followed >= floor("can-opener", "followed"))
        out.push({
          kind: "can-opener",
          userIds: [b.userId],
          atSeconds: secs(b.t),
          cells: [b.cell],
          measure: followed,
          facts: {
            clue: clueAt(b.cell),
            quietSeconds: secs(quiet),
            followed,
          },
        });
    }
  }

  // The saboteur: one go of typing over, or erasing, right squares someone else placed.
  if (!solo) {
    const wipes = keys.filter(
      (k) =>
        k.before === "right" &&
        !k.correct &&
        k.ownerBefore !== null &&
        k.ownerBefore !== k.userId,
    );
    for (const u of uniq(wipes.map((k) => k.userId))) {
      let go: TitleKey[] = [];
      const flush = (): void => {
        const cells = uniq(go.map((k) => k.cell));
        if (cells.length >= floor("saboteur", "count")) {
          const last = go[go.length - 1]!;
          // Back: the first moment after the go when every one of them stands right again.
          const state = new Map(cells.map((c) => [c, false]));
          let back = log.lengthMs;
          for (let i = last.i + 1; i < keys.length; i++) {
            const k = keys[i]!;
            if (!state.has(k.cell)) continue;
            state.set(k.cell, k.correct);
            if ([...state.values()].every(Boolean)) {
              back = k.t;
              break;
            }
          }
          out.push({
            kind: "saboteur",
            userIds: [u],
            atSeconds: secs(last.t),
            cells,
            measure:
              cells.length + 0.9 * (1 - Math.min(back - last.t, 60000) / 60000),
            facts: { count: cells.length, backSeconds: secs(back - last.t) },
          });
        }
        go = [];
      };
      for (const k of wipes) {
        if (k.userId !== u) continue;
        const prev = go[go.length - 1];
        if (
          prev !== undefined &&
          k.w - prev.w > ms(floor("saboteur", "joinSeconds"))
        )
          flush();
        go.push(k);
      }
      flush();
    }
  }

  // The proofreader: one pass putting right wrong letters someone else typed that had stood a
  // while. Erasing such a letter and typing the right one soon after counts.
  if (!solo) {
    const stood = ms(floor("proofreader", "stoodSeconds"));
    const erased = new Map<number, { by: string; w: number }>();
    const fixes: TitleKey[] = [];
    for (const k of keys) {
      const stale =
        k.before === "wrong" &&
        k.beforeBy !== k.userId &&
        k.t - k.beforeAt >= stood;
      if (k.correct) {
        const e = erased.get(k.cell);
        if (
          stale ||
          (k.before === "empty" &&
            e !== undefined &&
            e.by === k.userId &&
            k.w - e.w <= ms(floor("proofreader", "eraseThenTypeSeconds")))
        )
          fixes.push(k);
      }
      if (!k.letter && stale) erased.set(k.cell, { by: k.userId, w: k.w });
      else erased.delete(k.cell);
    }
    for (const u of uniq(fixes.map((k) => k.userId))) {
      let pass: TitleKey[] = [];
      const flush = (): void => {
        const cells = uniq(pass.map((k) => k.cell));
        if (cells.length >= floor("proofreader", "count"))
          out.push({
            kind: "proofreader",
            userIds: [u],
            atSeconds: secs(pass[pass.length - 1]!.t),
            cells,
            measure: cells.length,
            facts: { count: cells.length },
          });
        pass = [];
      };
      for (const k of fixes) {
        if (k.userId !== u) continue;
        const prev = pass[pass.length - 1];
        if (
          prev !== undefined &&
          k.w - prev.w > ms(floor("proofreader", "joinSeconds"))
        )
          flush();
        pass.push(k);
      }
      flush();
    }
  }

  // The referee: an accepted check that caught something, in a room of two or more.
  if (members >= 2 || placers.length >= 2)
    for (const c of log.checks) {
      if (c.marked.length < floor("referee", "marked")) continue;
      out.push({
        kind: "referee",
        userIds: [c.caller],
        atSeconds: secs(c.t),
        cells: [...c.marked],
        measure: c.marked.length,
        facts: { marked: c.marked.length },
      });
    }

  // The house sitter: a whole sitting with one typist, in a shared game of two sittings or more.
  if (!solo && log.sittings >= 2)
    for (let sit = 0; sit < log.sittings; sit++) {
      const inIt = keys.filter((k) => k.sitting === sit);
      const typists = uniq(inIt.map((k) => k.userId));
      if (typists.length !== 1) continue;
      const placed = inIt.filter((k) => k.first);
      if (placed.length < floor("house-sitter", "count")) continue;
      out.push({
        kind: "house-sitter",
        userIds: [typists[0]!],
        atSeconds: secs(placed[placed.length - 1]!.t),
        cells: placed.map((k) => k.cell),
        measure: placed.length,
        facts: { count: placed.length },
      });
    }

  // The finish. A full grid with something wrong in it, a while before the end, is the
  // bloodhound's (one person put all of it right) or the room's hunt. Otherwise the last square is
  // the closer's when it held out.
  let hunted = false;
  {
    const full = keys.find((k) => k.filled >= N && k.wrong > 0);
    if (
      full !== undefined &&
      end.t - full.t >= ms(floor("bloodhound", "huntSeconds"))
    ) {
      const board = new Map<number, boolean>();
      for (const k of keys) {
        if (k.i > full.i) break;
        if (k.letter) board.set(k.cell, k.correct);
        else board.delete(k.cell);
      }
      const wrongCells = [...board]
        .filter(([, ok]) => !ok)
        .map(([c]) => c)
        .sort((a, b) => a - b);
      const fixers = uniq(
        wrongCells.map((c) => {
          for (let i = keys.length - 1; i > full.i; i--)
            if (keys[i]!.cell === c && keys[i]!.correct) return keys[i]!.userId;
          return null;
        }),
      ).filter((u): u is string => u !== null);
      hunted = true;
      const span = end.t - full.t;
      const facts = { wrong: wrongCells.length, huntSeconds: secs(span) };
      if (fixers.length === 1)
        out.push({
          kind: "bloodhound",
          userIds: fixers,
          atSeconds: secs(end.t),
          cells: wrongCells,
          measure: span / 1000,
          facts,
        });
      else
        out.push({
          kind: "hunt",
          userIds: [],
          atSeconds: secs(end.t),
          cells: wrongCells,
          measure: span / 1000,
          facts,
        });
    }
  }
  if (!solo && !hunted && keys.length >= 2) {
    // The trailing stretch with one square to go starts at the keystroke that left it so.
    let i = keys.length - 1;
    while (i > 0 && keys[i - 1]!.toGo === 1) i--;
    if (i < keys.length - 1) {
      const held = end.t - keys[i]!.t;
      if (held >= ms(floor("closer", "heldSeconds")))
        out.push({
          kind: "closer",
          userIds: [end.userId],
          atSeconds: secs(end.t),
          cells: [end.cell],
          measure: held / 1000,
          facts: { clue: clueAt(end.cell), heldSeconds: secs(held) },
        });
    }
  }

  // The safecracker: one square, one person, right on the fourth try or later, nobody else
  // touching it.
  {
    const tries = new Map<number, { by: string; n: number; from: number }>();
    for (const k of keys) {
      const cur = tries.get(k.cell);
      if (cur !== undefined && cur.by !== k.userId) tries.delete(k.cell);
      if (!k.letter) continue;
      const mine = tries.get(k.cell) ?? { by: k.userId, n: 0, from: k.w };
      const n = mine.n + 1;
      if (k.correct) {
        if (
          k.first &&
          n >= floor("safecracker", "tries") &&
          k.w - mine.from <= ms(floor("safecracker", "withinSeconds"))
        )
          out.push({
            kind: "safecracker",
            userIds: [k.userId],
            atSeconds: secs(k.t),
            cells: [k.cell],
            measure: n,
            facts: { clue: clueAt(k.cell), tries: n },
          });
        tries.delete(k.cell);
      } else tries.set(k.cell, { by: k.userId, n, from: mine.from });
    }
  }

  // The cavalry: a first keystroke after half the grid was placed, then a real share of the rest.
  if (!solo)
    for (const u of placers) {
      const firstKey = keys.find((k) => k.userId === u)!;
      const inBefore = placements.filter((k) => k.i < firstKey.i).length;
      if (inBefore < floor("cavalry", "afterShare") * N) continue;
      const placed = placements.filter((k) => k.userId === u);
      if (placed.length < floor("cavalry", "count")) continue;
      out.push({
        kind: "cavalry",
        userIds: [u],
        atSeconds: secs(placed[placed.length - 1]!.t),
        cells: placed.map((k) => k.cell),
        measure: placed.length,
        facts: { count: placed.length, arrivedSeconds: secs(firstKey.t) },
      });
    }

  // ---------------------------------------------------------------- pairs

  if (!solo) {
    // The seesaw: two people along one answer, handing off in the order its squares went in.
    for (const w of allWords) {
      const ks = built(w);
      if (ks === null) continue;
      const who = uniq(ks.map((k) => k.userId));
      const span = ks[ks.length - 1]!.w - ks[0]!.w;
      if (
        who.length !== 2 ||
        w.cells.length < floor("seesaw", "length") ||
        span > ms(floor("seesaw", "withinSeconds"))
      )
        continue;
      const handoffs = ks.filter(
        (k, n) => n > 0 && k.userId !== ks[n - 1]!.userId,
      ).length;
      if (handoffs < floor("seesaw", "handoffs")) continue;
      out.push({
        kind: "seesaw",
        userIds: who,
        atSeconds: secs(ks[ks.length - 1]!.t),
        cells: [...w.cells],
        measure: handoffs,
        facts: {
          clue: clueOf(w),
          handoffs,
          every: handoffs === w.cells.length - 1,
        },
      });
    }

    // The pillow fight: one square, two people writing it in turn. Two right letters in a row are
    // the same letter twice, and no switch.
    {
      const byCell = new Map<number, TitleKey[]>();
      for (const k of keys) {
        if (!k.letter) continue;
        const list = byCell.get(k.cell);
        if (list === undefined) byCell.set(k.cell, [k]);
        else list.push(k);
      }
      for (const [cell, ks] of byCell) {
        let run: TitleKey[] = [];
        const flush = (): void => {
          const switches = run.length - 1;
          if (switches >= floor("pillow-fight", "switches"))
            out.push({
              kind: "pillow-fight",
              userIds: uniq(run.map((k) => k.userId)),
              atSeconds: secs(run[run.length - 1]!.t),
              cells: [cell],
              measure: switches,
              facts: { clue: clueAt(cell), writes: run.length },
            });
          run = [];
        };
        for (const k of ks) {
          const prev = run[run.length - 1];
          const pairOf = uniq(run.map((x) => x.userId));
          const turn =
            prev !== undefined &&
            k.userId !== prev.userId &&
            (pairOf.length < 2 || pairOf.includes(k.userId)) &&
            k.w - prev.w <= ms(floor("pillow-fight", "joinSeconds")) &&
            !(prev.correct && k.correct);
          if (!turn) flush();
          run.push(k);
        }
        flush();
      }
    }

    // The jinx: a square placed, and another person's same right letter in it inside a second.
    for (const k of keys) {
      if (!k.correct || k.first || k.before !== "right") continue;
      const placed = placementOf.get(k.cell)!;
      if (placed.userId === k.userId) continue;
      if (k.beforeBy !== placed.userId || k.beforeAt !== placed.t) continue;
      if (k.w - placed.w > ms(floor("jinx", "withinSeconds"))) continue;
      out.push({
        kind: "jinx",
        userIds: [placed.userId, k.userId],
        atSeconds: secs(k.t),
        cells: [k.cell],
        measure: 1000 - (k.t - placed.t),
        facts: { clue: clueAt(k.cell), gapSeconds: secs(k.t - placed.t) },
      });
    }
  }

  // ---------------------------------------------------------------- grid

  // The potluck (three or more of us in one answer) and all hands (every one of us).
  if (placers.length >= floor("potluck", "people"))
    for (const w of allWords) {
      const ks = built(w);
      if (ks === null) continue;
      const who = uniq(ks.map((k) => k.userId));
      const span = ks[ks.length - 1]!.w - ks[0]!.w;
      const window = ms(floor("potluck", "withinSeconds"));
      if (who.length < floor("potluck", "people") || span > window) continue;
      const measure = who.length + 0.9 * (1 - span / window);
      const atSeconds = secs(ks[ks.length - 1]!.t);
      if (who.length === placers.length)
        out.push({
          kind: "all-hands",
          userIds: [],
          atSeconds,
          cells: [...w.cells],
          measure,
          facts: { clue: clueOf(w), people: who.length },
        });
      else
        out.push({
          kind: "potluck",
          userIds: who,
          atSeconds,
          cells: [...w.cells],
          measure,
          facts: {
            clue: clueOf(w),
            people: who.length,
            oneEach: who.length === w.cells.length,
          },
        });
    }

  // The hinge: one letter that finished an across and a down, both five squares or more.
  {
    const byKey = new Map<number, Word[]>();
    for (const { word, key } of log.finished) {
      const list = byKey.get(key.i);
      if (list === undefined) byKey.set(key.i, [word]);
      else list.push(word);
    }
    for (const [i, ws] of byKey) {
      const across = ws.find((w) => w.direction === "across");
      const down = ws.find((w) => w.direction === "down");
      if (across === undefined || down === undefined) continue;
      if (
        across.cells.length < floor("hinge", "length") ||
        down.cells.length < floor("hinge", "length")
      )
        continue;
      const k = keys[i]!;
      out.push({
        kind: "hinge",
        userIds: [k.userId],
        atSeconds: secs(k.t),
        cells: uniq([...across.cells, ...down.cells]),
        measure: across.cells.length + down.cells.length,
        facts: { clue: clueOf(across), other: clueOf(down) },
      });
    }
  }

  // The dominoes: the most answers finished inside one window, the earliest such window.
  {
    const fin = log.finished;
    const window = ms(floor("dominoes", "windowSeconds"));
    let best: { n: number; from: number; to: number } | null = null;
    let lo = 0;
    for (let hi = 0; hi < fin.length; hi++) {
      while (fin[hi]!.key.w - fin[lo]!.key.w > window) lo++;
      const n = hi - lo + 1;
      if (best === null || n > best.n) best = { n, from: lo, to: hi };
    }
    if (best !== null && best.n >= floor("dominoes", "answers")) {
      const inIt = fin.slice(best.from, best.to + 1);
      const last = inIt[inIt.length - 1]!.key;
      out.push({
        kind: "dominoes",
        userIds: solo ? [] : uniq(inIt.map(({ key }) => key.userId)),
        atSeconds: secs(last.t),
        cells: uniq(inIt.flatMap(({ word }) => word.cells)),
        measure: best.n,
        facts: {
          answers: best.n,
          spanSeconds: secs(last.t - inIt[0]!.key.t),
        },
      });
    }
  }

  // ---------------------------------------------------------------- room

  // The second wind: a long break leads into the last sitting, a placement on each side of it.
  if (log.sittings >= 2) {
    const firstOfLast = keys.find((k) => k.sitting === log.sittings - 1)!;
    const lastBefore = keys[firstOfLast.i - 1]!;
    const gap = firstOfLast.wall - lastBefore.wall;
    const before = placements.filter((k) => k.sitting < log.sittings - 1);
    const after = placements.filter((k) => k.sitting === log.sittings - 1);
    if (
      gap >= floor("second-wind", "breakHours") * 3_600_000 &&
      before.length > 0 &&
      after.length > 0
    )
      out.push({
        kind: "second-wind",
        userIds: [],
        atSeconds: secs(firstOfLast.t),
        cells: [before[before.length - 1]!.cell, after[0]!.cell],
        measure: gap / 3_600_000,
        facts: { gapSeconds: secs(gap) },
      });
  }

  // The slow cooker: many sittings. Its squares are the first placed in each sitting, one for
  // each time we came back; a sitting that placed nothing has none.
  if (log.sittings >= floor("slow-cooker", "sittings")) {
    const firsts: number[] = [];
    for (let sit = 0; sit < log.sittings; sit++) {
      const first = placements.find((k) => k.sitting === sit);
      if (first !== undefined) firsts.push(first.cell);
    }
    out.push({
      kind: "slow-cooker",
      userIds: [],
      atSeconds: secs(end.t),
      cells: firsts,
      measure: log.sittings,
      facts: { sittings: log.sittings, wallSeconds: secs(end.wall) },
    });
  }

  // The blitz: squares a minute of play over the whole grid, a daily's only. Squares a minute do
  // not carry across grid sizes, and minis and midis read the dailies' bars until they have their
  // own. Its squares are the run's two ends: the first and last placed.
  if (log.lengthMs > 0 && N >= floor("blitz", "squares"))
    out.push({
      kind: "blitz",
      userIds: [],
      atSeconds: secs(end.t),
      cells: [placements[0]!.cell, placements[placements.length - 1]!.cell],
      measure: N / (log.lengthMs / 60000),
      facts: { squares: N, spanSeconds: secs(log.lengthMs) },
    });

  // The rush hour: the room's best minute with three or more of us in it.
  if (placers.length >= floor("rush-hour", "people")) {
    const window = ms(floor("rush-hour", "windowSeconds"));
    let best: { n: number; lo: number; hi: number } | null = null;
    let lo = 0;
    for (let hi = 0; hi < placements.length; hi++) {
      while (placements[hi]!.w - placements[lo]!.w > window) lo++;
      const who = uniq(placements.slice(lo, hi + 1).map((k) => k.userId));
      const n = hi - lo + 1;
      if (
        who.length >= floor("rush-hour", "people") &&
        (best === null || n > best.n)
      )
        best = { n, lo, hi };
    }
    if (best !== null && best.n >= floor("rush-hour", "count")) {
      const inIt = placements.slice(best.lo, best.hi + 1);
      out.push({
        kind: "rush-hour",
        userIds: [],
        atSeconds: secs(inIt[inIt.length - 1]!.t),
        cells: inIt.map((k) => k.cell),
        measure: best.n,
        facts: {
          squares: best.n,
          people: uniq(inIt.map((k) => k.userId)).length,
        },
      });
    }
  }

  // The wave: placements in a row, each by a different one of us, inside the window.
  if (placers.length >= 3) {
    const need =
      placers.length === 3
        ? floor("wave", "peopleInRoomOfThree")
        : floor("wave", "people");
    const window = ms(floor("wave", "withinSeconds"));
    let best: TitleKey[] = [];
    for (let i = 0; i < placements.length; i++) {
      const run: TitleKey[] = [];
      const seen = new Set<string>();
      for (let j = i; j < placements.length; j++) {
        const k = placements[j]!;
        if (seen.has(k.userId) || k.w - placements[i]!.w > window) break;
        seen.add(k.userId);
        run.push(k);
      }
      if (run.length > best.length) best = run;
    }
    if (best.length >= need) {
      const last = best[best.length - 1]!;
      out.push({
        kind: "wave",
        userIds:
          best.length === placers.length ? [] : best.map((k) => k.userId),
        atSeconds: secs(last.t),
        cells: best.map((k) => k.cell),
        measure: best.length,
        facts: { people: best.length, spanSeconds: secs(last.t - best[0]!.t) },
      });
    }
  }

  // The slow burn: the longest single sitting, on the wall clock, the earlier of two as long. Its
  // squares are the first and last placed in that sitting.
  {
    let longest = 0;
    let longestAt = 0;
    for (let sit = 0; sit < log.sittings; sit++) {
      const inIt = keys.filter((k) => k.sitting === sit);
      const span = inIt[inIt.length - 1]!.wall - inIt[0]!.wall;
      if (span > longest) {
        longest = span;
        longestAt = sit;
      }
    }
    const placed = placements.filter((k) => k.sitting === longestAt);
    if (longest >= floor("slow-burn", "minutes") * 60000)
      out.push({
        kind: "slow-burn",
        userIds: [],
        atSeconds: secs(end.t),
        cells: uniq(
          placed.length === 0
            ? []
            : [placed[0]!.cell, placed[placed.length - 1]!.cell],
        ),
        measure: longest / 60000,
        facts: { spanSeconds: secs(longest) },
      });
  }

  // The full house: six or more of us placed a square. Its squares are each person's first
  // placement, in the order we got in. A placement is a square's owner for good, so each wears its
  // person's colour on the finished board even if someone typed over it later.
  if (placers.length >= floor("full-house", "people"))
    out.push({
      kind: "full-house",
      userIds: [],
      atSeconds: secs(end.t),
      cells: placers.map((u) => placements.find((k) => k.userId === u)!.cell),
      measure: placers.length,
      facts: { people: placers.length },
    });

  // The veto: a check was called and voted down. It names nobody. Its squares are the wrong ones
  // the check would have marked, standing when the vote closed; none when nothing was wrong.
  for (const v of log.vetoes)
    out.push({
      kind: "veto",
      userIds: [],
      atSeconds: secs(v.t),
      cells: [...v.wrong],
      measure: 1,
      facts: {},
    });

  return out;
}
