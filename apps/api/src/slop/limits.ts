// Whether one more puzzle may be asked for (PROTOCOL.md section 12e, "How many puzzles"). Pure: the facts
// are repository.ts's to read. The numbers and their reasons are packages/protocol's `SLOP_LIMITS`.
import { SLOP_LIMITS } from "@crossy/protocol";

export interface Facts {
  /** This person's asks of the last day at least, in any order. */
  readonly asks: readonly {
    readonly at: Date;
    /** It took one of their puzzles, and not only one of their asks. */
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
  /** With `dayFull`. */
  readonly nextAt: Date | null;
  /** How many more this person may ask for. Null when they are not counted. */
  readonly left: number | null;
}

export function standingFrom(
  { asks, line, day, month, held }: Facts,
  {
    open,
    counted,
    now,
  }: {
    /** Something is there to make a puzzle, and may. */
    readonly open: boolean;
    readonly counted: boolean;
    readonly now: Date;
  },
): Standing {
  const L = SLOP_LIMITS;
  // Newest first, and none that is a day old.
  const times = asks
    .filter(({ at }) => at.getTime() > now.getTime() - L.dayMs)
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  const puzzles = times.filter(({ counts }) => counts);
  const left = counted
    ? Math.max(0, Math.min(L.puzzles - puzzles.length, L.asks - times.length))
    : null;

  // Written as what has to be true, so that a sum that is no number is a no.
  const fits = (more: number): boolean =>
    day + more + L.puzzleUsd <= L.dayUsd &&
    month + more + L.puzzleUsd <= L.monthUsd;

  if (!open || !fits(0)) return { why: "closed", nextAt: null, left };
  if (left === 0) {
    // There is a place again once the last that fits in the count is the one that is a day old.
    const lasts = [puzzles[L.puzzles - 1], times[L.asks - 1]];
    const from = Math.max(...lasts.map((one) => one?.at.getTime() ?? 0));
    return { why: "dayFull", nextAt: new Date(from + L.dayMs), left };
  }
  if (line >= L.line || !fits(held)) return { why: "busy", nextAt: null, left };
  return { why: null, nextAt: null, left };
}
