// `GET /me/usage` and the card that says a plan is now Deluxe (PROTOCOL.md section 12f). Each module with
// something limited says what an account has used of it, and `app.ts` hands this the list, so nothing here
// knows what is counted. INV-6: `LimitUsage` has no field for a letter, a clue or the words.
import { Hono } from "hono";
import type {
  Feature,
  KeptPlan,
  LimitUsage,
  Plan,
  Usage,
} from "@crossy/protocol";
import { authMiddleware } from "../auth/middleware";
import type { ApiEnv, AppDeps } from "../context";
import type { Db } from "../db/client";
import { featuresOf } from "../http/features";
import { byUser, fullAccount, noStore } from "../http/request";
import { planOf } from "./plan";
import { closeCard } from "./repository";

/** One limited thing: what an account has used of it, or null when it cannot reach it or is not counted. */
export type Limited = (
  db: Db,
  userId: string,
  account: { readonly features: readonly Feature[]; readonly plan: KeptPlan },
  now: Date,
) => Promise<LimitUsage | null>;

/** The plan that has a card. */
const WITH_CARD: Plan = "deluxe";

export function usageRoutes(
  deps: AppDeps,
  limited: readonly Limited[],
): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  app.use(
    "*",
    noStore,
    authMiddleware(deps),
    fullAccount("a plan needs a full account"),
  );

  app.get("/", async (c) => {
    const userId = byUser(c);
    const now = deps.clock?.() ?? new Date();
    const [features, plan] = await Promise.all([
      featuresOf(deps, c.get("identity")),
      planOf(deps, userId, now),
    ]);
    const all = await Promise.all(
      limited.map((usageOf) =>
        usageOf(deps.db, userId, { features, plan }, now),
      ),
    );
    const limits = all.filter((one) => one !== null);
    return c.json({
      plan: plan.plan,
      limits,
      card: plan.plan === WITH_CARD && !plan.cardClosed && limits.length > 0,
    } satisfies Usage);
  });

  app.delete("/card", async (c) => {
    await closeCard(deps.db, byUser(c));
    return c.body(null, 204);
  });

  return app;
}
