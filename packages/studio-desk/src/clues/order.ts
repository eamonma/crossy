// The orders a maker can work through clues in, and what is left to do.
import { Copy } from "@crossy/copy/studio";
import { clueState, recordOf } from "@crossy/clues";
import type { Answers, ClueState, EntryView } from "@crossy/clues";

export type ClueOrder = "number" | "toWrite" | "theme";
export const CLUE_ORDERS: readonly ClueOrder[] = ["number", "toWrite", "theme"];

export type GroupId = "across" | "down" | "theme" | "rest" | ClueState;
export interface EntryGroup {
  readonly id: GroupId;
  /** Indexes into the puzzle's entries. */
  readonly entries: readonly number[];
}

/** Most to do first. */
const BY_WORK: readonly ClueState[] = [
  "noClue",
  "suggested",
  "warning",
  "draft",
  "final",
  "notFilled",
];

export function groupEntries(
  entries: readonly EntryView[],
  states: readonly ClueState[],
  order: ClueOrder,
): EntryGroup[] {
  const all = entries.map((_, i) => i);
  const pick = (id: GroupId, keep: (i: number) => boolean): EntryGroup => ({
    id,
    entries: all.filter(keep),
  });
  const groups =
    order === "toWrite"
      ? BY_WORK.map((state) => pick(state, (i) => states[i] === state))
      : order === "theme"
        ? [
            {
              id: "theme" as const,
              entries: [
                ...all.filter(
                  (i) => entries[i]!.themeEntry && !entries[i]!.revealer,
                ),
                ...all.filter((i) => entries[i]!.revealer),
              ],
            },
            pick(
              "rest",
              (i) => !entries[i]!.themeEntry && !entries[i]!.revealer,
            ),
          ]
        : [
            pick("across", (i) => entries[i]!.dir === "across"),
            pick("down", (i) => entries[i]!.dir === "down"),
          ];
  return groups.filter((group) => group.entries.length > 0);
}

export interface ClueCounts {
  readonly total: number;
  readonly noClue: number;
  readonly suggested: number;
  readonly warning: number;
  readonly draft: number;
  readonly final: number;
  readonly notFilled: number;
}
export function countStates(states: readonly ClueState[]): ClueCounts {
  const counts = {
    total: states.length,
    noClue: 0,
    suggested: 0,
    warning: 0,
    draft: 0,
    final: 0,
    notFilled: 0,
  };
  for (const state of states) counts[state] += 1;
  return counts;
}

export const statesOf = (
  entries: readonly EntryView[],
  answers: Answers,
  warnings: (index: number) => number,
): ClueState[] =>
  entries.map((entry, i) =>
    clueState(entry.letters, recordOf(answers, entry), warnings(i)),
  );

/** The next entry after `from`, in the order shown, that has letters and no clue of the maker's.
 * Wraps round. Null when there is none. */
export function nextWithoutClue(
  groups: readonly EntryGroup[],
  states: readonly ClueState[],
  from: number,
): number | null {
  const list = groups.flatMap((group) => group.entries);
  const at = list.indexOf(from);
  for (let k = 1; k <= list.length; k += 1) {
    const i = list[(at + k) % list.length]!;
    if (i !== from && (states[i] === "noClue" || states[i] === "suggested"))
      return i;
  }
  return null;
}

export function step(
  groups: readonly EntryGroup[],
  from: number,
  by: 1 | -1,
): number {
  const list = groups.flatMap((group) => group.entries);
  const at = list.indexOf(from);
  return list[(at + by + list.length) % list.length] ?? from;
}

/** How far the clues are. "Every entry has a clue" only when each of them is filled and has one. */
export function cluesHeading({
  total,
  noClue,
  suggested,
  notFilled,
}: ClueCounts): string {
  const { title, list } = Copy.studioClues;
  if (notFilled === total) return title;
  const toWrite = noClue + suggested;
  if (toWrite > 0) return list.toWrite({ count: toWrite });
  return notFilled > 0 ? list.allFilledWritten : list.allWritten;
}
