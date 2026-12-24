// The plan an account is on (PROTOCOL.md section 12f). Everything that asks reads it here, so a flag that
// was turned on or taken away is followed whichever route is called first.
import { planAfter } from "@crossy/protocol";
import type { KeptPlan } from "@crossy/protocol";
import type { AppDeps } from "../context";
import { changePlan, keptPlan } from "./repository";

/** For a full account. A guest has no plan. */
export async function planOf(
  { db, featureFlags }: Pick<AppDeps, "db" | "featureFlags">,
  userId: string,
  now: Date,
): Promise<KeptPlan> {
  const [flag, kept] = await Promise.all([
    featureFlags?.deluxe(userId) ?? null,
    keptPlan(db, userId),
  ]);
  const plan = planAfter(kept, flag, now);
  // Only a change begins now.
  if (plan.since !== now) return plan;
  await changePlan(db, userId, plan, now);
  // As it was written, here or by a request that was first.
  return (await keptPlan(db, userId)) ?? plan;
}
