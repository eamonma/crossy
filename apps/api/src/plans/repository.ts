// The rows of `account_plans` and `plan_uses` (DESIGN.md section 9). The API is the only one that reads or
// writes either.
import { and, eq, ne, sql } from "drizzle-orm";
import { schema } from "@crossy/db";
import type { KeptPlan } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";

const { accountPlans: plans, planUses } = schema;

/** The plan kept for an account, or null for one that has always been on the plan it was made with. */
export async function keptPlan(
  db: Db,
  userId: string,
): Promise<KeptPlan | null> {
  const [row] = await db
    .select({
      plan: plans.plan,
      source: plans.source,
      since: plans.since,
      cardClosed: plans.cardClosed,
    })
    .from(plans)
    .where(eq(plans.userId, userId));
  // The columns' CHECKs are the names there are.
  return (row as KeptPlan | undefined) ?? null;
}

/** Put an account on another plan. When another request has already, its row stands and this writes nothing. */
export async function changePlan(
  db: Db,
  userId: string,
  { plan, source, cardClosed }: KeptPlan,
  since: Date,
): Promise<void> {
  const row = { plan, source, since, cardClosed };
  await db
    .insert(plans)
    .values({ userId, ...row })
    .onConflictDoUpdate({
      target: plans.userId,
      set: row,
      setWhere: ne(plans.plan, sql`excluded.plan`),
    });
}

/** The card for the plan an account is on has been closed. */
export async function closeCard(db: Db, userId: string): Promise<void> {
  await db
    .update(plans)
    .set({ cardClosed: true })
    .where(and(eq(plans.userId, userId), eq(plans.plan, "deluxe")));
}

/** An account is being deleted. */
export async function forgetPlan(tx: DbTx, userId: string): Promise<void> {
  await tx.delete(planUses).where(eq(planUses.userId, userId));
  await tx.delete(plans).where(eq(plans.userId, userId));
}
