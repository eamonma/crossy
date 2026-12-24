// What each plan has (PROTOCOL.md section 12f). This is the one file with the numbers: everything else is
// handed a limit and counts to it. Another limited thing is another name here, with its number for each
// plan.

export const PLANS = ["free", "deluxe"] as const;
export type Plan = (typeof PLANS)[number];

export const LIMIT_NAMES = ["slopPuzzles"] as const;
export type LimitName = (typeof LIMIT_NAMES)[number];

/** So many in a window of so many hours, which opens with the first use. */
export interface Limit {
  readonly count: number;
  readonly hours: number;
}

export const PLAN_LIMITS: Readonly<
  Record<Plan, Readonly<Record<LimitName, Limit>>>
> = {
  free: { slopPuzzles: { count: 2, hours: 30 * 24 } },
  deluxe: { slopPuzzles: { count: 5, hours: 24 } },
};
