// The seat credential, `Authorization: Seat <token>` (PROTOCOL.md section 12b "What a seat reads
// over REST"). One app-wide middleware owns every request that carries it, so no seat request ever
// reaches a member route or the identity provider's verifier, and the API never maps a seat to a
// user. It serves exactly six routes, each for the seat's own game only:
//
//   GET    /games/{id}             the game view; `inviteCode` in the lobby only, else null
//   GET    /games/{id}/pictures/{hash}  a picture of its puzzle, as a member reads it
//   GET    /games/{id}/ending      what its puzzle ends with, a completed game only
//   GET    /games/{id}/picks       a completed game only
//   GET    /games/{id}/keystrokes  a completed game only, then only with the play-log entitlement
//   DELETE /screens/self           the TV disconnects itself
//
// and answers every other method and path `401 UNAUTHORIZED`. A request without the `Seat` scheme
// passes through untouched, so member auth and its IP keying are exactly as they were.
//
// The seat's token and its hash are never logged and never travel in a URL.
import type { MiddlewareHandler } from "hono";
import { SEAT_AUTH_SCHEME, SEAT_TOKEN_PATTERN } from "@crossy/protocol";
import type { AppDeps, ApiEnv } from "../context";
import { fail } from "../http/errors";
import { clientIpKey, createRateLimiter } from "../http/rate-limit";
import { notifyMembership } from "../identity/notify";
import { gameKeystrokes, respondKeystrokes } from "../archive/keystrokes";
import { gamePicks } from "../archive/picks";
import { loadGameView } from "../games/routes";
import { respondEnding, respondPicture } from "../pictures/reading";
import { sha256Hex } from "./secrets";
import {
  clockOf,
  revokeSeat,
  seatByTokenHash,
  seatStanding,
  stampFirstUse,
} from "./store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every request on the seat routes counts against its seat: 120 a minute. */
const SEAT_REQUESTS_PER_MINUTE = 120;
/** Seat credentials refused `UNAUTHORIZED`, per client IP: 20 per 10 minutes. */
const SEAT_AUTH_FAILURES_PER_WINDOW = 20;
const SEAT_AUTH_FAILURE_WINDOW_MS = 10 * 60 * 1000;

/** The routes a seat credential reaches. */
type SeatRoute =
  | {
      readonly kind: "view" | "ending" | "picks" | "keystrokes";
      readonly gameId: string;
    }
  | {
      readonly kind: "picture";
      readonly gameId: string;
      readonly hash: string;
    }
  | { readonly kind: "self" };

function seatRouteOf(method: string, path: string): SeatRoute | null {
  if (method === "DELETE") {
    return path === "/screens/self" ? { kind: "self" } : null;
  }
  if (method !== "GET") return null;
  const picture = /^\/games\/([^/]+)\/pictures\/([^/]+)$/.exec(path);
  if (picture !== null)
    return { kind: "picture", gameId: picture[1]!, hash: picture[2]! };
  const match = /^\/games\/([^/]+)(?:\/(ending|picks|keystrokes))?$/.exec(path);
  if (match === null) return null;
  const kind = (match[2] ?? "view") as
    "view" | "ending" | "picks" | "keystrokes";
  return { kind, gameId: match[1]! };
}

/**
 * Whether an `Authorization` header names the `Seat` scheme. The scheme is compared ASCII
 * case-insensitively (RFC 9110; INV-1: no locale or Unicode folding), so `seat` is refused here
 * too rather than slipping past to a route that would ignore it.
 */
function isSeatScheme(header: string): boolean {
  const space = header.indexOf(" ");
  const scheme = space === -1 ? header : header.slice(0, space);
  return (
    scheme.replace(/[A-Z]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) + 32),
    ) === SEAT_AUTH_SCHEME.toLowerCase()
  );
}

