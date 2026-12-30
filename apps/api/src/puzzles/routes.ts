// Puzzle catalog routes (PROTOCOL.md §12, DESIGN.md §7). `POST /puzzles` ingests a puzzle
// document, either the legacy bare XWord Info body or the `{format, document}` envelope, through
// the anti-corruption layer (dispatch.ts picks the translator) and returns the puzzle VIEW: typed
// `ClientPuzzle`, so the stored solution never appears in the response (INV-6, structural, not a
// runtime strip). A malformed or unacceptable puzzle returns one named rejection code; the code
// is chosen by the dispatch rules and the ACL's fixed check order, and the response body carries
// no solution or document content on any path. Full accounts only.
import { Buffer } from "node:buffer";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { schema } from "@crossy/db";
import {
  deriveMask,
  LEFT_OUT,
  PUZZLE_AND_PICTURES_MAX_BYTES,
  PUZZLE_BODY_MAX_BYTES,
  toClientPuzzle,
} from "@crossy/protocol";
import type { ClientPuzzle, LeftOut, Mask } from "@crossy/protocol";
import type { AppDeps, ApiEnv } from "../context";
import { fail } from "../http/errors";
import { parseBefore, parseLimit } from "../http/pagination";
import { authMiddleware } from "../auth/middleware";
import { placePictures, readSent } from "../pictures/placing";
import { pictureStore } from "../pictures/store";
import { dispatchIngest } from "./dispatch";
import { isObject } from "./ingest";
import { addToLibrary } from "./library";

/**
 * The `POST /puzzles` response (PROTOCOL.md §12). `puzzle` is `ClientPuzzle`: no solution field,
 * structurally. `duplicate` is present and `true` only on the idempotent dedup path (D23), where
 * the status is `200` and the body carries the caller's existing row; a fresh insert is `201` and
 * omits `duplicate` (absent reads as `false`). The content digest is never a field here (INV-6).
 */
interface PuzzleView {
  readonly puzzleId: string;
  readonly puzzle: ClientPuzzle;
  readonly duplicate?: true;
  /** What the document had that the puzzle does not, by kind and never by content (INV-6). */
  readonly leftOut?: readonly LeftOut[];
}

/**
 * One row of `GET /puzzles`: a puzzle the caller uploaded, for the signed-in home list.
 *
 * INV-6: built from an explicit column list, never a select-all of the `puzzles` table (whose
 * `data` column holds the solution). Geometry (rows, cols) is projected out of `data` in SQL,
 * so the solution-bearing jsonb never enters the process. `features` is the detected-feature
 * flags (rebus, circles, ...), which carry no solution. `title`/`author` are the display metadata
 * ingestion parses, read from their own columns (never from `data`), null when the document
 * carried none; they are shown back verbatim and are not solutions (INV-6 untouched).
 *
 * `mask` is the black-square silhouette (PROTOCOL.md §12): an array of row strings of `#` and `.`,
 * derived from the puzzle's block indices, the one other pattern-only field projected out of
 * `data` (`data -> 'blocks'`, a jsonb array of integers). It carries the pattern and nothing else:
 * no letters, no numbering, no solution (INV-6 untouched). Only geometry and blocks cross into the
 * process; the solution-bearing `data` is never selected whole.
 */
interface PuzzleSummary {
  readonly puzzleId: string;
  readonly createdAt: string;
  readonly rows: number;
  readonly cols: number;
  readonly features: unknown;
  readonly title: string | null;
  readonly author: string | null;
  readonly mask: Mask;
}

