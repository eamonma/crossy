// Which plan an account is on, from the one kept for it and what the flag `deluxe` says (PROTOCOL.md
// section 12f; ANALYTICS.md, "Feature flags"). Pure, and pinned by vectors/plans/follow.json.
import type { Plan } from "./limits";

/** Why an account is on its plan. Kept with the plan, and read by nothing. */
export type PlanSource = "default" | "given";

export interface KeptPlan {
  readonly plan: Plan;
  readonly source: PlanSource;
  /** When it began, which is where its count begins. Null for the plan an account is made with. */
  readonly since: Date | null;
  /** The card that says the plan is now Deluxe has been closed. */
  readonly cardClosed: boolean;
}

const MADE_WITH: KeptPlan = {
  plan: "free",
  source: "default",
  since: null,
  cardClosed: false,
};

/** `kept` itself when nothing changes. `flag` is null when nobody answered. */
export function planAfter(
  kept: KeptPlan | null,
  flag: boolean | null,
  now: Date,
): KeptPlan {
  const on = kept ?? MADE_WITH;
  if (flag === null || flag === (on.plan === "deluxe")) return on;
  return flag
    ? { plan: "deluxe", source: "given", since: now, cardClosed: false }
    : { ...MADE_WITH, since: now };
}
