// `/devices` (PROTOCOL.md section 12d, "Notifications"): which phones and browsers an account's notifications
// go to. A token is in a body and never in the address of a request to us, and nothing here logs one.
import { Hono } from "hono";
import { isPhone, readDevice, readForgetDevice } from "@crossy/protocol";
import { authMiddleware } from "../auth/middleware";
import type { ApiEnv, AppDeps } from "../context";
import { fail } from "../http/errors";
import { clientIpKey, createRateLimiter, rateLimit } from "../http/rate-limit";
import { byUser, fullAccount, noStore, readBody } from "../http/request";
import { forgetDevice, registerDevice } from "./repository";

const MINUTE_MS = 60_000;

export function deviceRoutes(deps: AppDeps): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  const now = (): Date => deps.clock?.() ?? new Date();
  const limiter = (limit: number, windowMs: number) =>
    createRateLimiter({ limit, windowMs, now: () => now().getTime() });
  app.use("*", noStore);

  // Public: an app often signs out when it has no bearer left, and its phone must go quiet all the same.
  // Whoever has the token is the phone, and all this can do is stop.
  app.post(
    "/forget",
    rateLimit(limiter(60, MINUTE_MS), clientIpKey),
    async (c) => {
      const token = readForgetDevice(await readBody(c));
      if (token === null) return fail(c, "VALIDATION", "token is required");
      await forgetDevice(deps.db, token);
      return c.body(null, 204);
    },
  );

  app.post(
    "/",
    authMiddleware(deps),
    // Notifications are of crews, which a guest is not in.
    fullAccount("notifications need a full account"),
    rateLimit(limiter(30, 60 * MINUTE_MS), byUser),
    async (c) => {
      const device = readDevice(await readBody(c));
      // With browsers off one is refused as a kind nobody knows, so that none is kept for a session that
      // could not send to it.
      const taken =
        device !== null && (isPhone(device) || deps.webPushEnabled === true);
      if (!taken)
        return fail(
          c,
          "VALIDATION",
          "token is required, with an iPhone's environment, or with a platform and what it needs",
        );
      await registerDevice(deps.db, byUser(c), device, now());
      return c.body(null, 204);
    },
  );

  return app;
}
