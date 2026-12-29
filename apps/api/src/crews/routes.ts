// The crews routes (PROTOCOL.md section 12d): HTTP and nothing else. A handler reads the request, asks
// one use case, and answers. A crew's link is a secret, so nothing here logs a token.
import { Hono } from "hono";
import type { Context, MiddlewareHandler } from "hono";
import {
  isCrewToken,
  readAddPeople,
  readCrewMe,
  readJoinCrew,
  readMarkInvitation,
  readMakeCrew,
  readNameCrew,
  wholeName,
} from "@crossy/protocol";
import type {
  CrewAndPuzzle,
  CrewAnswer,
  CrewLink,
  CrewLinkView,
  CrewList,
  JoinedCrew,
  JoinedGame,
  JoinedWait,
} from "@crossy/protocol";
import { authMiddleware } from "../auth/middleware";
import type { ApiEnv, AppDeps } from "../context";
import { fail } from "../http/errors";
import { requireFeature } from "../http/features";
import { parseBefore } from "../http/pagination";
import { clientIpKey, createRateLimiter, rateLimit } from "../http/rate-limit";
import type { RateLimiter } from "../http/rate-limit";
import {
  answerTagged,
  byUser,
  fullAccount,
  noStore,
  readBody,
  readId,
} from "../http/request";
import { secretLink } from "../http/secret-link";
import { refuse as refuseSlop } from "../slop/errors";
import { addPeople } from "./adding";
import {
  joinCrewGame,
  joinCrewWait,
  joinInvitation,
  markInvitation,
} from "./answering";
import { isRefusal, refuse } from "./errors";
import type { Refusal } from "./errors";
import { invitationsFor } from "./invitations";
import { inviteCrew } from "./inviting";
import { makeCrew } from "./making";
import { joinByLink, leaveCrew, removePerson } from "./people";
import { removePuzzle } from "./removing";
import { chairsIn, crewOfLink, isFull } from "./repository";
import {
  nameCrew,
  replaceCrewLink,
  sayRemovalTold,
  setInvitations,
} from "./settings";
import { crewTiles } from "./tiles";
import {
  crewGames,
  crewPage,
  crewSeenBy,
  crewsSeenBy,
  roomCrewFor,
} from "./view";

const MINUTE_MS = 60_000;
const fullAccounts = fullAccount("crews need a full account");
const noCrew: Refusal = { error: "CREW_NOT_FOUND" };

/** `/crews` and `/invitations`, made together because they share one budget for joining. `crewStarts` counts one
 * person's starts for a crew, with the ones `POST /games` makes and the ones asked of Slop. */
export function crewsRoutes(
  deps: AppDeps,
  crewStarts: RateLimiter,
): {
  readonly crews: Hono<ApiEnv>;
  readonly invitations: Hono<ApiEnv>;
} {
  const now = (): Date => deps.clock?.() ?? new Date();
  const limit: Limit = (count, windowMs, key) =>
    rateLimit(
      createRateLimiter({
        limit: count,
        windowMs,
        now: () => now().getTime(),
      }),
      key,
    );
  // One budget for every way of joining something of a crew's (section 12d, "Limits and errors").
  const limitJoins = limit(30, MINUTE_MS, byUser);
  return {
    crews: crewRoutes(deps, now, limit, limitJoins, crewStarts),
    invitations: invitationRoutes(deps, now, limitJoins),
  };
}

type Limit = (
  count: number,
  windowMs: number,
  key: (c: Context<ApiEnv>) => string,
) => MiddlewareHandler<ApiEnv>;

