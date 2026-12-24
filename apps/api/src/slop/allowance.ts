// How many puzzles an account may have. This is the one place that knows what it depends on: everything else
// is handed an allowance and holds the person to it (limits.ts). The numbers are the plan's
// (packages/protocol's `PLAN_LIMITS`), all but the ten.
import { PLAN_LIMITS } from "@crossy/protocol";
import type { Feature, KeptPlan, Limit } from "@crossy/protocol";

export interface Allowance {
  /** Puzzles that were made, are being made, or were stopped once the model had been asked anything. */
  readonly puzzles: Limit;
  /** Where the count of puzzles begins. Null counts every one there ever was. */
  readonly since: Date | null;
  /** Asks of any kind, those and every one that failed, in any 24 hours counted back from now. */
  readonly asks: number;
}

/**
 * A failure is ours and takes no puzzle from them, but it has cost money, and words can be typed to fail. Ten
 * is room for bad luck and an end to the other.
 */
const ASKS = 10;

/** What an account may have, or null when nobody counts its puzzles. Money is counted all the same. */
export const allowanceOf = ({
  features,
  plan,
}: {
  readonly features: readonly Feature[];
  readonly plan: KeptPlan;
}): Allowance | null =>
  features.includes("slopunlimited")
    ? null
    : {
        puzzles: PLAN_LIMITS[plan.plan].slopPuzzles,
        since: plan.since,
        asks: ASKS,
      };
