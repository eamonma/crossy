// The core API application (DESIGN.md §7): a modular monolith wiring the puzzle-catalog,
// games, and identity modules over one Hono app. `buildApp` takes its dependencies as
// arguments (the auth port, the database, the session base URL, the membership notifier) so a
// test injects the in-memory auth fake and a `crossy_api`-role database with zero network, and
// production injects the Supabase adapter and the live pool. Identity and membership is the
// auth middleware each module installs, plus the account-deletion routes mounted here.
import { Hono } from "hono";
import type { AppDeps, ApiEnv } from "./context";
import { fail } from "./http/errors";
import { puzzleRoutes } from "./puzzles/routes";
import { gameRoutes } from "./games/routes";
import { identityRoutes } from "./identity/routes";
import { meRoutes } from "./identity/me";
import { wellKnownRoutes } from "./well-known/routes";
import { unfurlRoutes } from "./games/unfurl";
import { shareRoutes } from "./share/routes";
import { inviteHostMiddleware } from "./invite-host/routes";
import { seatCredentialGate } from "./screens/seat-gate";
import { pairingRoutes, roomScreenRoutes } from "./screens/routes";
import { crewsRoutes } from "./crews/routes";
import { leaveEveryCrew } from "./crews/people";
import { hasCrews } from "./crews/repository";
import { createCrewStarts } from "./crews/starting";
import { forgetAsksOf } from "./asks/repository";
import { askRoutes } from "./asks/routes";
import { forgetDevicesOf, hasPhone } from "./devices/repository";
import { deviceRoutes } from "./devices/routes";
import { forgetPlan } from "./plans/repository";
import { usageRoutes } from "./plans/routes";
import { slopRoutes } from "./slop/routes";
import { forgetPerson } from "./slop/upkeep";
import { slopPuzzlesUsage } from "./slop/usage";
import { holdCrewRoomsOf, keepRoomColours } from "./games/colours";
import { deleteMakersWork } from "./studio/publishing";
import { studioRoutes } from "./studio/routes";

/**
 * The origins in a CORS_ORIGIN value: one origin, a comma-separated list, or `*`. Blanks drop out,
 * and so does a trailing slash, which a browser's `Origin` never carries.
 */
export function corsOrigins(configured: string): string[] {
  return configured
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter((o) => o !== "");
}

/**
 * The `access-control-allow-origin` to send, or null for none. A listed origin is echoed back, so
 * the main app and the party TV's own origin (PROTOCOL.md §12b) each see only themselves; `*` allows
 * any. Matching is exact (INV-1: no case folding), as a browser sends `Origin` already canonical.
 */
export function corsAllowOrigin(
  origins: readonly string[],
  requestOrigin: string | undefined,
): string | null {
  if (origins.includes("*")) return "*";
  if (requestOrigin === undefined) return null;
  return origins.includes(requestOrigin) ? requestOrigin : null;
}

