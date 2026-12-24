// Whether one more puzzle may be asked for (PROTOCOL.md section 12e, "How many puzzles"). Pure: the facts
// are repository.ts's to read, and how many puzzles a person may have is allowance.ts's to say. The money and
// the reasons for it are packages/protocol's `SLOP_LIMITS`.
import { countOf, SLOP_LIMITS } from "@crossy/protocol";
import type { Allowance } from "./allowance";

export interface Facts {
  /** This person's asks of the last day, and every one that took a puzzle while they count, in any order. */
  readonly asks: readonly {
    readonly at: Date;
    /** It took one of their puzzles, and not only one of the ten asks. */
    readonly counts: boolean;
  }[];
  /** How many asks no maker has taken up. */
  readonly line: number;
  /** US dollars spent by everybody in the last day, and since the month began. */
  readonly day: number;
  readonly month: number;
  /** What the asks that are running may still use. */
  readonly held: number;
}

export interface Standing {
  /** Null when they can ask. */
  readonly why: "closed" | "dayFull" | "busy" | null;
  /** The first time they may again, when `left` is 0. */
  readonly nextAt: Date | null;
  /** How many more this person may ask for. Null when they are not counted. */
  readonly left: number | null;
}

export function standingFrom(
  { asks, line, day, month, held }: Facts,
  {
    open,
    allowance,
    now,
  }: {
    /** Something is there to make a puzzle, and may. */
    readonly open: boolean;
    /** Null when nobody counts this person's puzzles. */
    readonly allowance: Allowance | null;
    readonly now: Date;
  },
): Standing {
  const L = SLOP_LIMITS;
  // Newest first, and none that is a day old.
  const times = asks
    .map(({ at }) => at.getTime())
    .filter((at) => at > now.getTime() - L.dayMs)
    .sort((a, b) => b - a);
  const puzzles =
    allowance === null
      ? null
      : countOf(
          allowance.puzzles,
          {
            since: allowance.since,
            uses: asks.flatMap(({ at, counts }) => (counts ? [at] : [])),
          },
          now,
        );
  const left =
    allowance === null || puzzles === null
      ? null
      : Math.min(puzzles.left, Math.max(0, allowance.asks - times.length));

  // Written as what has to be true, so that a sum that is no number is a no.
  const fits = (more: number): boolean =>
    day + more + L.puzzleUsd <= L.dayUsd &&
    month + more + L.puzzleUsd <= L.monthUsd;

  const why = !(open && fits(0))
    ? "closed"
    : left === 0
      ? "dayFull"
      : line >= L.line || !fits(held)
        ? "busy"
        : null;
  if (allowance === null || left !== 0) return { why, nextAt: null, left };
  // Both have to have room again. The tenth ask back is the one to wait for: there is a place once it is a
  // day old.
  const tenth = times[allowance.asks - 1];
  const nextAt = Math.max(
    puzzles?.left === 0 ? puzzles.resetsAt!.getTime() : 0,
    tenth === undefined ? 0 : tenth + L.dayMs,
  );
  return { why, nextAt: new Date(nextAt), left };
}
