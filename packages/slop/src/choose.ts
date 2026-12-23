// Step 6: one clue for each entry, so that the board as a whole is of the level asked for. The law is
// `levelFaults`. What is here looks for a choice that keeps it, and says what to write again when none does.
import { LEVELS, levelFaults, measureBoard } from "@crossy/protocol";
import type {
  BoardMeasure,
  Got,
  LevelFault,
  MeasuredBoard,
  SlopLevel,
  SlopSize,
} from "@crossy/protocol";
import { maskOf } from "./grids";
import { partOf, PLANNED, toughness } from "./jobs";
import { numbersFrom } from "./random";
import type { Board, Choice, Entry, Job } from "./work";

export interface Choosing {
  readonly board: Board;
  readonly size: SlopSize;
  readonly level: SlopLevel;
  readonly jobs: Readonly<Record<string, Job>>;
  readonly choices: readonly Choice[];
  readonly seed: number;
}
export interface Chosen {
  /** The key of the choice for each entry that has one. */
  readonly picked: Readonly<Record<string, string>>;
  readonly measure: BoardMeasure;
  readonly faults: Record<SlopLevel, LevelFault[]>;
  /** Entries with no clue that nothing is wrong with. */
  readonly without: readonly string[];
}

const MOVES: Readonly<Record<SlopSize, number>> = { 9: 3000, 15: 6000 };
/** One clue too many or too few of a kind, against a clue its writer liked less. */
const LEVEL_COST = 12;
const GAPS = 0.09;
const SAME_OPENING = 3;

