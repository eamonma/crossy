// Which features are on for a caller, and the guard for a route behind one (PROTOCOL.md section 12,
// "Features"). `/me` and every gated route read the same answer here, so the two cannot disagree
// about the rule: a guest has none, and with no flags wired nobody does. `/me` names crews for the
// people they have reached as well, which opens no gated route (identity/me.ts).
import type { Identity } from "@crossy/auth";
import type { Feature } from "@crossy/protocol";
import type { MiddlewareHandler } from "hono";
import type { ApiEnv, AppDeps } from "../context";

type FlagDeps = Pick<AppDeps, "featureFlags">;

/** The features on for the caller. Never rejects (the port's contract). */
export function featuresOf(
  deps: FlagDeps,
  identity: Pick<Identity, "userId" | "isAnonymous">,
): Promise<readonly Feature[]> {
  if (identity.isAnonymous || deps.featureFlags === undefined) {
    return Promise.resolve([]);
  }
  return deps.featureFlags.on(identity.userId);
}

/** Whether a puzzle that the caller asks for now gets an ending. It is no feature: no answer says so. */
export async function stagesEndings(
  deps: FlagDeps,
  identity: Pick<Identity, "userId" | "isAnonymous">,
): Promise<boolean> {
  return (
    !identity.isAnonymous &&
    (await deps.featureFlags?.stagesEndings(identity.userId)) === true
  );
}

/**
 * Middleware for a route behind a feature, installed after `authMiddleware`, which sets the
 * identity it reads. A caller without the feature gets the app's own not-found answer, so the route
 * looks like one that does not exist. A bad token is still a 401 first, as everywhere else: the web
 * client refreshes an expired token on a 401 and would give up on a 404.
 */
export function requireFeature(
  deps: FlagDeps,
  feature: Feature,
): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const features = await featuresOf(deps, c.get("identity"));
    if (!features.includes(feature)) return c.notFound();
    return next();
  };
}
