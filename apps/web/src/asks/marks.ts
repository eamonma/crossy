// The asks that wait for the reader in a room, and which clues they mark (design/solve/ASKING.md A11 to
// A15). Pure. The list is the server's, renewed by the `asked` notice; whether a clue is filled in is
// decided by the app's own live board, so a mark goes and comes back with the letters.
import { isFilledIn } from "@crossy/protocol";
import type { ClueAsk } from "@crossy/protocol";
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

/** The marked clues, each with everybody who asked about it, the latest first. */
export function askMarks(
  asks: readonly ClueAsk[],
  puzzle: Pick<Puzzle, "acrossClues" | "downClues">,
  filled: ReadonlySet<number>,
): ReadonlyMap<ClueKey, readonly ClueAsk[]> {
  const marks = new Map<ClueKey, ClueAsk[]>();
  if (asks.length === 0) return marks;
  const open = new Set(
    [...puzzle.acrossClues, ...puzzle.downClues]
      .filter((clue) => !clueFilled(clue, filled))
      .map(clueKey),
  );
  for (const ask of asks) {
    const key = clueKey(ask.clue);
    if (!open.has(key)) continue;
    const group = marks.get(key);
    if (group === undefined) marks.set(key, [ask]);
    else group.push(ask);
  }
  for (const group of marks.values())
    group.sort((a, b) => Date.parse(b.askedAt) - Date.parse(a.askedAt));
  return marks;
}
