// The titles (design/post-game/ENDGAME.md section 5.9; vectors/endgame/titles), version 2. A room's
// moments, chosen once beside its picks: `titleRoom` replays the log and finds every candidate
// over its kind's floor (titles-detect.ts), and `chooseTitles` decides which play and in what
// order. titles-body.ts gives each its name and line.
//
// The selection:
//
// 1. Keep each candidate that reaches its kind's bar in the room's bucket (TITLE_BARS).
// 2. Rank by the moment's rarity, rarest first: the share of real rooms whose best of the kind was
//    at least as strong. A tie goes to the earlier moment, then the catalogue's order.
// 3. Take from the top under four guards: no kind twice; no story twice (kinds that tell one
//    moment); no card more than half of whose squares are already lifted; and in a room of three
//    or more, no card that names only people already named.
// 4. Stop at the room's cap: two alone, three for a pair, four for three to five people, five for
//    six or more. A room that earned fewer gets fewer; nothing pads.
// 5. Don't leave one out: when the picks name every placer but one, and that person has a
//    candidate over its bar, their best takes the place of the lowest pick whose people are
//    named without it (or is added, when a place is free). In a pair a title naming both comes
//    before one naming one. Someone who earned nothing stays out.
// 6. Play them rarest last; a tie in rarity plays the earlier first.
//
// INV-9 by the endgame-is-pure boundary rule. INV-6: a title has no field a letter could ride in
// (title.ts).

import type { Solution, SolveEvent } from "@crossy/engine";
import { TITLE_BARS, TITLE_KINDS, TITLE_RULES } from "./numbers";
import type { TitleBar, TitleBars } from "./numbers";
import type { CheckRow, VoteRow } from "./pick-moments";
import type { Word } from "./play-log";
import type { Title, TitleCandidate, TitleKind, Titles } from "./title";
import { detect } from "./titles-detect";
import { titleLog } from "./titles-log";

/** What `titles` reads: the picker's inputs, the room's members, and the grid's shape. */
export interface TitleInputs {
  readonly events: readonly SolveEvent[];
  readonly solution: Solution;
  readonly words: readonly Word[];
  readonly checks: readonly CheckRow[];
  readonly votes: readonly VoteRow[];
  /** Members when the game completed. */
  readonly members: readonly string[];
  /** Squares are numbered row by row: square `r * cols + c`. */
  readonly grid: { readonly rows: number; readonly cols: number };
}

/** A room as the selection reads it: who placed a square, the grid's size, its candidates. */
export interface TitleRoom {
  /** People who placed a square, in the order of their first. */
  readonly placers: readonly string[];
  /** The grid's playable squares. */
  readonly squares: number;
  /** In time order, then the catalogue's, then the first square, then the first person. */
  readonly candidates: readonly TitleCandidate[];
}

const ORDER = new Map<TitleKind, number>(
  TITLE_KINDS.map((k, i) => [k.kind, i]),
);
const STORY = new Map<TitleKind, string | null>(
  TITLE_KINDS.map((k) => [k.kind, k.story]),
);
const order = (k: TitleKind): number => ORDER.get(k) ?? ORDER.size;
/** By code unit, never by locale (INV-1). */
const byString = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Every candidate of a completed room, and the room's placers and size. Total over any log. */
export function titleRoom(input: TitleInputs): TitleRoom {
  const log = titleLog(
    input.events,
    input.solution,
    input.words,
    input.checks,
    input.votes,
  );
  const candidates = detect(log, input.members.length).sort(
    (a, b) =>
      a.atSeconds - b.atSeconds ||
      order(a.kind) - order(b.kind) ||
      (a.cells[0] ?? -1) - (b.cells[0] ?? -1) ||
      byString(a.userIds[0] ?? "", b.userIds[0] ?? ""),
  );
  return { placers: log.placers, squares: log.squares, candidates };
}

/** The bucket a room reads its bars in: `<solo|pair|group>/<mini|midi|daily>`. */
export function titleBucket(placers: number, squares: number): string {
  const room = placers <= 1 ? "solo" : placers === 2 ? "pair" : "group";
  const grid = squares <= 50 ? "mini" : squares <= 140 ? "midi" : "daily";
  return `${room}/${grid}`;
}

function barOf(
  bars: TitleBars,
  room: Pick<TitleRoom, "placers" | "squares">,
  kind: TitleKind,
): TitleBar | undefined {
  const name = bars.buckets[titleBucket(room.placers.length, room.squares)];
  return name === undefined ? undefined : bars.tables[name]?.kinds[kind];
}