export function puzzleRoutes(deps: AppDeps): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  app.use("*", authMiddleware(deps));

  const limitBody = bodyLimit({
    maxSize: PUZZLE_AND_PICTURES_MAX_BYTES,
    onError: (c) => fail(c, "FILE_TOO_BIG", "the body is over the size cap"),
  });
  app.post("/", limitBody, async (c) => {
    const identity = c.get("identity");
    if (identity.isAnonymous) {
      return fail(
        c,
        "FULL_ACCOUNT_REQUIRED",
        "ingesting a puzzle requires a full account",
      );
    }

    const tooBig = () =>
      fail(c, "FILE_TOO_BIG", "the document is over the size cap");
    const text = await c.req.text();
    const size = Buffer.byteLength(text);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return size > PUZZLE_BODY_MAX_BYTES
        ? tooBig()
        : fail(c, "VALIDATION", "request body must be JSON");
    }
    // The pictures have limits of their own, so what they weigh is not the document's.
    const sent = readSent(isObject(body) ? body["pictures"] : undefined);
    const weight = [...sent.values()].reduce(
      (sum, { length }) => sum + length,
      0,
    );
    if (size - weight > PUZZLE_BODY_MAX_BYTES) return tooBig();

    const parsed = dispatchIngest(body);
    if (!parsed.ok) {
      // One named rejection with a stable code; the message never echoes solution or
      // document content (INV-6 discipline, PROTOCOL.md §12).
      return fail(c, parsed.code, parsed.message, parsed.facts);
    }

    const { puzzle, missing } = await placePictures(
      pictureStore(deps.db),
      parsed.puzzle,
      parsed.pictures,
      sent,
    );
    const leftOut = LEFT_OUT.filter(
      (one) => parsed.leftOut.includes(one) || (missing && one === "pictures"),
    );

    // Into the caller's library, solutions included, server-side only (library.ts). A re-post of
    // the same content finds the caller's own row and never blocks (DESIGN.md D23, PROTOCOL.md §12).
    // `source.format` records the registry format on every ingest path, legacy included (DESIGN.md
    // §7: a debugging fact, not behavior).
    const added = await addToLibrary(
      deps.db,
      identity.userId,
      { ...parsed, puzzle },
      { kind: "upload", format: parsed.format },
    );
    if (!added.ok) return fail(c, added.code, added.message);

    // A digest match is a whole-object match (D23), so the row found holds this same puzzle, and
    // the one client view, which drops the solution by type (INV-6), serves both outcomes.
    const view: PuzzleView = {
      puzzleId: added.puzzleId,
      puzzle: toClientPuzzle(puzzle),
      ...(!added.added && { duplicate: true }),
      ...(leftOut.length > 0 && { leftOut }),
    };
    return c.json(view, added.added ? 201 : 200);
  });

  // GET /puzzles: the caller's library, newest first: their uploads, and the current editions of what
  // they made in the Studio (PROTOCOL.md §12c). Visibility is `created_by = caller`, so a caller
  // sees only their own, and a retired puzzle is left out. Any authenticated caller may ask; a
  // guest never uploaded one (POST /puzzles is full-account-only), so their list is simply
  // empty, which needs no special case. Cursor pagination by `createdAt`.
  app.get("/", async (c) => {
    const identity = c.get("identity");

    const limit = parseLimit(c.req.query("limit"));
    const beforeResult = parseBefore(c.req.query("before"));
    if (!beforeResult.ok) {
      return fail(c, "VALIDATION", "before must be an ISO 8601 timestamp");
    }
    const before = beforeResult.before;

    // INV-6: an explicit column list, never a select-all. Geometry is projected out of `data`
    // in SQL (`->> 'rows'`/`'cols'`), so the solution-bearing jsonb never crosses into the
    // process; only `features` (no solution) is returned whole. `blocks` is the other pattern-only
    // field the mask needs: `data -> 'blocks'` is a jsonb array of integer cell indices, no
    // solution, projected the same way. The mask itself is derived below (deriveMask); the
    // solution never enters this query.
    const rows = await deps.db
      .select({
        puzzleId: schema.puzzles.puzzleId,
        createdAt: schema.puzzles.createdAt,
        features: schema.puzzles.features,
        title: schema.puzzles.title,
        author: schema.puzzles.author,
        puzzleRows: sql<number>`(${schema.puzzles.data} ->> 'rows')::int`,
        puzzleCols: sql<number>`(${schema.puzzles.data} ->> 'cols')::int`,
        blocks: sql<number[]>`${schema.puzzles.data} -> 'blocks'`,
      })
      .from(schema.puzzles)
      .where(
        and(
          eq(schema.puzzles.createdBy, identity.userId),
          isNull(schema.puzzles.retiredAt),
          before === null ? undefined : lt(schema.puzzles.createdAt, before),
        ),
      )
      .orderBy(desc(schema.puzzles.createdAt), desc(schema.puzzles.puzzleId))
      .limit(limit);

    const puzzles: PuzzleSummary[] = rows.map((r) => ({
      puzzleId: r.puzzleId,
      createdAt: r.createdAt.toISOString(),
      rows: r.puzzleRows,
      cols: r.puzzleCols,
      features: r.features,
      title: r.title,
      author: r.author,
      // The pattern-only silhouette, derived from geometry and block indices (PROTOCOL.md §12).
      mask: deriveMask({
        rows: r.puzzleRows,
        cols: r.puzzleCols,
        blocks: r.blocks ?? [],
      }),
    }));
    return c.json({ puzzles });
  });

  return app;
}
