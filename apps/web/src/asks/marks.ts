// The asks that wait for the reader in a room, and which clues they mark (design/solve/ASKING.md A11 to
// A15). Pure. The list is the server's, renewed by the `asked` notice. Whether a clue is filled in is
// decided by the app's own live board, so a mark goes and comes back with the letters, but for a clue that
// was filled in when it was asked about: that one waits until the reader has been on it.
import { askGone, isFilledIn } from "@crossy/protocol";
import type { ClueAsk, EndAsksRequest } from "@crossy/protocol";
import type { Clue, Puzzle } from "../domain/types";

export type ClueKey = string;
export const clueKey = (clue: Pick<Clue, "number" | "direction">): ClueKey =>
  `${clue.direction}-${clue.number}`;

export const clueFilled = (
  clue: { readonly cells: readonly number[] },
  filled: ReadonlySet<number>,
): boolean => isFilledIn(clue.cells.map((cell) => filled.has(cell)));

const same = (a: ClueAsk, b: ClueAsk): boolean =>
  a.by.userId === b.by.userId && clueKey(a.clue) === clueKey(b.clue);

/** One ask, in place of an earlier one by the same person about the same clue. */
export const putAsk = (
  asks: readonly ClueAsk[],
  ask: ClueAsk,
): readonly ClueAsk[] => [ask, ...asks.filter((one) => !same(one, ask))];

/** What the server answered, with the notices that came while it was being asked. */
export const readOver = (
  read: readonly ClueAsk[],
  heard: readonly ClueAsk[],
): readonly ClueAsk[] => heard.reduce(putAsk, read);

const lastAsked = (about: readonly ClueAsk[]): string =>
  about.reduce(
    (latest, { askedAt }) =>
      Date.parse(askedAt) > Date.parse(latest) ? askedAt : latest,
    about[0]!.askedAt,
  );

const aboutClue = (
  asks: readonly ClueAsk[],
  clue: Pick<Clue, "number" | "direction">,
): readonly ClueAsk[] =>
  asks.filter((one) => clueKey(one.clue) === clueKey(clue));

/** When a clue was last asked about, for the server to end what the reader has been on (A13). Null when
 * nothing about the clue waits for that: one asked about while it was open goes with its letters. */
export function latestVisit(
  asks: readonly ClueAsk[],
  clue: Pick<Clue, "number" | "direction">,
): string | null {
  const about = aboutClue(asks, clue);
  return about.some((one) => one.wasFilled) ? lastAsked(about) : null;
}

/** Each clue once, with when it was last asked about, for the server to end all of it (A26). */
export const latestOfEach = (
  asks: readonly ClueAsk[],
): readonly EndAsksRequest[] =>
  [...new Map(asks.map(({ clue }) => [clueKey(clue), clue])).values()].map(
    (clue) => ({
      clue: { number: clue.number, direction: clue.direction },
      askedAt: lastAsked(aboutClue(asks, clue)),
    }),
  );

/** Without the asks whose clue the reader has been on. `visits` is the last ask each visit answers. */
export const notVisited = (
  asks: readonly ClueAsk[],
  visits: ReadonlyMap<ClueKey, string>,
): readonly ClueAsk[] =>
  visits.size === 0
    ? asks
    : asks.filter((one) => {
        const visit = visits.get(clueKey(one.clue));
        return visit === undefined || !askGone(one, visit);
      });

/** Whether an ask still waits, by the reader's own board (A13). */
export const askWaits = (
  ask: Pick<ClueAsk, "wasFilled">,
  isFilled: boolean,
): boolean => ask.wasFilled || !isFilled;

/** The marked clues, each with everybody whose ask about it waits, the latest first. */
export function askMarks(
  asks: readonly ClueAsk[],
  puzzle: Pick<Puzzle, "acrossClues" | "downClues">,
  filled: ReadonlySet<number>,
): ReadonlyMap<ClueKey, readonly ClueAsk[]> {
  const marks = new Map<ClueKey, ClueAsk[]>();
  if (asks.length === 0) return marks;
  const clues = new Map(
    [...puzzle.acrossClues, ...puzzle.downClues].map((clue) => [
      clueKey(clue),
      clue,
    ]),
  );
  for (const ask of asks) {
    const key = clueKey(ask.clue);
    const clue = clues.get(key);
    if (clue === undefined || !askWaits(ask, clueFilled(clue, filled)))
      continue;
    const group = marks.get(key);
    if (group === undefined) marks.set(key, [ask]);
    else group.push(ask);
  }
  for (const group of marks.values())
    group.sort((a, b) => Date.parse(b.askedAt) - Date.parse(a.askedAt));
  return marks;
}
