// What is left to do on a puzzle, entry by entry: one group each, the most pressing first. Pure.
import { wordsLeft } from "../autofill/entries";
import type { EntryView, PuzzleView, Survey } from "../contracts";

export type TodoGroup = "stuck" | "few" | "empty" | "suggested" | "noClue";
export interface TodoRow {
  readonly entry: EntryView;
  /** How many words fit, for an entry that is not filled. Null when it is not known yet. */
  readonly words: number | null;
}
export interface Todo {
  readonly groups: readonly { id: TodoGroup; rows: readonly TodoRow[] }[];
  /** Every row: how many things are left. */
  readonly left: number;
  /** Nothing has been put in the grid. */
  readonly notStarted: boolean;
}

/** Few enough that an entry is worth seeing to first. */
const FEW = 10;

export function todoOf(
  { entries, numbers, slices }: PuzzleView,
  survey: Survey | null,
): Todo {
  const known = new Map(
    (survey === null ? [] : wordsLeft(survey, { entries })).map(
      ({ entry, words }) => [entry, words],
    ),
  );
  const groupOf = (entry: EntryView): TodoGroup | null => {
    if (entry.letters === null) {
      const words = known.get(entry);
      if (words === undefined) return "empty";
      return words === 0 ? "stuck" : words <= FEW ? "few" : "empty";
    }
    if (entry.squares.some((square) => slices.suggested.has(square)))
      return "suggested";
    return entry.clue === null ? "noClue" : null;
  };
  const rows = new Map<TodoGroup, TodoRow[]>(
    (["stuck", "few", "empty", "suggested", "noClue"] as const).map((id) => [
      id,
      [],
    ]),
  );
  for (const entry of entries) {
    const group = groupOf(entry);
    if (group !== null)
      rows.get(group)!.push({ entry, words: known.get(entry) ?? null });
  }
  for (const id of ["few", "empty"] as const)
    rows.get(id)!.sort((a, b) => (a.words ?? 0) - (b.words ?? 0));
  const groups = [...rows]
    .filter(([, list]) => list.length > 0)
    .map(([id, list]) => ({ id, rows: list }));
  return {
    groups,
    left: groups.reduce((n, { rows }) => n + rows.length, 0),
    notStarted: numbers.blackSquares === 0 && numbers.filledSquares === 0,
  };
}