function crewRoutes(
  deps: AppDeps,
  now: () => Date,
  limit: Limit,
  limitJoins: MiddlewareHandler<ApiEnv>,
  crewStarts: RateLimiter,
): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  app.use("*", noStore);

  // Public, so it stands before the bearer check. INV-6 aside, it tells a stranger who holds the link
  // no id, no picture and nobody who was only asked.
  app.get("/link/:token", limit(60, MINUTE_MS, clientIpKey), async (c) => {
    const token = c.req.param("token");
    const link = isCrewToken(token) ? await crewOfLink(deps.db, token) : null;
    if (link === null) return refuse(c, { error: "CREW_LINK_NOT_FOUND" });
    if (link.replaced) return refuse(c, { error: "CREW_LINK_REPLACED" });
    const chairs = await chairsIn(deps.db, link.crewId);
    return c.json({
      name: link.name,
      people: chairs
        .filter((chair) => chair.joinedAt !== null)
        .map((chair) => {
          const name = wholeName(chair.name);
          return { name, firstName: name, slot: chair.slot };
        }),
      full: isFull(chairs),
    } satisfies CrewLinkView);
  });

  app.use("*", authMiddleware(deps), fullAccounts);

  app.get("/", async (c) =>
    c.json({
      crews: await crewsSeenBy(deps, byUser(c)),
    } satisfies CrewList),
  );

  app.post("/", requireFeature(deps, "crews"), async (c) => {
    const request = readMakeCrew(await readBody(c));
    if (request === null) return fail(c, "VALIDATION", "not a crew to make");
    // An id no game or person could have is one nobody shared a room with.
    const fromGameId =
      request.fromGameId === undefined ? undefined : readId(request.fromGameId);
    const people = (request.people ?? []).map(readId);
    if (fromGameId === null || people.includes(null))
      return refuse(c, { error: "NOT_TOGETHER" });
    const maker = byUser(c);
    const made = await makeCrew(
      deps.db,
      maker,
      {
        name: request.name ?? null,
        ...(fromGameId === undefined ? {} : { fromGameId }),
        people: [...new Set(people as string[])],
      },
      now(),
    );
    if (isRefusal(made)) return refuse(c, made);
    deps.invitationNotifier?.written(made.asked);
    if (made.made)
      deps.analytics?.capture({
        distinctId: maker,
        event: "crew_made",
        properties: { crewId: made.crewId },
      });
    const crew = await crewSeenBy(deps, maker, made.crewId);
    if (crew === null) return refuse(c, noCrew);
    const puzzleIn =
      fromGameId === undefined
        ? null
        : await roomCrewFor(deps.db, fromGameId, maker);
    return c.json(
      { crew, puzzleIn } satisfies CrewAndPuzzle,
      made.made ? 201 : 200,
    );
  });

  app.post("/join", limitJoins, async (c) => {
    const request = readJoinCrew(await readBody(c));
    if (request === null) return fail(c, "VALIDATION", "token is required");
    const joined = await joinByLink(deps.db, byUser(c), request.token, now());
    if (isRefusal(joined)) return refuse(c, joined);
    if (joined.isNew)
      deps.analytics?.capture({
        distinctId: byUser(c),
        event: "crew_joined",
        properties: { crewId: joined.crewId, by: "link" },
      });
    return c.json({ crewId: joined.crewId } satisfies JoinedCrew);
  });

  app.get("/:id", async (c) => {
    const crewId = readId(c.req.param("id"));
    const page =
      crewId === null ? null : await crewPage(deps, byUser(c), crewId);
    return page === null ? refuse(c, noCrew) : c.json(page);
  });

  app.get("/:id/games", async (c) => {
    const crewId = readId(c.req.param("id"));
    const cursor = parseBefore(c.req.query("before"));
    if (!cursor.ok) return fail(c, "VALIDATION", "before must be a time");
    const page =
      crewId === null
        ? null
        : await crewGames(deps, byUser(c), crewId, cursor.before);
    return page === null ? refuse(c, noCrew) : c.json(page);
  });

  // Every solved puzzle as colours, for people who missed one too. INV-6: no letter.
  app.get("/:id/tiles", async (c) => {
    const crewId = readId(c.req.param("id"));
    const before = c.req.query("before");
    if (before !== undefined && !/^\d{1,9}$/.test(before))
      return fail(c, "VALIDATION", "before must be a number");
    const page =
      crewId === null
        ? null
        : await crewTiles(
            deps,
            byUser(c),
            crewId,
            before === undefined ? null : Number(before),
          );
    return page === null ? refuse(c, noCrew) : c.json(page);
  });

  // Come into the crew's puzzle without an invitation.
  app.post("/:id/games/:gameId/join", limitJoins, async (c) => {
    const crewId = readId(c.req.param("id"));
    if (crewId === null) return refuse(c, noCrew);
    const joined = await joinCrewGame(
      deps.db,
      crewId,
      // An id no game has is one that is not this crew's.
      readId(c.req.param("gameId")) ?? NOBODY,
      byUser(c),
      now(),
    );
    if (isRefusal(joined)) return refuse(c, joined);
    return c.json(joined satisfies JoinedGame);
  });

  // Invite the crew to a puzzle that is being solved, which is the crew's from then on.
  app.post("/:id/games/:gameId/invite", async (c) => {
    const crewId = readId(c.req.param("id"));
    if (crewId === null) return refuse(c, noCrew);
    const who = byUser(c);
    // An id no game has is a room the caller has no seat in.
    const gameId = readId(c.req.param("gameId")) ?? NOBODY;
    const invited = await inviteCrew(deps.db, crewId, gameId, who, now(), () =>
      crewStarts.check(who),
    );
    if (isRefusal(invited)) return refuse(c, invited);
    deps.invitationNotifier?.written(invited.asked);
    const crew = await crewSeenBy(deps, who, crewId);
    if (crew === null) return refuse(c, noCrew);
    const puzzleIn = await roomCrewFor(deps.db, gameId, who);
    return c.json({ crew, puzzleIn } satisfies CrewAndPuzzle);
  });

  // Take a puzzle out. One that is not this crew's is out already, so nothing is said of where it is.
  app.delete(
    "/:id/games/:gameId",
    limit(30, 60 * MINUTE_MS, byUser),
    async (c) => {
      const crewId = readId(c.req.param("id"));
      if (crewId === null) return refuse(c, noCrew);
      const refusal = await removePuzzle(
        deps.db,
        crewId,
        readId(c.req.param("gameId")) ?? NOBODY,
        byUser(c),
        now(),
      );
      return refusal === null ? c.body(null, 204) : refuse(c, refusal);
    },
  );

  // Come into a puzzle Slop is making for the crew, or has made since.
  app.post("/:id/slop/:waitingRoomId/join", limitJoins, async (c) => {
    const crewId = readId(c.req.param("id"));
    if (crewId === null) return refuse(c, noCrew);
    const joined = await joinCrewWait(
      deps.db,
      crewId,
      readId(c.req.param("waitingRoomId")) ?? NOBODY,
      byUser(c),
      now(),
    );
    if ("error" in joined) return refuseSlop(c, joined);
    return c.json(joined satisfies JoinedGame | JoinedWait);
  });

  app.patch("/:id", limit(20, 10 * MINUTE_MS, byUser), async (c) => {
    const crewId = readId(c.req.param("id"));
    const request = readNameCrew(await readBody(c));
    if (request === null) return fail(c, "VALIDATION", "name is required");
    if (crewId === null) return refuse(c, noCrew);
    const refusal = await nameCrew(deps.db, crewId, byUser(c), request.name);
    if (refusal !== null) return refuse(c, refusal);
    const crew = await crewSeenBy(deps, byUser(c), crewId);
    if (crew === null) return refuse(c, noCrew);
    return c.json({ crew } satisfies CrewAnswer);
  });

  app.patch("/:id/me", async (c) => {
    const crewId = readId(c.req.param("id"));
    const request = readCrewMe(await readBody(c));
    if (request === null)
      return fail(c, "VALIDATION", "invitations or seen is required");
    if (crewId === null) return refuse(c, noCrew);
    const refusal =
      "seen" in request && request.seen === "removed"
        ? await sayRemovalTold(deps.db, crewId, byUser(c), now())
        : await setInvitations(
            deps.db,
            crewId,
            byUser(c),
            "seen" in request
              ? "seen"
              : request.invitations === "on"
                ? "on"
                : "mute",
            now(),
          );
    return refusal === null ? c.body(null, 204) : refuse(c, refusal);
  });

  // Leaving is the same answer for someone already out, so nothing is looked up first.
  app.delete("/:id/me", async (c) => {
    const crewId = readId(c.req.param("id"));
    if (crewId !== null) await leaveCrew(deps.db, crewId, byUser(c), now());
    return c.body(null, 204);
  });

  // Ask people from a finished room. Nothing but making a crew asks for the feature.
  app.post("/:id/people", limit(30, 60 * MINUTE_MS, byUser), async (c) => {
    const crewId = readId(c.req.param("id"));
    const request = readAddPeople(await readBody(c));
    if (request === null)
      return fail(c, "VALIDATION", "fromGameId and people are required");
    if (crewId === null) return refuse(c, noCrew);
    // An id nobody could have is one nobody shared a room with.
    const fromGameId = readId(request.fromGameId) ?? NOBODY;
    const added = await addPeople(
      deps.db,
      crewId,
      byUser(c),
      {
        fromGameId,
        people: [...new Set(request.people.map((id) => readId(id) ?? NOBODY))],
      },
      now(),
    );
    if (isRefusal(added)) return refuse(c, added);
    deps.invitationNotifier?.written(added.asked);
    const crew = await crewSeenBy(deps, byUser(c), crewId);
    if (crew === null) return refuse(c, noCrew);
    const puzzleIn = await roomCrewFor(deps.db, fromGameId, byUser(c));
    return c.json({ crew, puzzleIn } satisfies CrewAndPuzzle);
  });

  app.delete("/:id/people/:userId", async (c) => {
    const crewId = readId(c.req.param("id"));
    if (crewId === null) return refuse(c, noCrew);
    const refusal = await removePerson(
      deps.db,
      crewId,
      byUser(c),
      // An id nobody has is somebody who is not there.
      readId(c.req.param("userId")) ?? NOBODY,
      now(),
    );
    return refusal === null ? c.body(null, 204) : refuse(c, refusal);
  });

  app.post("/:id/link", limit(10, 60 * MINUTE_MS, byUser), async (c) => {
    const crewId = readId(c.req.param("id"));
    if (crewId === null) return refuse(c, noCrew);
    const made = await replaceCrewLink(deps.db, crewId, byUser(c), now());
    if (isRefusal(made)) return refuse(c, made);
    return c.json({
      link: secretLink(deps, "crew", made.token),
    } satisfies CrewLink);
  });

  return app;
}

