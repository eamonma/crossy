// First-correct attribution (DESIGN §5, PROTOCOL §13, the vectors/first-correct family).
// A projection over the raw write log: for each cell that ever received a correct value, who
// placed it. A rebus is placed by the FIRST (min seq) write of its whole answer; its first
// letter alone is accepted by the comparator, and places the square only when nobody ever
// entered the whole answer. Scheme 1, first-ever-correct: no later clear, overwrite, or
// re-correction, by anyone, moves the owner. This is what the cleanup-pass-immunity vector
// pins against a scheme-2 (last-correct) reading.
//
// Correctness is not decided here: this reuses matches from ./comparator, the same predicate
// the completion driver runs, so ASCII casing (INV-1) and the rebus first-character rule
// (matches("STAR", "S") is true) come from one place and never drift. A cleared value (null)
// is never correct; a cell with no solution entry (a block or absent cell) can never own.
//
// INV-9: this file imports nothing outside packages/engine (only ./comparator and ./types),
// and takes its events, ids, and timestamps as plain data. INV-6: the output is
// Map<cell, userId>. It carries user ids only, never a solution value, so a cell's expected
// letter can never leak through this projection; attribution, not answers.

import { isWholeAnswer, matches } from "./comparator";
import type { Solution } from "./types";

/**
 * One raw write event from the cell_events log. This is deliberately NOT the reducer's
 * domain Command/Event union: the projection reads the persisted write shape directly
 * ({ seq, cell, userId, value }), not the sequenced protocol frames.
 *
 * `value` is an uppercase ASCII token matching `^[A-Z0-9]{1,10}$`, or null for a clear.
 */
export interface WriteEvent {
  readonly seq: number;
  readonly cell: number;
  readonly userId: string;
  readonly value: string | null;
}

/** Cell index to the owning user id (INV-6: user ids only, never a solution value). */
export type OwnerMap = ReadonlyMap<number, string>;

/**
 * Each square's placement: the write that earns it. That is the first (min seq) write of the
 * whole answer. The comparator also accepts a rebus's first letter alone, so a square whose
 * whole answer nobody ever entered falls back to its first accepted write. Returned in
 * ascending seq order, at most one per square; no later write moves a placement.
 *
 * This is the one definition: firstCorrect reads the owner from it, and solveTrace the timing.
 */
export function placements<E extends WriteEvent>(
  events: readonly E[],
  solution: Solution,
): E[] {
  const accepted = new Map<number, E>();
  const whole = new Map<number, E>();

  // Sorted defensively; the log and the real query are already ordered.
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  for (const event of ordered) {
    // A clear is never correct.
    if (event.value === null) continue;
    // No solution entry means a block or absent cell: it can never go correct.
    const expected = solution.get(event.cell);
    if (expected === undefined) continue;
    // Correctness is the shared comparator (INV-1, rebus first-char).
    if (!matches(expected, event.value)) continue;
    if (!accepted.has(event.cell)) accepted.set(event.cell, event);
    if (!whole.has(event.cell) && isWholeAnswer(expected, event.value)) {
      whole.set(event.cell, event);
    }
  }

  return [...accepted.values()]
    .map((event) => whole.get(event.cell) ?? event)
    .sort((a, b) => a.seq - b.seq);
}

/** Project the write log to first-correct ownership (scheme 1): each placement's writer. */
export function firstCorrect(
  events: readonly WriteEvent[],
  solution: Solution,
): OwnerMap {
  return new Map(
    placements(events, solution).map((event) => [event.cell, event.userId]),
  );
}
