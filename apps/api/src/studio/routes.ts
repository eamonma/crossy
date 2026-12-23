// The Studio's routes (PROTOCOL.md section 12c): HTTP and nothing else. A handler reads the request,
// asks one use case, and answers. A maker's letters are in the request and response bodies here, so
// nothing in this folder logs a body, an address in a document, or a fault's message (INV-S11).
import { Hono } from "hono";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type {
  EditionList,
  PuzzleList,
  PuzzleSaved,
  VersionList,
} from "@crossy/protocol/studio";
import { authMiddleware } from "../auth/middleware";
import type { ApiEnv, AppDeps } from "../context";
import { fail } from "../http/errors";
import { faultForLog } from "../http/fault";
import { requireFeature } from "../http/features";
import { parseCursor, parseLimit, writeCursor } from "../http/pagination";
import { createRateLimiter, rateLimit } from "../http/rate-limit";
import { readDocument } from "./document";
import { isRefusal, refuse } from "./errors";
import type { Refusal } from "./errors";
import { publishPuzzle, withdrawEdition } from "./publishing";
import {
  latestEdition,
  listEditions,
  listPuzzles,
  listVersions,
  openVersion,
  readPuzzle,
  readStanding,
} from "./repository";
import {
  createPuzzle,
  deletePuzzle,
  restoreVersion,
  savePuzzle,
  undeletePuzzle,
} from "./saving";
import { deleteVersion, nameVersion, renameVersion } from "./versions";

const BODY_MAX_BYTES = 1_048_576;
const WRITES_A_MINUTE = 60;
const READS_A_MINUTE = 600;
const PUBLISHES_AN_HOUR = 20;
const NAME_MAX = 200;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The revision an `If-Match` names: one strong tag, `"r7"`. Null for anything else. */
function revisionNamed(header: string): number | null {
  const match = /^"r([1-9]\d{0,9})"$/.exec(header.trim());
  return match === null ? null : Number(match[1]);
}