function invitationRoutes(
  deps: AppDeps,
  now: () => Date,
  limitJoins: MiddlewareHandler<ApiEnv>,
): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  app.use("*", noStore, authMiddleware(deps), fullAccounts);
  const none: Refusal = { error: "INVITATION_NOT_FOUND" };

  // Every open app of someone in a crew asks this every thirty seconds, and mostly nothing has changed.
  app.get("/", async (c) =>
    answerTagged(c, await invitationsFor(deps, byUser(c), now())),
  );

  app.post("/:id/join", limitJoins, async (c) => {
    const id = readId(c.req.param("id"));
    if (id === null) return refuse(c, none);
    const joined = await joinInvitation(deps.db, id, byUser(c), now());
    if (isRefusal(joined)) return refuse(c, joined);
    if (!("crewId" in joined))
      return c.json(joined satisfies JoinedGame | JoinedWait);
    if (joined.isNew)
      deps.analytics?.capture({
        distinctId: byUser(c),
        event: "crew_joined",
        properties: { crewId: joined.crewId, by: "asked" },
      });
    return c.json({ crewId: joined.crewId } satisfies JoinedCrew);
  });

  app.patch("/:id", async (c) => {
    const id = readId(c.req.param("id"));
    const request = readMarkInvitation(await readBody(c));
    if (request === null) return fail(c, "VALIDATION", "mark is required");
    if (id === null) return refuse(c, none);
    const refusal = await markInvitation(
      deps.db,
      id,
      byUser(c),
      request.mark,
      now(),
    );
    return refusal === null ? c.body(null, 204) : refuse(c, refusal);
  });

  return app;
}

/** An id Postgres will take and nobody has. */
const NOBODY = "00000000-0000-0000-0000-000000000000";