/** Compose the API from its injected dependencies. */
export function buildApp(deps: AppDeps): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();

  // An uncaught handler fault (e.g. a configured vendor deleteUser that threw) returns the
  // typed contract body, so a client always keys on a stable `error` string (PROTOCOL.md §11
  // INTERNAL) rather than Hono's default HTML.
  app.onError((err, c) => {
    console.error(
      "unhandled API error:",
      err instanceof Error ? err.stack : err,
    );
    return fail(c, "INTERNAL", "internal server error");
  });

  // The invite host (PROTOCOL.md §12 "Invite links"), first so it owns a short-link request end
  // to end before CORS or any core route sees it. Host-scoped: a no-op pass-through unless the
  // request hostname matches the configured `inviteHost` (and a `webOrigin` is set to redirect
  // to), so the core API host is untouched. Off in tests and any deploy that leaves it unset.
  app.use("*", inviteHostMiddleware(deps));

  // CORS for the cross-origin SPA (DESIGN.md §7 link-preview aside; the SPA is a separate
  // origin) and the party TV on its own origin (PROTOCOL.md §12b): `corsOrigin` is one origin, a
  // comma-separated list, or `*`, and a listed request origin is echoed back. Off unless a
  // corsOrigin is injected, so the in-process test suite is unaffected. A GET carrying
  // Authorization triggers a preflight, so OPTIONS is answered.
  const corsOrigin = deps.corsOrigin;
  if (corsOrigin !== undefined) {
    const origins = corsOrigins(corsOrigin);
    app.use("*", async (c, next) => {
      const allow = corsAllowOrigin(origins, c.req.header("origin"));
      if (allow !== null) c.header("access-control-allow-origin", allow);
      // Every method any route serves, and every header a client sets, must appear here or the
      // browser refuses the request at its preflight. PUT and the conditional headers are the
      // Studio's saves (PROTOCOL.md section 12c).
      c.header(
        "access-control-allow-headers",
        "authorization, content-type, if-match, if-none-match, idempotency-key",
      );
      c.header(
        "access-control-allow-methods",
        "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      );
      // What a page may read off an answer, beyond the few headers a browser always allows.
      c.header("access-control-expose-headers", "etag, retry-after");
      c.header("vary", "origin");
      if (c.req.method === "OPTIONS") return c.body(null, 204);
      await next();
    });
  }

  // The screen seat credential (PROTOCOL.md section 12b): every request carrying
  // `Authorization: Seat` is answered here, on the four routes a seat may read and `401` on every
  // other, so a seat token never reaches a member route or the identity provider's verifier.
  // Requests without it pass through untouched.
  app.use("*", seatCredentialGate(deps));

  app.get("/health", (c) => c.json({ ok: true }));
  // Public, unauthenticated: Apple's CDN fetches the AASA anonymously (SP-i4).
  app.route("/.well-known", wellKnownRoutes(deps));
  // Public, unauthenticated: link unfurlers fetch invite links anonymously (PROTOCOL.md §12).
  app.route("/g", unfurlRoutes(deps));
  // Public, unauthenticated: the completion share page and its OpenGraph card (SHARE.md wave S2).
  // Unfurlers and browsers fetch these anonymously; the token is the only capability.
  app.route("/s", shareRoutes(deps));
  app.route("/puzzles", puzzleRoutes(deps));
  // Screen seats (PROTOCOL.md section 12b): the TV's pairing, public, and the room's seats,
  // member-only. The room routes mount ahead of the games module so their paths are theirs.
  app.route("/screens", pairingRoutes(deps));
  app.route("/games", roomScreenRoutes(deps));
  // One person asking another about one clue (section 12h), ahead of the games module for the same reason.
  const { asks, inRooms } = askRoutes(deps);
  app.route("/asks", asks);
  app.route("/games", inRooms);
  // One budget for starting a crew's puzzle, whichever of the two routes starts it (section 12d).
  const crewStarts = createCrewStarts(() => deps.clock?.() ?? new Date());
  app.route("/games", gameRoutes(deps, crewStarts));
  // The Studio (PROTOCOL.md section 12c): a maker's own puzzles, answers included, to that maker
  // alone. No other module reads it (INV-S10); the deletion of an account clears it.
  app.route("/studio", studioRoutes(deps));
  // Crews (PROTOCOL.md section 12d): people who keep solving together, and their one secret link.
  const { crews, invitations } = crewsRoutes(deps, crewStarts);
  app.route("/crews", crews);
  app.route("/invitations", invitations);
  // The phones and browsers that are sent an account's notifications (section 12d, "Notifications").
  app.route("/devices", deviceRoutes(deps));
  // Slop (PROTOCOL.md section 12e): asking for a puzzle, waiting for it together, and its one secret link.
  app.route("/slop", slopRoutes(deps, crewStarts));
  app.route(
    "/account",
    identityRoutes(deps, [
      holdCrewRoomsOf,
      deleteMakersWork,
      (tx, userId) => leaveEveryCrew(tx, userId, deps.clock?.() ?? new Date()),
      forgetDevicesOf,
      forgetAsksOf,
      (tx, userId) => forgetPerson(tx, userId, deps.clock?.() ?? new Date()),
      forgetPlan,
      keepRoomColours,
    ]),
  );
  // The caller's plan and what is left of each limited thing (section 12f). Another limited thing is
  // another name in this list.
  app.route("/me/usage", usageRoutes(deps, [slopPuzzlesUsage]));
  // Self display identity (DESIGN.md name-onboarding, PROTOCOL.md §12): the caller's own name
  // read + write, in the identity module for cohesion. Works before any game exists.
  // Crews are named there for anyone a crew has something to say to, whatever their flag says.
  app.route(
    "/me",
    meRoutes(deps, {
      reachedBy: async (userId) =>
        (await hasCrews(deps.db, userId)) ? ["crews"] : [],
      phoneNotified: (userId) => hasPhone(deps.db, userId),
    }),
  );
  return app;
}