/** The app-wide seat credential gate. Mount before every route. */
export function seatCredentialGate(deps: AppDeps): MiddlewareHandler<ApiEnv> {
  const clock = clockOf(deps);
  const ms = (): number => clock().getTime();
  const failuresByIp = createRateLimiter({
    limit: SEAT_AUTH_FAILURES_PER_WINDOW,
    windowMs: SEAT_AUTH_FAILURE_WINDOW_MS,
    now: ms,
  });
  const requestsBySeat = createRateLimiter({
    limit: SEAT_REQUESTS_PER_MINUTE,
    windowMs: 60_000,
    now: ms,
  });

  return async (c, next) => {
    const header = c.req.header("authorization");
    if (header === undefined || !isSeatScheme(header)) return next();

    // An address past its failed-authentication budget is answered 429 for every seat request,
    // valid or not, before any lookup: the budget exists so credential spraying costs no reads.
    const ip = clientIpKey(c);
    const spent = failuresByIp.peek(ip);
    if (!spent.ok) {
      c.header("retry-after", String(spent.retryAfterSec));
      return fail(c, "RATE_LIMITED", "too many requests; slow down");
    }
    const unauthorized = (message: string): Response => {
      failuresByIp.check(ip);
      return fail(c, "UNAUTHORIZED", message);
    };

    const route = seatRouteOf(c.req.method, c.req.path);
    if (route === null) {
      return unauthorized("a seat credential is not accepted here");
    }
    // Exactly one space, then the token: anything else is malformed.
    const space = header.indexOf(" ");
    const token = space === -1 ? "" : header.slice(space + 1);
    if (!SEAT_TOKEN_PATTERN.test(token)) {
      return unauthorized("malformed seat credential");
    }
    const tokenHash = sha256Hex(token);
    const seat = await seatByTokenHash(deps.db, tokenHash);
    if (seat === null) return unauthorized("unknown seat credential");

    const budget = requestsBySeat.check(seat.seatId);
    if (!budget.ok) {
      c.header("retry-after", String(budget.retryAfterSec));
      return fail(c, "RATE_LIMITED", "too many requests; slow down");
    }

    const now = clock();
    // The first request carrying the credential stamps first use and closes token collection. A
    // collect that replaced the hash in between means this token no longer names the seat.
    if (
      !seat.used &&
      !(await stampFirstUse(deps.db, seat.seatId, tokenHash, now))
    ) {
      return unauthorized("unknown seat credential");
    }

    if (route.kind === "self") {
      if (await revokeSeat(deps.db, seat.seatId, null, now)) {
        await notifyMembership(deps, seat.gameId, { change: "screen" });
      }
      return c.body(null, 204);
    }

    // The game routes, in section 12b's order: the game, the seat's game, revoked, expired.
    const gameId = route.gameId;
    const standing = UUID.test(gameId)
      ? await seatStanding(deps.db, seat.seatId, gameId, now)
      : null;
    if (standing === null) return fail(c, "GAME_NOT_FOUND", "no such game");
    if (!standing.ownGame) {
      return fail(c, "NOT_PARTICIPANT", "not this seat's game");
    }
    if (standing.revoked)
      return fail(c, "DENIED", "this screen was disconnected");
    if (standing.expired)
      return unauthorized("this screen's pairing has expired");

    if (route.kind === "view") {
      const view = await loadGameView(deps, gameId, null);
      if (view === null) return fail(c, "GAME_NOT_FOUND", "no such game");
      // The invite code only in the lobby, before the first letter, where the TV draws the join
      // QR; null from the first letter on and once the game ends (owner ruling, 2026-12-15).
      // Everything else is the member's view: `puzzle` is `ClientPuzzle` (INV-6).
      return c.json({
        ...view,
        inviteCode: standing.lobby ? view.inviteCode : null,
      });
    }

    if (route.kind === "picture")
      return respondPicture(c, deps, gameId, route.hash);
    // Its own one answer for a game that has not completed, which is not GAME_NOT_FOUND below.
    if (route.kind === "ending") return respondEnding(c, deps, gameId);

    // The picks and the play log exist only for a completed game, checked before the
    // entitlement, so an uncompleted game's play log is never one entitlement bug away.
    if (!standing.completed) {
      return fail(c, "GAME_NOT_FOUND", "no such completed game");
    }
    if (route.kind === "picks") {
      // A seat's read may be the game's first, which chooses and stores the picks, exactly as a
      // member's first read does.
      const picks = await gamePicks(deps.db, gameId);
      if (picks === null) return fail(c, "GAME_NOT_FOUND", "no such game");
      c.header("cache-control", "private, no-cache");
      return c.json(picks);
    }
    if (!standing.entitled) {
      return fail(c, "NOT_PARTICIPANT", "not a member of this game");
    }
    const read = await gameKeystrokes(deps.db, gameId);
    if (read === null) return fail(c, "GAME_NOT_FOUND", "no such game");
    return respondKeystrokes(c, read);
  };
}