/** Whether a candidate reaches its kind's bar in the room's bucket. */
export function titleQualifies(
  bars: TitleBars,
  room: Pick<TitleRoom, "placers" | "squares">,
  c: TitleCandidate,
): boolean {
  const row = barOf(bars, room, c.kind);
  return row !== undefined && (row.bar === null || c.measure >= row.bar);
}

/** A moment's rarity: the smallest share of rooms whose best it reaches, its bar's rate at most. */
function rarity(row: TitleBar, measure: number): number {
  let r = Math.max(row.rate, 1e-6);
  for (const [share, value] of row.cuts)
    if (measure >= value && share < r) r = share;
  return r;
}

const capFor = (placers: number): number => {
  const { caps } = TITLE_RULES;
  return placers <= 1
    ? caps.alone
    : placers === 2
      ? caps.pair
      : placers < caps.crowdFrom
        ? caps.group
        : caps.crowd;
};

const asTitle = (c: TitleCandidate): Title =>
  ({
    kind: c.kind,
    userIds: c.userIds,
    atSeconds: c.atSeconds,
    cells: c.cells,
    facts: c.facts,
  }) as Title;

interface Ranked {
  readonly c: TitleCandidate;
  readonly r: number;
}

/** The titles that play, in playing order: rarest last. */
export function chooseTitles(room: TitleRoom, bars: TitleBars): Title[] {
  const { placers } = room;
  const cap = capFor(placers.length);
  const small = placers.length <= 2;
  const ranked: Ranked[] = room.candidates
    .filter((c) => titleQualifies(bars, room, c))
    .map((c) => ({ c, r: rarity(barOf(bars, room, c.kind)!, c.measure) }))
    .sort(
      (a, b) =>
        a.r - b.r ||
        a.c.atSeconds - b.c.atSeconds ||
        order(a.c.kind) - order(b.c.kind) ||
        b.c.measure - a.c.measure ||
        (a.c.cells[0] ?? -1) - (b.c.cells[0] ?? -1),
    );

  let picks: Ranked[] = [];
  const lifted = new Set<number>();
  const named = new Set<string>();
  const kinds = new Set<TitleKind>();
  const stories = new Set<string>();
  for (const x of ranked) {
    if (picks.length >= cap) break;
    const { c } = x;
    const story = STORY.get(c.kind) ?? null;
    if (kinds.has(c.kind)) continue;
    if (story !== null && stories.has(story)) continue;
    if (
      c.cells.length > 0 &&
      c.cells.filter((cell) => lifted.has(cell)).length * 2 > c.cells.length
    )
      continue;
    if (
      !small &&
      c.userIds.length > 0 &&
      c.userIds.every((u) => named.has(u))
    )
      continue;
    picks.push(x);
    kinds.add(c.kind);
    if (story !== null) stories.add(story);
    for (const u of c.userIds) named.add(u);
    for (const cell of c.cells) lifted.add(cell);
  }

  // Don't leave one out.
  const left = placers.filter((u) => !named.has(u));
  if (placers.length >= 2 && left.length === 1) {
    const one = left[0]!;
    let rest = picks;
    if (picks.length >= cap) {
      let out = picks.length - 1;
      for (let i = picks.length - 1; i >= 0; i--) {
        const others = picks.filter((_, j) => j !== i);
        if (
          picks[i]!.c.userIds.every((u) =>
            others.some((o) => o.c.userIds.includes(u)),
          )
        ) {
          out = i;
          break;
        }
      }
      rest = picks.filter((_, j) => j !== out);
    }
    const theirs = ranked.filter((x) => x.c.userIds.includes(one));
    const both = (x: Ranked): boolean =>
      placers.every((u) => x.c.userIds.includes(u));
    const options =
      placers.length === 2
        ? [...theirs.filter(both), ...theirs.filter((x) => !both(x))]
        : theirs;
    const restKinds = new Set(rest.map((x) => x.c.kind));
    const restStories = new Set(rest.map((x) => STORY.get(x.c.kind) ?? null));
    const best = options.find((x) => {
      const story = STORY.get(x.c.kind) ?? null;
      return (
        !restKinds.has(x.c.kind) && (story === null || !restStories.has(story))
      );
    });
    if (best !== undefined) picks = [...rest, best];
  }

  return picks
    .sort(
      (a, b) =>
        b.r - a.r ||
        a.c.atSeconds - b.c.atSeconds ||
        order(a.c.kind) - order(b.c.kind),
    )
    .map((x) => asTitle(x.c));
}

/** A completed room's titles, chosen once with `bars` (the shipped TITLE_BARS by default). */
export function titles(input: TitleInputs, bars: TitleBars = TITLE_BARS): Titles {
  const room = titleRoom(input);
  return {
    solo: room.placers.length <= 1,
    reveal: chooseTitles(room, bars),
  };
}
