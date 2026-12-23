// Step 2: what to ask the builder for, and which of the grids it finds are worth clues. The building is
// packages/fill's, run by whoever has the threads (node/).
import { answersGiven } from "@crossy/protocol";
import type { SlopSize } from "@crossy/protocol";

export interface GridSet {
  readonly entries: readonly string[];
  /** Words this set's grid may not have. */
  readonly leaveOut: readonly string[];
}

export interface GridSearch {
  readonly size: SlopSize;
  readonly sets: readonly GridSet[];
  readonly seed: number;
}

/** One build. */
export interface GridTask {
  /** Which set, by its place. */
  readonly set: number;
  readonly minScore: number;
  readonly seed: number;
  readonly budgetMs: number;
}

/** A small grid is found or given up in under a second, so many are tried. A big one needs its time. */
const TASK_MS: Readonly<Record<SlopSize, number>> = { 9: 900, 15: 3000 };
/**
 * The first thread holds out for the better half of the list on one build in so many. On a big grid that
 * finds one a fifth as often, so it is an extra and never the plan.
 */
const HOLD_OUT: Readonly<Record<SlopSize, number>> = { 9: 1, 15: 4 };
const TASKS = 400;

/** What each thread builds, in order, for as long as there is time. */
export function gridTasks(
  { size, sets, seed }: GridSearch,
  threads: number,
): GridTask[][] {
  return Array.from({ length: threads }, (_, thread) =>
    Array.from({ length: TASKS }, (_, k): GridTask => {
      const n = k * threads + thread;
      return {
        // The best sets come round first and most often.
        set: (k % 3 === 2 ? n : n >> 1) % sets.length,
        minScore: thread === 0 && k % HOLD_OUT[size] === 0 ? 60 : 50,
        seed: seed * 10_007 + n,
        budgetMs: TASK_MS[size],
      };
    }),
  );
}

/** The black squares and nothing else, which is all anyone may see of a grid being tried (INV-6). */
export const maskOf = (rows: readonly string[]): string[] =>
  rows.map((row) => row.replace(/[^#]/g, "."));

/** Every answer of a grid. */
export function answersIn(rows: readonly string[]): string[] {
  const columns = [...(rows[0] ?? "")].map((_, c) =>
    rows.map((row) => row[c]).join(""),
  );
  return [...rows, ...columns].flatMap((line) =>
    line.split("#").filter((word) => word.length > 1),
  );
}

/** Whether an ordinary answer of more than three letters is given by a line people see (INV-6). */
export const putsInWords = (
  rows: readonly string[],
  lines: readonly string[],
  theme: ReadonlySet<string>,
): boolean => {
  const answers = answersIn(rows).filter((w) => w.length > 3 && !theme.has(w));
  return lines.some((line) => answersGiven(line, answers).length > 0);
};

/** Words in a 15 by 15 past which a paper would not print it. */
export const MOST_WORDS = 78;

/** How good a grid looks before anyone has read it. `quality` is 0 to 1, how fit a word is to print. */
export function gridValue(
  rows: readonly string[],
  theme: ReadonlySet<string>,
  quality: (word: string) => number,
): number {
  const answers = answersIn(rows);
  const fill = answers.filter((w) => !theme.has(w));
  const each = fill.map(quality);
  const mean = each.reduce((a, b) => a + b, 0) / Math.max(1, each.length);
  const weak = each.filter((q) => q < 0.35).length;
  const short =
    fill.filter((w) => w.length === 3).length / Math.max(1, fill.length);
  const black = rows.join("").split("#").length - 1;
  // A side of black squares makes the board look bitten.
  const sides = [rows[0]!, rows.map((row) => row[0]).join("")];
  const bitten = sides.reduce(
    (sum, side) =>
      sum + Math.max(0, side.split("#").length - 1 - side.length / 4),
    0,
  );
  let blocks = 0;
  for (let r = 1; r < rows.length; r += 1)
    for (let c = 1; c < rows[r]!.length; c += 1)
      if (
        [
          rows[r]![c],
          rows[r]![c - 1],
          rows[r - 1]![c],
          rows[r - 1]![c - 1],
        ].every((x) => x === "#")
      )
        blocks += 1;
  return (
    mean -
    weak * 0.03 -
    blocks * 0.03 -
    bitten * 0.05 -
    short * 0.15 -
    (black / rows.join("").length) * 0.6 -
    Math.max(0, answers.length - MOST_WORDS) * 0.05 +
    theme.size * 0.06
  );
}
