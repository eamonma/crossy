// How many are left of a limited thing, and when the count resets (PROTOCOL.md section 12f). Pure, and
// pinned by vectors/plans/count.json.
import type { Limit } from "./limits";

const HOUR_MS = 60 * 60_000;

export interface Uses {
  /** When the plan began. What was used before counts for nothing. Null counts everything. */
  readonly since: Date | null;
  /** When each was used, in any order. */
  readonly uses: readonly Date[];
}

export interface Count {
  readonly left: number;
  /** The first use in the window that is open, when that window ends, and its last use. Null with none open. */
  readonly startedAt: Date | null;
  readonly resetsAt: Date | null;
  readonly lastUsedAt: Date | null;
}

export function countOf(
  { count, hours }: Limit,
  { since, uses }: Uses,
  now: Date,
): Count {
  const from = since?.getTime() ?? -Infinity;
  const times = uses
    .map((use) => use.getTime())
    .filter((time) => time >= from)
    .sort((a, b) => a - b);
  // Which window a use is in depends on every one before.
  let start = -Infinity;
  let used = 0;
  for (const time of times) {
    if (time >= start + hours * HOUR_MS) {
      start = time;
      used = 0;
    }
    used += 1;
  }
  const end = start + hours * HOUR_MS;
  if (used === 0 || now.getTime() >= end)
    return { left: count, startedAt: null, resetsAt: null, lastUsedAt: null };
  return {
    left: Math.max(0, count - used),
    startedAt: new Date(start),
    resetsAt: new Date(end),
    lastUsedAt: new Date(times.at(-1)!),
  };
}
