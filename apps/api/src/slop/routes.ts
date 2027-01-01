// The Slop routes (PROTOCOL.md section 12e): HTTP and nothing else. A handler reads the request, asks one
// use case, and answers. The gallery's (`GET /slop`, `onWall`, `inHouse`) come with its screens.
//
// Asking is behind the feature `slop`, and anything new behind `slopmaking` as well. Everything else in a
// waiting room is behind neither, and is for guests too: a friend needs nothing but the link.
//
// Nothing here logs what somebody typed, a title, a token or a fault's message (INV-6, INV-S11).
import { Hono } from "hono";
import type { Context } from "hono";
import {
  askedWords,
  readAskSlop,
  readSlopAskChange,
  readSlopStart,
} from "@crossy/protocol";
import type { SlopLinkView } from "@crossy/protocol";
import { authMiddleware } from "../auth/middleware";
import type { ApiEnv, AppDeps } from "../context";
import { fail } from "../http/errors";
import { faultForLog } from "../http/fault";
import { featuresOf, requireFeature, stagesEndings } from "../http/features";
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
import { planOf } from "../plans/plan";
import { allowanceOf } from "./allowance";
import { ask, askingFor, stopAsk } from "./asking";
import type { Allowed } from "./asking";
import { isRefusal, refuse } from "./errors";
import type { Refusal } from "./errors";
import { joinByLink, linkView } from "./link";
import { setWordsPrivate } from "./repository";
import { pickStart, waitFor } from "./waiting";

const MINUTE_MS = 60_000;
const notFound: Refusal = { error: "SLOP_NOT_FOUND" };

