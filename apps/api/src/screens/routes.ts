// Screen seat routes (PROTOCOL.md section 12b): the TV's pairing, a member's redemption, the room
// menu's list and a member's disconnect. The seat credential's own routes are the seat gate's
// (seat-gate.ts), which answers every `Authorization: Seat` request before it reaches these.
//
//   POST   /screens                        public (a TV): mint a pairing
//   POST   /screens/{pairingId}/poll       public, with the pollSecret: pending, or the token
//   DELETE /screens/self                   seat credential only (the gate serves it)
//   POST   /games/{id}/screens             member: redeem a code, creating the seat
//   GET    /games/{id}/screens             member: the live seats
//   DELETE /games/{id}/screens/{seatId}    member: disconnect a seat
//
// The pairing code alone never yields a token: the token is minted only for a poll that carries
// the pairing's pollSecret, which the TV generated the request for and never shows. Neither a
// token nor a pollSecret is ever logged or put in a URL.
import { Hono } from "hono";
import type { Context } from "hono";
import type {
  RedeemScreenResponse,
  ScreenPairing,
  ScreenPollResponse,
  ScreenSeatList,
} from "@crossy/protocol";
import type { AppDeps, ApiEnv } from "../context";
import { fail } from "../http/errors";
import { clientIpKey, createRateLimiter } from "../http/rate-limit";
import type { RateLimiter } from "../http/rate-limit";
import { authMiddleware } from "../auth/middleware";
import { notifyMembership } from "../identity/notify";
import { readScreenCode } from "./code";
import { secretMatches } from "./secrets";
import {
  clockOf,
  collectToken,
  liveSeats,
  mintPairing,
  pairingForPoll,
  redeem,
  revokeSeat,
  roomForScreens,
} from "./store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MINUTE_MS = 60_000;
const TEN_MINUTES_MS = 10 * MINUTE_MS;

/**
 * Count one request against every limiter, refused or not, and answer `429` with `Retry-After`
 * if any is spent (PROTOCOL.md section 12b: every request counts).
 */
function overLimit(
  c: Context<ApiEnv>,
  checks: readonly [RateLimiter, string][],
): Response | null {
  let retryAfterSec = 0;
  for (const [limiter, key] of checks) {
    const result = limiter.check(key);
    if (!result.ok)
      retryAfterSec = Math.max(retryAfterSec, result.retryAfterSec);
  }
  if (retryAfterSec === 0) return null;
  c.header("retry-after", String(retryAfterSec));
  return fail(c, "RATE_LIMITED", "too many requests; slow down");
}

/** `/screens`: the TV's side of pairing. Unauthenticated; the pollSecret is the capability. */
export function pairingRoutes(deps: AppDeps): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  const clock = clockOf(deps);
  const ms = (): number => clock().getTime();
  const mintsByIp = createRateLimiter({
    limit: 10,
    windowMs: TEN_MINUTES_MS,
    now: ms,
  });
  const pollsByPairing = createRateLimiter({
    limit: 60,
    windowMs: MINUTE_MS,
    now: ms,
  });
  const pollsByIp = createRateLimiter({
    limit: 300,
    windowMs: MINUTE_MS,
    now: ms,
  });

  // POST /screens: the TV asks for a code. The body is ignored.
  app.post("/", async (c) => {
    const limited = overLimit(c, [[mintsByIp, clientIpKey(c)]]);
    if (limited !== null) return limited;
    const pairing = await mintPairing(deps.db, clock());
    if (pairing === null) return fail(c, "INTERNAL", "could not mint a code");
    // The response carries the pollSecret, which only the TV may ever hold.
    c.header("cache-control", "no-store");
    const body: ScreenPairing = pairing;
    return c.json(body, 201);
  });

  // POST /screens/{pairingId}/poll {pollSecret}: pending, or the seat token once redeemed.
  app.post("/:pairingId/poll", async (c) => {
    c.header("cache-control", "no-store");
    const pairingId = c.req.param("pairingId");
    const limited = overLimit(c, [
      [pollsByPairing, pairingId],
      [pollsByIp, clientIpKey(c)],
    ]);
    if (limited !== null) return limited;

    // One answer for every poll that yields nothing: an unknown pairing, a wrong or missing
    // secret, an unredeemed pairing past its expiry, and a spent one.
    const notFound = (): Response =>
      fail(c, "SCREEN_PAIRING_NOT_FOUND", "no such pairing");
    let pollSecret: unknown;
    try {
      pollSecret = ((await c.req.json()) as { pollSecret?: unknown })
        .pollSecret;
    } catch {
      return notFound();
    }
    if (typeof pollSecret !== "string" || !UUID.test(pairingId)) {
      return notFound();
    }
    const now = clock();
    const pairing = await pairingForPoll(deps.db, pairingId, now);
    if (pairing === null) return notFound();
    if (!secretMatches(pollSecret, pairing.pollSecretHash)) return notFound();

    if (pairing.seatId === null) {
      if (!pairing.live) return notFound();
      const body: ScreenPollResponse = {
        status: "pending",
        expiresAt: pairing.expiresAt,
      };
      return c.json(body);
    }
    if (!pairing.collectable) return notFound();
    const collected = await collectToken(deps.db, pairing.seatId, now);
    if (collected === null) return notFound();
    const body: ScreenPollResponse = {
      status: "paired",
      gameId: collected.gameId,
      seatId: collected.seatId,
      token: collected.token,
      expiresAt: collected.expiresAt,
    };
    return c.json(body);
  });

  // DELETE /screens/self takes a seat credential, which the seat gate answers before this route.
  // Anything that reaches here carried none.
  app.delete("/self", (c) =>
    fail(c, "UNAUTHORIZED", "a seat credential is required"),
  );

  return app;
}

