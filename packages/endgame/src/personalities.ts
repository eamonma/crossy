// The personalities' rules and the choice between them (design/post-game/PERSONALITIES.md;
// vectors/endgame/personalities). Read from the ceremony's own inputs and its one replay of the log
// (titles-log.ts), so a placement, a sitting and a finished game mean here what they mean there.
//
// A rule holds one person's numbers against fixed ones. The workhorse alone sets two people's
// counts side by side. Shares are tested by multiplying whole numbers, never by dividing.
//
// INV-9 by the endgame-is-pure boundary rule. INV-6: the solution and the typed letters go in, and
// a kind, a clue and whole numbers come out (personality.ts).

import { PERSONALITY_RULES } from "./numbers";
import type { PersonalityRule } from "./numbers";
import type {
  Personality,
  PersonalityFacts,
  PersonalityKind,
} from "./personality";
import type { Word } from "./play-log";
import type { TitleInputs } from "./titles";
import { titleLog } from "./titles-log";
import type { TitleKey } from "./titles-log";

const ORDER = new Map(PERSONALITY_RULES.kinds.map((k, i) => [k.kind, i]));

/** One person who placed a square, and every kind they meet, in the table's order. */
export interface PersonMet {
  readonly userId: string;
  readonly met: readonly Personality[];
}

function bar(kind: PersonalityKind, name: string): number {
  const value = PERSONALITY_RULES.kinds.find((k) => k.kind === kind)?.bar[name];
  if (typeof value !== "number") throw new Error(`no number ${kind}.${name}`);
  return value;
}
function share(kind: PersonalityKind, name: string): readonly [number, number] {
  const value = PERSONALITY_RULES.kinds.find((k) => k.kind === kind)?.bar[name];
  if (value === undefined || typeof value === "number")
    throw new Error(`no share ${kind}.${name}`);
  return value;
}
/** Whether `part` is at least the share `[a, b]` of `whole`, exactly. */
const atLeast = (
  part: number,
  whole: number,
  [a, b]: readonly [number, number],
): boolean => part * b >= whole * a;

/** The least length of a long answer: the ceremony's, among the grid's longest and never short. */
function longFrom(words: readonly Word[]): number {
  const lengths = words.map((w) => w.cells.length).sort((a, b) => b - a);
  const among = bar("top-billing", "amongLongest");
  return Math.max(
    bar("top-billing", "length"),
    lengths[Math.min(lengths.length, among) - 1] ?? 0,
  );
}

/**
 * Everyone who placed a square, in the order of their first, with every kind they meet. Empty for an
 * unfinished game and for one that a single person placed. Total over any log.
 */