/** `crewStarts` counts one person's starts for a crew, with the ones `POST /games` makes. */
export function slopRoutes(
  deps: AppDeps,
  crewStarts: RateLimiter,
): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  const now = (): Date => deps.clock?.() ?? new Date();
  const limit = (
    count: number,
    windowMs: number,
    key: (c: Context<ApiEnv>) => string,
  ) =>
    rateLimit(
      createRateLimiter({
        limit: count,
        windowMs,
        now: () => now().getTime(),
      }),
      key,
    );

  app.onError((error, c) => {
    console.error("Slop request failed:", faultForLog(error));
    return fail(c, "INTERNAL", "internal server error");
  });
  app.use("*", noStore);

  // Public, so it stands before the bearer check.
  app.get("/link/:token", limit(60, MINUTE_MS, clientIpKey), async (c) => {
    const view = await linkView(deps.db, c.req.param("token"), now());
    return view === null
      ? refuse(c, { error: "SLOP_LINK_NOT_FOUND" })
      : c.json(view satisfies SlopLinkView);
  });

  app.use("*", authMiddleware(deps));

  app.post("/link/:token/join", limit(30, MINUTE_MS, byUser), async (c) => {
    const joined = await joinByLink(
      deps.db,
      c.req.param("token"),
      c.get("identity"),
      now(),
    );
    return isRefusal(joined) ? refuse(c, joined) : c.json(joined);
  });

  /** The waiting room as it now is, for the routes that answer with it after doing something. */
  const answerWait = async (
    c: Context<ApiEnv>,
    roomId: string,
    status: 200 | 201 = 200,
  ): Promise<Response> => {
    const wait = await waitFor(deps, roomId, byUser(c), now());
    return wait === null ? refuse(c, notFound) : c.json(wait, status);
  };

  const isAsker = [
    fullAccount("asking for a puzzle needs a full account"),
    requireFeature(deps, "slop"),
  ] as const;
  const mayAsk = [...isAsker, limit(10, 10 * MINUTE_MS, byUser)] as const;

  const allowed = async (c: Context<ApiEnv>): Promise<Allowed> => {
    const [features, plan, stagesEnding] = await Promise.all([
      featuresOf(deps, c.get("identity")),
      planOf(deps, byUser(c), now()),
      stagesEndings(deps, c.get("identity")),
    ]);
    return {
      stagesEnding,
      making: features.includes("slopmaking"),
      allowance: allowanceOf({ features, plan }),
    };
  };

  /** Both ways of asking: in a waiting room of its own, or `into` one that is there. */
  const answerAsk = async (
    c: Context<ApiEnv>,
    into: string | null,
  ): Promise<Response> => {
    const request = readAskSlop(await readBody(c));
    if (request === null)
      return fail(c, "VALIDATION", "words, a size and a level are required");
    const typed = askedWords(request.words);
    if ("no" in typed) return refuse(c, { error: "SLOP_WORDS", no: typed.no });
    const { crewId: named, ...puzzle } = request;
    // A crew named with another try is ignored: the waiting room's is for good.
    const crewId = named === undefined ? null : readId(named);
    if (into === null && named !== undefined && crewId === null)
      return refuse(c, { error: "CREW_NOT_FOUND" });
    const who = byUser(c);
    const asked = await ask(
      deps,
      who,
      { ...puzzle, words: typed.words },
      {
        ...(into === null
          ? { into, crewId, spend: () => crewStarts.check(who) }
          : { into }),
        ...(await allowed(c)),
      },
      now(),
    );
    if (isRefusal(asked)) {
      if ("nextAt" in asked && asked.nextAt !== undefined) {
        const ms = Date.parse(asked.nextAt) - now().getTime();
        c.header("retry-after", String(Math.max(1, Math.ceil(ms / 1000))));
      }
      return refuse(c, asked);
    }
    return answerWait(
      c,
      asked.roomId,
      asked.isNew && into === null ? 201 : 200,
    );
  };

  app.get("/asking", ...isAsker, async (c) =>
    c.json(await askingFor(deps, byUser(c), await allowed(c), now())),
  );

  app.post("/rooms", ...mayAsk, (c) => answerAsk(c, null));

  app.post("/rooms/:id/asks", ...mayAsk, async (c) => {
    const roomId = readId(c.req.param("id"));
    return roomId === null ? refuse(c, notFound) : answerAsk(c, roomId);
  });

  // Every screen in the waiting room asks this every two seconds, and mostly nothing has changed.
  app.get("/rooms/:id", async (c) => {
    const roomId = readId(c.req.param("id"));
    const wait =
      roomId === null ? null : await waitFor(deps, roomId, byUser(c), now());
    return wait === null ? refuse(c, notFound) : answerTagged(c, wait);
  });

  app.patch("/rooms/:id/me", async (c) => {
    const roomId = readId(c.req.param("id"));
    const request = readSlopStart(await readBody(c));
    if (request === null) return fail(c, "VALIDATION", "start is required");
    if (roomId === null) return refuse(c, notFound);
    const refusal = await pickStart(
      deps,
      roomId,
      byUser(c),
      request.start,
      now(),
    );
    return refusal === null ? c.body(null, 204) : refuse(c, refusal);
  });

  app.delete("/rooms/:id/ask", async (c) => {
    const roomId = readId(c.req.param("id"));
    if (roomId === null) return refuse(c, notFound);
    const refusal = await stopAsk(deps, roomId, byUser(c), now());
    return refusal === null ? answerWait(c, roomId) : refuse(c, refusal);
  });

  app.patch("/asks/:id", async (c) => {
    const askId = readId(c.req.param("id"));
    const change = readSlopAskChange(await readBody(c));
    if (change === null)
      return fail(c, "VALIDATION", "wordsPrivate is required");
    // Hanging a puzzle for everyone is for one account, and the API has been told of none.
    if (change.inHouse !== undefined) return refuse(c, { error: "FORBIDDEN" });
    if (change.onWall !== undefined || change.wordsPrivate === undefined)
      return fail(c, "VALIDATION", "there is no wall to change yet");
    const done =
      askId !== null &&
      (await setWordsPrivate(deps.db, askId, byUser(c), change.wordsPrivate));
    return done ? c.body(null, 204) : refuse(c, notFound);
  });

  return app;
}