const ORDINARY = new Set(
  "about after also away back been before being big both came come comes does down each even ever every first from gets give gives goes going good have hers here into it's just keep kind know last less like little long look made make makes many maybe more most much must need never next once only other over part people person place put puts said same say says show some something sort still such take takes than that that's their them then there these they thing things this those time turn under used very want well went were what when where which while who whose will with without word words work would year your you're one's".split(
    " ",
  ),
);
const mainWords = (text: string): string[] => [
  ...new Set(
    (text.toLowerCase().match(/[a-z']+/g) ?? [])
      .filter((w) => w.length > 3 && !ORDINARY.has(w))
      .map((w) => w.replace(/'s$/, "").replace(/s$/, "")),
  ),
];
const opening = (text: string): string | null =>
  text.split(" ").length > 2 ? (/^[A-Za-z']+/.exec(text)?.[0] ?? null) : null;

const namesOf = (board: Board): Set<string> =>
  new Set(board.entries.filter((e) => e.fewKnow).map((e) => e.id));

/** How far a board is from a level, in clues. Zero is of the level. */
function distance(m: BoardMeasure, level: SlopLevel, size: SlopSize): number {
  const limits = LEVELS[level][size];
  const outside = (
    n: number,
    [least, most]: readonly [number, number],
  ): number => Math.max(0, Math.ceil(least) - n, n - Math.floor(most));
  const share = ([least, most]: readonly [number, number]) =>
    [(least * m.clues) / 100, (most * m.clues) / 100] as const;
  return (
    outside(m.once, share(limits.once)) +
    outside(m.hard, share(limits.hard)) +
    outside(m.joined, limits.joined) +
    Math.max(0, limits.waysIn - m.fewestWaysIn)
  );
}

export function chooseClues(asked: Choosing): Chosen {
  const { board, size, level, jobs, choices, seed } = asked;
  const { entries } = board;
  const clean = entries.map((e) =>
    choices.filter(
      (c) => c.id === e.id && c.faults?.length === 0 && c.got !== null,
    ),
  );
  const mask = maskOf(board.rows);
  const names = namesOf(board);
  // An entry with no clue yet is counted as if the next one will do its job.
  const missing = entries.map((e): Got => PLANNED[jobs[e.id] ?? "WAY IN"]);
  const at = new Array<number>(entries.length).fill(0);
  const measured = (): MeasuredBoard => ({
    mask,
    names,
    got: new Map(
      entries.map((e, i) => [e.id, clean[i]![at[i]!]?.got ?? missing[i]!]),
    ),
  });

  const own = clean.map((list, i) =>
    list.map((c) => {
      const { id, theme } = entries[i]!;
      const job = jobs[id];
      const missed = job !== undefined && PLANNED[job] !== c.got ? 0.8 : 0;
      // The theme is what the puzzle is about, so there its writer's own order decides.
      return theme
        ? c.rank * 2.5 + c.doubts * 1.5
        : c.rank + c.doubts * 1.5 + missed;
    }),
  );
  const words = clean.map((list) => list.map((c) => mainWords(c.text)));
  const opens = clean.map((list) => list.map((c) => opening(c.text)));
  const gaps = clean.map((list) => list.map((c) => c.text.includes("___")));
  const mostGaps = Math.max(1, Math.round(GAPS * entries.length));

  const cost = (): number => {
    let sum =
      distance(measureBoard(measured(), size), level, size) * LEVEL_COST;
    let blank = 0;
    const seen = new Map<string, number>();
    const opened = new Map<string, number>();
    for (let i = 0; i < entries.length; i += 1) {
      const pick = at[i]!;
      if (clean[i]!.length === 0) continue;
      sum += own[i]![pick]!;
      if (gaps[i]![pick]) blank += 1;
      for (const w of words[i]![pick]!) {
        const n = seen.get(w) ?? 0;
        if (n > 0) sum += 3;
        seen.set(w, n + 1);
      }
      const first = opens[i]![pick];
      if (first) {
        const n = opened.get(first) ?? 0;
        if (n >= SAME_OPENING) sum += 1.5;
        opened.set(first, n + 1);
      }
    }
    return sum + Math.max(0, blank - mostGaps) * 3;
  };

  own.forEach((costs, i) => {
    at[i] = Math.max(0, costs.indexOf(Math.min(...costs)));
  });
  const movable = entries.flatMap((_, i) => (clean[i]!.length > 1 ? [i] : []));
  const rand = numbersFrom(seed);
  let now = cost();
  let best = now;
  let kept = [...at];
  for (let move = 0; move < MOVES[size] && movable.length > 0; move += 1) {
    const i = movable[Math.floor(rand() * movable.length)]!;
    const was = at[i]!;
    at[i] =
      (was + 1 + Math.floor(rand() * (clean[i]!.length - 1))) %
      clean[i]!.length;
    const next = cost();
    // Early on a worse board is sometimes kept, so the search can cross from one shape to another.
    const heat = 6 * (1 - move / MOVES[size]) ** 2;
    if (next <= now || rand() < Math.exp((now - next) / Math.max(heat, 0.01)))
      now = next;
    else at[i] = was;
    if (now < best) [best, kept] = [now, [...at]];
  }
  kept.forEach((pick, i) => (at[i] = pick));

  const final = measured();
  return {
    picked: Object.fromEntries(
      entries.flatMap((e, i) =>
        clean[i]!.length > 0 ? [[e.id, clean[i]![at[i]!]!.key]] : [],
      ),
    ),
    measure: measureBoard(final, size),
    faults: levelFaults(final, size),
    without: entries.filter((_, i) => clean[i]!.length === 0).map((e) => e.id),
  };
}

/** Written again as well as those that are needed, since some will miss. A tough clue misses most. */
const SPARE = { tough: 1, other: 0.25 };

/**
 * Which entries to write again, and to what job, so the board can be of its level: the worst hard clue
 * becomes a way in, a way in a stretch. One is turned at a time until the board would do.
 */
export function turnJobs(
  asked: Omit<Choosing, "seed"> & Pick<Chosen, "picked">,
): Map<string, Job> {
  const { board, size, level, jobs, choices, picked } = asked;
  const { entries } = board;
  const mask = maskOf(board.rows);
  const names = namesOf(board);
  const got = new Map(
    entries.map((e): [string, Got] => [
      e.id,
      choices.find((c) => c.key === picked[e.id])?.got ??
        PLANNED[jobs[e.id] ?? "WAY IN"],
    ]),
  );
  const turned = new Map<string, Job>();
  const left = (): Entry[] => entries.filter((e) => !turned.has(e.id));
  const near = (e: Entry): number =>
    e.crosses.filter((id) => got.get(id) === "hard").length;
  const inPart = (e: Entry): number =>
    entries.filter(
      (x) => got.get(x.id) === "once" && partOf(x, size) === partOf(e, size),
    ).length;
  const most = (
    list: Entry[],
    worth: (e: Entry) => number,
  ): Entry | undefined =>
    list.reduce<Entry | undefined>(
      (a, b) => (a === undefined || worth(b) > worth(a) ? b : a),
      undefined,
    );
  const turn = (e: Entry | undefined, job: Job): boolean => {
    if (e === undefined) return false;
    turned.set(e.id, job);
    got.set(e.id, PLANNED[job]);
    return true;
  };

  const step = (fault: LevelFault): boolean => {
    switch (fault) {
      case "tooFewHard":
      case "tooFewJoined": {
        // Round what is hard already, then what was planned to be, then whatever would take it best. One
        // that was tried many times is not going to be.
        const able = left().filter(
          (e) => got.get(e.id) !== "hard" && !e.name && !e.fewKnow && !e.theme,
        );
        return turn(
          most(
            able,
            (e) =>
              Math.min(near(e), 2) * 3.5 +
              (jobs[e.id] === "TOUGH" ? 3 : 0) +
              toughness(e) / 8 -
              choices.filter((c) => c.id === e.id).length / 6,
          ),
          "TOUGH",
        );
      }
      case "tooManyHard":
      case "tooManyJoined":
        return turn(
          most(
            left().filter((e) => got.get(e.id) === "hard"),
            near,
          ),
          "WAY IN",
        );
      case "tooFewAtOnce":
      case "tooFewWaysIn": {
        const slow = left().filter((e) => got.get(e.id) !== "once");
        const free = slow.filter((e) => jobs[e.id] !== "TOUGH");
        return turn(
          most(free.length > 0 ? free : slow, (e) => near(e) * 0.5 - inPart(e)),
          "WAY IN",
        );
      }
      case "tooManyAtOnce": {
        const quick = left().filter(
          (e) => got.get(e.id) === "once" && !e.name && !e.fewKnow,
        );
        return turn(
          most(
            quick,
            (e) => inPart(e) + (jobs[e.id] === "WAY IN" ? 0 : 4) - near(e),
          ),
          "STRETCH",
        );
      }
      case "namesCross":
        return false;
    }
  };

  const faults = (): LevelFault[] =>
    levelFaults({ mask, got, names }, size)[level];
  let last: LevelFault | undefined;
  for (let i = 0; i < entries.length; i += 1) {
    const [fault] = faults().filter((f) => f !== "namesCross");
    if (fault === undefined) break;
    last = fault;
    if (!step(fault)) break;
  }
  if (last !== undefined)
    for (
      let spare = Math.ceil(
        turned.size *
          (last === "tooFewHard" || last === "tooFewJoined"
            ? SPARE.tough
            : SPARE.other),
      );
      spare > 0;
      spare -= 1
    )
      if (!step(last)) break;
  return turned;
}