/** `/games/{id}/screens`: the member side. Bearer-authenticated per route. */
export function roomScreenRoutes(deps: AppDeps): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  const clock = clockOf(deps);
  const ms = (): number => clock().getTime();
  const redeemsByUser = createRateLimiter({
    limit: 10,
    windowMs: TEN_MINUTES_MS,
    now: ms,
  });
  const redeemsByIp = createRateLimiter({
    limit: 30,
    windowMs: TEN_MINUTES_MS,
    now: ms,
  });
  // Installed per route, not with `use("*")`, so it runs only for these paths and never a second
  // time in front of the games module's own routes.
  const auth = authMiddleware(deps);

  // POST /games/{id}/screens {code}: bind the TV showing the code to this game as a seat. The
  // checks run in section 12b's order, the code last, so a refusal for any other reason leaves
  // the TV's code redeemable.
  app.post("/:id/screens", auth, async (c) => {
    const identity = c.get("identity");
    const limited = overLimit(c, [
      [redeemsByUser, identity.userId],
      [redeemsByIp, clientIpKey(c)],
    ]);
    if (limited !== null) return limited;

    let raw: unknown;
    try {
      raw = ((await c.req.json()) as { code?: unknown }).code;
    } catch {
      return fail(c, "VALIDATION", "request body must be JSON");
    }
    if (typeof raw !== "string") {
      return fail(c, "VALIDATION", "code is required");
    }

    const gameId = c.req.param("id");
    const now = clock();
    const room = UUID.test(gameId)
      ? await roomForScreens(deps.db, gameId, identity.userId, now)
      : null;
    if (room === null) return fail(c, "GAME_NOT_FOUND", "no such game");
    if (!room.member) {
      return fail(c, "NOT_PARTICIPANT", "not a member of this game");
    }
    if (room.windowClosed) {
      return fail(
        c,
        "SCREEN_WINDOW_CLOSED",
        "this room can no longer take a screen",
      );
    }

    // A code that reads as no code still meets the cap first, so in a full room the answer is
    // SCREEN_LIMIT whatever was typed.
    const result = await redeem(
      deps.db,
      gameId,
      identity.userId,
      readScreenCode(raw),
      now,
    );
    if (!result.ok) {
      if (result.reason === "limit") {
        return fail(c, "SCREEN_LIMIT", "this room already has four screens");
      }
      if (result.reason === "member") {
        return fail(c, "NOT_PARTICIPANT", "not a member of this game");
      }
      return fail(
        c,
        "SCREEN_CODE_INVALID",
        "that code is not waiting for a room",
      );
    }
    const body: RedeemScreenResponse = {
      seatId: result.seatId,
      expiresAt: result.expiresAt,
    };
    return c.json(body, 201);
  });

  // GET /games/{id}/screens: the room menu's list of live seats, oldest first.
  app.get("/:id/screens", auth, async (c) => {
    const identity = c.get("identity");
    const gameId = c.req.param("id");
    const now = clock();
    const room = UUID.test(gameId)
      ? await roomForScreens(deps.db, gameId, identity.userId, now)
      : null;
    if (room === null) return fail(c, "GAME_NOT_FOUND", "no such game");
    if (!room.member) {
      return fail(c, "NOT_PARTICIPANT", "not a member of this game");
    }
    const body: ScreenSeatList = {
      screens: await liveSeats(deps.db, gameId, now),
    };
    return c.json(body);
  });

  // DELETE /games/{id}/screens/{seatId}: any member disconnects any of the room's seats. 204
  // whether or not there was anything to revoke; another game's seat is left alone, same answer.
  app.delete("/:id/screens/:seatId", auth, async (c) => {
    const identity = c.get("identity");
    const gameId = c.req.param("id");
    const seatId = c.req.param("seatId");
    const now = clock();
    const room = UUID.test(gameId)
      ? await roomForScreens(deps.db, gameId, identity.userId, now)
      : null;
    if (room === null) return fail(c, "GAME_NOT_FOUND", "no such game");
    if (!room.member) {
      return fail(c, "NOT_PARTICIPANT", "not a member of this game");
    }
    if (UUID.test(seatId) && (await revokeSeat(deps.db, seatId, gameId, now))) {
      // A hint, never authority: the session re-reads the seat's row either way.
      await notifyMembership(deps, gameId, { change: "screen" });
    }
    return c.body(null, 204);
  });

  return app;
}