export function personalitiesMet(input: TitleInputs): PersonMet[] {
  const log = titleLog(
    input.events,
    input.solution,
    input.words,
    input.checks,
    input.votes,
  );
  const { placements, placers, sittings } = log;
  if (!log.complete || placers.length < 2) return [];

  const { rows, cols } = input.grid;
  const total = placements.length;
  const { enough } = PERSONALITY_RULES;
  const order = new Map(placements.map((k, i) => [k.cell, i]));
  const squaresOf = new Map<string, TitleKey[]>(placers.map((u) => [u, []]));
  for (const k of placements) squaresOf.get(k.userId)!.push(k);
  const counts = [...squaresOf.values()].map((mine) => mine.length);
  const sittingsOf = new Map(
    placers.map((u) => [
      u,
      new Set(log.keys.filter((k) => k.userId === u).map((k) => k.sitting))
        .size,
    ]),
  );
  /** Each answer as the people who placed it, first square to last. */
  const answers = log.words.map((word) => ({
    length: word.cells.length,
    by: word.cells
      .map((c) => log.placementOf.get(c))
      .filter((k) => k !== undefined)
      .sort((a, b) => a.i - b.i)
      .map((k) => k.userId),
  }));
  const long = longFrom(log.words);
  const down = Math.ceil(rows / 2);
  const across = Math.ceil(cols / 2);
  const rowOf = (cell: number): number => Math.floor(cell / cols);

  return placers.map((userId): PersonMet => {
    const mine = squaresOf.get(userId)!;
    const count = mine.length;
    const typed = log.keys.filter((k) => k.userId === userId && k.letter);
    const met: Personality[] = [];
    const meets = <K extends PersonalityKind>(
      kind: K,
      facts: PersonalityFacts[K],
    ): void => {
      met.push({ userId, kind, facts } as Personality);
    };

    const everySitting = sittingsOf.get(userId) === sittings;
    const sat = sittings >= bar("regular", "sittings");
    const clued = mine.find((k) => log.through.has(k.cell));
    if (
      count <= bar("cameo", "atMost") &&
      !(sat && everySitting) &&
      clued !== undefined
    ) {
      const word = log.through.get(clued.cell)![0]!;
      meets("cameo", {
        count,
        clue: { number: word.number, direction: word.direction },
      });
    }

    const stretches = new Array<number>(bar("metronome", "stretches")).fill(0);
    for (const k of mine)
      stretches[Math.floor((order.get(k.cell)! * stretches.length) / total)]!++;
    const each = Math.min(...stretches);
    if (
      total >= bar("metronome", "squares") &&
      each > 0 &&
      atLeast(each, count, share("metronome", "share"))
    )
      meets("metronome", { each });

    if (
      sat &&
      everySitting &&
      placers.some((u) => sittingsOf.get(u)! < sittings)
    )
      meets("regular", { sittings });

    const quarters = [0, 0, 0, 0];
    for (const k of mine)
      quarters[
        (rowOf(k.cell) < down ? 0 : 2) + (k.cell % cols < across ? 0 : 1)
      ]!++;
    const fullest = Math.max(...quarters);
    if (count >= enough && atLeast(fullest, count, share("homebody", "share")))
      meets("homebody", { here: fullest, count });

    if (count >= enough && typed.every((k) => k.correct))
      meets("steady-hand", { count });

    if (
      count >= enough &&
      typed.length >= bar("scribbler", "lettersEach") * count
    )
      meets("scribbler", { letters: typed.length });

    const after = mine.filter((k) =>
      atLeast(order.get(k.cell)!, total, share("late-bloomer", "done")),
    ).length;
    if (
      count >= enough &&
      atLeast(after, count, share("late-bloomer", "share"))
    )
      meets("late-bloomer", { after, count });
    const before = mine.filter(
      (k) => !atLeast(order.get(k.cell)!, total, share("early-bird", "done")),
    ).length;
    if (count >= enough && atLeast(before, count, share("early-bird", "share")))
      meets("early-bird", { before, count });

    if (
      placers.length >= bar("workhorse", "placers") &&
      count >= enough &&
      count === Math.max(...counts) &&
      Math.min(...counts) < count
    )
      meets("workhorse", { count });

    const begun = answers.filter(
      ({ by }) => by[0] === userId && by.at(-1) !== userId,
    ).length;
    if (
      begun >= bar("opening-act", "answers") &&
      atLeast(begun, count, share("opening-act", "share"))
    )
      meets("opening-act", { answers: begun });
    const ended = answers.filter(
      ({ by }) => by.length > 0 && by[0] !== userId && by.at(-1) === userId,
    ).length;
    if (
      ended >= bar("meddler", "answers") &&
      atLeast(ended, count, share("meddler", "share"))
    )
      meets("meddler", { answers: ended });

    const [a, b] = share("wanderer", "share");
    if (
      count >= enough &&
      quarters.every((n) => n > 0) &&
      fullest * b <= count * a
    )
      meets("wanderer", {
        rows: new Set(mine.map((k) => rowOf(k.cell))).size,
        count: rows,
      });

    const theirs = ({ by }: { by: readonly string[] }): number =>
      by.filter((u) => u === userId).length;
    const led = answers.filter(
      (w) => w.length >= long && theirs(w) * 2 > w.length,
    ).length;
    if (led >= bar("top-billing", "answers"))
      meets("top-billing", { answers: led });

    meets("all-rounder", {
      answers: answers.filter((w) => theirs(w) > 0).length,
    });
    met.sort((a, b) => ORDER.get(a.kind)! - ORDER.get(b.kind)!);
    return { userId, met };
  });
}

/** The rarest of the kinds a person meets; a tie goes to the table's order. */
export function choosePersonality(
  met: readonly PersonalityKind[],
  table: readonly Pick<
    PersonalityRule,
    "kind" | "rate"
  >[] = PERSONALITY_RULES.kinds,
): PersonalityKind | undefined {
  let best: Pick<PersonalityRule, "kind" | "rate"> | undefined;
  for (const row of table)
    if (met.includes(row.kind) && (best === undefined || row.rate < best.rate))
      best = row;
  return best?.kind;
}

/** One personality for everyone who placed a square, in the order of their first. */
export function personalities(input: TitleInputs): Personality[] {
  return personalitiesMet(input).map(({ met }) => {
    const kind = choosePersonality(met.map((p) => p.kind));
    return met.find((p) => p.kind === kind)!;
  });
}
