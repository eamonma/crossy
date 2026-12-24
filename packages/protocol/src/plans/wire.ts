// `GET /me/usage` (PROTOCOL.md section 12f): an account's own plan, to that account alone.
import type { Mask } from "../puzzle";
import type { Limit, LimitName, Plan } from "./limits";

export interface Usage {
  readonly plan: Plan;
  /** Every limit on something the account can reach. Empty when there is none, and then no plan is shown. */
  readonly limits: readonly LimitUsage[];
  /** The card that says the plan is now Deluxe is still to be shown. */
  readonly card: boolean;
}

export interface LimitUsage extends Limit {
  readonly name: LimitName;
  readonly left: number;
  /** When the whole count is back. Null until the first use. */
  readonly resetsAt: string | null;
  /** The last use in this window. */
  readonly lastUsedAt: string | null;
  /**
   * The puzzles that this window's uses made, oldest first, or null for a thing that makes none. One that
   * was stopped, or is being made, is used and is not here.
   */
  readonly puzzles: readonly UsedPuzzle[] | null;
}

/** A puzzle its owner may not have solved yet, so no letter and no clue (INV-6). */
export interface UsedPuzzle {
  readonly gameId: string;
  readonly title: string | null;
  readonly mask: Mask;
}
