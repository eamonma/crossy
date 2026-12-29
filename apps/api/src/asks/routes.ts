// The asks routes (PROTOCOL.md section 12h): HTTP and nothing else. A handler reads the request, asks one use
// case, and answers. What `POST /games/{id}/asks` answers when it has asked is `204` and not a byte more, and
// the person asked is told after it, so nothing about them reaches whoever asked.
import { Hono } from "hono";
import { readAskRequest, readMuteAsks, readEndAsks } from "@crossy/protocol";
import type { JoinedGame } from "@crossy/protocol";
import { authMiddleware } from "../auth/middleware";
import type { ApiEnv, AppDeps } from "../context";
import { fail } from "../http/errors";
import { createRateLimiter, rateLimit } from "../http/rate-limit";
import {
  answerTagged,
  byUser,
  noStore,
  readBody,
  readId,
} from "../http/request";
import {
  askAbout,
  dismissClue,
  haveVisited,
  joinByAsk,
  setMuted,
} from "./asking";
import { refuse } from "./errors";
import { asksFor, roomAsksFor } from "./reading";

const MINUTE_MS = 60_000;
/** One person's asks in a minute, to anybody (section 12h, "What is refused"). */
const ASKS_A_MINUTE = 10;
const JOINS_A_MINUTE = 30;
/** An id Postgres will take and nobody has. */
const NOBODY = "00000000-0000-0000-0000-000000000000";

/** `/asks`, and what goes under `/games`, ahead of the games module's own routes. */
export function askRoutes(deps: AppDeps): {
  readonly asks: Hono<ApiEnv>;
  readonly inRooms: Hono<ApiEnv>;
} {
  const now = (): Date => deps.clock?.() ?? new Date();
  const limiter = (limit: number) =>
    createRateLimiter({
      limit,
      windowMs: MINUTE_MS,
      now: () => now().getTime(),
    });
  const auth = authMiddleware(deps);

  const asks = new Hono<ApiEnv>();
  asks.get("/", auth, async (c) =>
    answerTagged(c, await asksFor(deps.db, byUser(c))),
  );

  const inRooms = new Hono<ApiEnv>();
  // Installed for each path, not with `use("*")`, so none of it runs in front of the games module's routes.
  const again = limiter(1);
  inRooms.post(
    "/:id/asks",
    noStore,
    auth,
    rateLimit(limiter(ASKS_A_MINUTE), byUser),
    async (c) => {
      const request = readAskRequest(await readBody(c));
      if (request === null)
        return fail(c, "VALIDATION", "userId and clue are required");
      const gameId = readId(c.req.param("id"));
      if (gameId === null) return refuse(c, { error: "GAME_NOT_FOUND" });
      const { clue, filled } = request;
      const askedBy = byUser(c);
      // An id nobody could have is nobody.
      const userId = readId(request.userId) ?? NOBODY;
      const asked = await askAbout(
        deps.db,
        gameId,
        askedBy,
        { userId, clue, ...(filled === undefined ? {} : { filled }) },
        again,
        now(),
      );
      if ("error" in asked) return refuse(c, asked);
      if (asked.written)
        deps.askTeller?.written({ gameId, userId, askedBy, clue });
      return c.body(null, 204);
    },
  );

  inRooms.get("/:id/asks", auth, async (c) => {
    const gameId = readId(c.req.param("id"));
    if (gameId === null) return refuse(c, { error: "GAME_NOT_FOUND" });
    const found = await roomAsksFor(deps.db, gameId, byUser(c));
    return "error" in found ? refuse(c, found) : answerTagged(c, found);
  });

  inRooms.patch("/:id/asks", noStore, auth, async (c) => {
    const request = readMuteAsks(await readBody(c));
    if (request === null)
      return fail(c, "VALIDATION", "notifications must be on or muted");
    const gameId = readId(c.req.param("id"));
    if (gameId === null) return refuse(c, { error: "GAME_NOT_FOUND" });
    const muted = request.notifications === "muted";
    const refusal = await setMuted(deps.db, gameId, byUser(c), muted, now());
    return refusal === null ? c.body(null, 204) : refuse(c, refusal);
  });

  inRooms.post("/:id/asks/visited", noStore, auth, async (c) => {
    const request = readEndAsks(await readBody(c));
    if (request === null)
      return fail(c, "VALIDATION", "clue and askedAt are required");
    const gameId = readId(c.req.param("id"));
    if (gameId === null) return refuse(c, { error: "GAME_NOT_FOUND" });
    const refusal = await haveVisited(deps.db, gameId, byUser(c), request);
    return refusal === null ? c.body(null, 204) : refuse(c, refusal);
  });

  inRooms.post("/:id/asks/dismissed", noStore, auth, async (c) => {
    const request = readEndAsks(await readBody(c));
    if (request === null)
      return fail(c, "VALIDATION", "clue and askedAt are required");
    // An id no room could have is answered as one that no room has.
    const gameId = readId(c.req.param("id"));
    if (gameId !== null) await dismissClue(deps.db, gameId, byUser(c), request);
    return c.body(null, 204);
  });

  inRooms.post(
    "/:id/asks/join",
    noStore,
    auth,
    rateLimit(limiter(JOINS_A_MINUTE), byUser),
    async (c) => {
      const gameId = readId(c.req.param("id"));
      if (gameId === null) return refuse(c, { error: "ASK_ENDED" });
      const joined = await joinByAsk(deps.db, gameId, c.get("identity"), now());
      return "error" in joined
        ? refuse(c, joined)
        : c.json(joined satisfies JoinedGame);
    },
  );

  return { asks, inRooms };
}