/** Whether an `If-None-Match` on a read names the revision. A tag a proxy weakened still counts. */
const namesRevision = (header: string, revision: number): boolean =>
  header
    .split(",")
    .some((tag) => tag.trim().replace(/^W\//, "") === `"r${revision}"`);

/** The body as a JSON object, or null. What was wrong with it is not said: a parser quotes it. */
async function readBody(
  c: Context<ApiEnv>,
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await c.req.json();
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** A version's name as it is kept, or null for one that is none. A text column takes no NUL. */
function versionName(name: unknown): string | null {
  if (typeof name !== "string" || name.includes("\0")) return null;
  const trimmed = name.trim();
  return trimmed !== "" && trimmed.length <= NAME_MAX ? trimmed : null;
}
const NAME_RULE = `a name is 1 to ${NAME_MAX} characters`;
const CURSOR_RULE = "cursor is a list's own next";

const answer = (c: Context, result: PuzzleSaved | Refusal): Response =>
  isRefusal(result) ? refuse(c, result) : c.json(result);

export function studioRoutes(deps: AppDeps): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  const { db } = deps;
  const clock = deps.clock ?? ((): Date => new Date());
  const atMost = (limit: number, minutes: number): MiddlewareHandler<ApiEnv> =>
    rateLimit(
      createRateLimiter({
        limit,
        windowMs: minutes * 60_000,
        now: () => clock().getTime(),
      }),
      (c) => c.get("identity").userId,
    );
  const reads = atMost(READS_A_MINUTE, 1);
  const writes = atMost(WRITES_A_MINUTE, 1);
  const publishes = atMost(PUBLISHES_AN_HOUR, 60);
  const studioFeature = requireFeature(deps, "studio");

  app.onError((error, c) => {
    console.error("Studio request failed:", faultForLog(error));
    return fail(c, "INTERNAL", "internal server error");
  });
  app.use("*", async (c, next) => {
    c.header("cache-control", "no-store");
    await next();
  });
  app.use("*", authMiddleware(deps));
  app.use("*", async (c, next) =>
    c.get("identity").isAnonymous
      ? fail(c, "FULL_ACCOUNT_REQUIRED", "the Studio needs a full account")
      : next(),
  );
  app.use("*", (c, next) =>
    c.req.method === "GET" ? reads(c, next) : writes(c, next),
  );
  app.use(
    "*",
    bodyLimit({
      maxSize: BODY_MAX_BYTES,
      onError: (c) => refuse(c, { error: "DOCUMENT_TOO_LARGE" }),
    }),
  );
  app.use("/puzzles/:id/*", async (c, next) => {
    if (UUID.test(c.req.param("id"))) return next();
    return c.req.method === "PUT"
      ? fail(c, "VALIDATION", "a puzzle's id is a UUID")
      : refuse(c, { error: "STUDIO_PUZZLE_NOT_FOUND" });
  });

  // Create with `If-None-Match: *`, save with `If-Match`. Only a create asks for the feature.
  app.put(
    "/puzzles/:id",
    (c, next) =>
      c.req.header("if-none-match") === undefined
        ? next()
        : studioFeature(c, next),
    async (c) => {
      const ifMatch = c.req.header("if-match");
      const ifNoneMatch = c.req.header("if-none-match");
      if (ifMatch === undefined && ifNoneMatch === undefined)
        return refuse(c, { error: "PRECONDITION_REQUIRED" });
      const revision = ifMatch === undefined ? null : revisionNamed(ifMatch);
      const creating = ifNoneMatch?.trim() === "*" && ifMatch === undefined;
      if (!creating && (revision === null || ifNoneMatch !== undefined))
        return fail(
          c,
          "VALIDATION",
          'send If-None-Match: * or If-Match: "r{revision}"',
        );

      const body = await readBody(c);
      if (body === null || !("document" in body))
        return fail(c, "VALIDATION", "the body is JSON with a document");
      const { keepPrevious } = body;
      if (keepPrevious !== undefined && keepPrevious !== "clash")
        return fail(c, "VALIDATION", 'keepPrevious is "clash" or left out');
      const ready = readDocument(body.document);
      if (isRefusal(ready)) return refuse(c, ready);

      const { userId } = c.get("identity");
      const id = c.req.param("id");
      if (revision !== null)
        return answer(
          c,
          await savePuzzle(
            db,
            userId,
            id,
            revision,
            ready,
            keepPrevious,
            clock(),
          ),
        );
      const result = await createPuzzle(db, userId, id, ready, clock());
      if (isRefusal(result)) return refuse(c, result);
      const { created, ...saved } = result;
      return c.json(saved, created ? 201 : 200);
    },
  );

  app.get("/puzzles", async (c) => {
    const after = parseCursor(c.req.query("cursor"));
    if (after === "malformed") return fail(c, "VALIDATION", CURSOR_RULE);
    const page = await listPuzzles(db, c.get("identity").userId, {
      trash: c.req.query("trash") === "1",
      limit: parseLimit(c.req.query("limit")),
      after,
    });
    const body: PuzzleList = {
      puzzles: page.puzzles,
      next: writeCursor(page.next),
    };
    return c.json(body);
  });

  /** The revision of a puzzle that can be read, or why it cannot. */
  const readable = async (
    userId: string,
    id: string,
  ): Promise<{ revision: number } | Refusal> => {
    const standing = await readStanding(db, userId, id);
    if (standing === null) return { error: "STUDIO_PUZZLE_NOT_FOUND" };
    return standing.deletedAt === null ? standing : { error: "PUZZLE_DELETED" };
  };

  app.get("/puzzles/:id", async (c) => {
    const { userId } = c.get("identity");
    const id = c.req.param("id");
    const standing = await readable(userId, id);
    if (isRefusal(standing)) return refuse(c, standing);
    const known = c.req.header("if-none-match");
    if (known !== undefined && namesRevision(known, standing.revision)) {
      c.header("etag", `"r${standing.revision}"`);
      return c.body(null, 304);
    }
    const opened = await readPuzzle(db, userId, id);
    // Deleted between the two reads.
    if (opened === null) return refuse(c, { error: "PUZZLE_DELETED" });
    c.header("etag", `"r${opened.revision}"`);
    return c.json(opened);
  });

  app.delete("/puzzles/:id", async (c) => {
    const { userId } = c.get("identity");
    const refusal = await deletePuzzle(db, userId, c.req.param("id"), clock());
    return refusal === null ? c.body(null, 204) : refuse(c, refusal);
  });

  app.post("/puzzles/:id/undelete", async (c) =>
    answer(
      c,
      await undeletePuzzle(db, c.get("identity").userId, c.req.param("id")),
    ),
  );

  app.get("/puzzles/:id/versions", async (c) => {
    const { userId } = c.get("identity");
    const id = c.req.param("id");
    const after = parseCursor(c.req.query("cursor"));
    if (after === "malformed") return fail(c, "VALIDATION", CURSOR_RULE);
    const standing = await readable(userId, id);
    if (isRefusal(standing)) return refuse(c, standing);
    const limit = parseLimit(c.req.query("limit"));
    const page = await listVersions(db, userId, id, { limit, after });
    const body: VersionList = {
      versions: page.versions,
      next: writeCursor(page.next),
    };
    return c.json(body);
  });

  app.post("/puzzles/:id/versions", async (c) => {
    const { userId } = c.get("identity");
    const body = await readBody(c);
    const name = versionName(body?.name);
    if (name === null) return fail(c, "VALIDATION", NAME_RULE);
    if (!Number.isInteger(body?.revision))
      return fail(c, "VALIDATION", "name the revision to keep");
    const revision = body?.revision as number;
    const id = c.req.param("id");
    const result = await nameVersion(db, userId, id, revision, name, clock());
    if (isRefusal(result)) return refuse(c, result);
    return c.json(result.version, result.added ? 201 : 200);
  });

  app.use("/puzzles/:id/versions/:versionId", async (c, next) =>
    UUID.test(c.req.param("versionId"))
      ? next()
      : refuse(c, { error: "VERSION_NOT_FOUND" }),
  );

  app.get("/puzzles/:id/versions/:versionId", async (c) => {
    const { userId } = c.get("identity");
    const { id, versionId } = c.req.param();
    const standing = await readable(userId, id);
    if (isRefusal(standing)) return refuse(c, standing);
    const version = await openVersion(db, userId, id, versionId);
    return version === null
      ? refuse(c, { error: "VERSION_NOT_FOUND" })
      : c.json(version);
  });

  app.patch("/puzzles/:id/versions/:versionId", async (c) => {
    const { userId } = c.get("identity");
    const { id, versionId } = c.req.param();
    const name = versionName((await readBody(c))?.name);
    if (name === null) return fail(c, "VALIDATION", NAME_RULE);
    const result = await renameVersion(db, userId, id, versionId, name);
    return isRefusal(result) ? refuse(c, result) : c.json(result);
  });

  app.delete("/puzzles/:id/versions/:versionId", async (c) => {
    const { userId } = c.get("identity");
    const { id, versionId } = c.req.param();
    const result = await deleteVersion(db, userId, id, versionId);
    return isRefusal(result) ? refuse(c, result) : c.body(null, 204);
  });

  app.post("/puzzles/:id/restore", async (c) => {
    const { userId } = c.get("identity");
    const id = c.req.param("id");
    const ifMatch = c.req.header("if-match");
    if (ifMatch === undefined)
      return refuse(c, { error: "PRECONDITION_REQUIRED" });
    const revision = revisionNamed(ifMatch);
    if (revision === null)
      return fail(c, "VALIDATION", 'send If-Match: "r{revision}"');
    const versionId = (await readBody(c))?.versionId;
    if (typeof versionId !== "string")
      return fail(c, "VALIDATION", "name the version to restore");
    if (!UUID.test(versionId)) return refuse(c, { error: "VERSION_NOT_FOUND" });
    return answer(
      c,
      await restoreVersion(db, userId, id, revision, versionId, clock()),
    );
  });

  // Publish. Only a puzzle's first edition asks for the feature.
  app.post(
    "/puzzles/:id/editions",
    async (c, next) => {
      const { userId } = c.get("identity");
      const has = await latestEdition(db, userId, c.req.param("id"));
      return has === null ? studioFeature(c, next) : next();
    },
    publishes,
    async (c) => {
      const { userId } = c.get("identity");
      const key = c.req.header("idempotency-key") ?? "";
      if (!UUID.test(key))
        return fail(c, "VALIDATION", "send an Idempotency-Key, a UUID");
      const revision = (await readBody(c))?.revision;
      if (typeof revision !== "number" || !Number.isInteger(revision))
        return fail(c, "VALIDATION", "name the revision to publish");
      const wanted = { puzzleId: c.req.param("id"), revision, key };
      const result = await publishPuzzle(db, userId, wanted, clock());
      if (isRefusal(result)) return refuse(c, result);
      return c.json(result, result.unchanged ? 200 : 201);
    },
  );

  // Editions outlive the puzzle, so listing and withdrawing do not ask where it is.
  app.get("/puzzles/:id/editions", async (c) => {
    const { userId } = c.get("identity");
    const id = c.req.param("id");
    const body: EditionList = { editions: await listEditions(db, userId, id) };
    if (body.editions.length === 0 && !(await readStanding(db, userId, id)))
      return refuse(c, { error: "STUDIO_PUZZLE_NOT_FOUND" });
    return c.json(body);
  });

  app.post("/puzzles/:id/editions/:number/withdraw", async (c) => {
    const { userId } = c.get("identity");
    const { id, number } = c.req.param();
    if (!/^[1-9]\d{0,8}$/.test(number))
      return refuse(c, { error: "EDITION_NOT_FOUND" });
    const now = clock();
    const result = await withdrawEdition(db, userId, id, Number(number), now);
    return isRefusal(result) ? refuse(c, result) : c.json(result);
  });

  return app;
}
