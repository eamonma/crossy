// Reading a puzzle's picture, and what the puzzle ends with (PROTOCOL.md section 12, "A picture on the
// board" and "A strip of boards"): for the people of a room and its screens, from the room's own address. Whoever asks has been let
// into the room first.
//
// INV-6: an ending is an answer. Until its game is completed the answer for its picture is the answer for
// one that never was, and it is given before the picture is looked for, so that it takes no longer either.
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Context } from "hono";
import { schema } from "@crossy/db";
import { PICTURE_HASH, showEnding } from "@crossy/protocol";
import type { PuzzleEnding } from "@crossy/protocol";
import { showStaged } from "@crossy/protocol/stage";
import type { EndingShow } from "@crossy/protocol/stage";
import type { ApiEnv, AppDeps } from "../context";
import { fail } from "../http/errors";
import { pictureType } from "./clean";
import { pictureStore } from "./store";

const { games, gameState, slopEndings } = schema;

/** Whether the game's puzzle shows this picture to its people now. Asked in SQL, so that no solution and
 * no ending enters the process. */
async function isShown(
  { db }: Pick<AppDeps, "db">,
  gameId: string,
  hash: string,
): Promise<boolean> {
  const layer = JSON.stringify([{ picture: hash }]);
  const has = (layers: ReturnType<typeof sql>) =>
    sql<boolean>`coalesce(${layers} @> ${layer}::jsonb, false)`;
  const ending = sql`${games.puzzleSnapshot} -> 'ending'`;
  const [found] = await db
    .select({
      board: has(sql`${games.puzzleSnapshot} -> 'art'`),
      ending: sql<boolean>`(${gameState.completedAt} is not null and (${has(
        sql`${ending} -> 'art'`,
      )} or ${has(sql`${ending} #> '{strip,things}'`)}))`,
    })
    .from(games)
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(eq(games.gameId, gameId))
    .limit(1);
  return found !== undefined && (found.board || found.ending);
}

/** Answer with a picture, or with the one answer for every picture that is not there to be read. */
export async function respondPicture(
  c: Context<ApiEnv>,
  deps: Pick<AppDeps, "db">,
  gameId: string,
  hash: string,
): Promise<Response> {
  const bytes =
    PICTURE_HASH.test(hash) && (await isShown(deps, gameId, hash))
      ? await pictureStore(deps.db).get(hash)
      : null;
  const type = bytes === null ? null : pictureType(bytes);
  // What is kept is served only if it is still what was put there.
  if (
    bytes === null ||
    type === null ||
    createHash("sha256").update(bytes).digest("hex") !== hash
  ) {
    c.header("cache-control", "no-store");
    return fail(c, "PICTURE_NOT_FOUND", "no such picture");
  }
  return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
    "content-type": type,
    // Its name is its contents, so it never changes. Private: it is for the people of the room.
    "cache-control": "private, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  });
}

/**
 * Answer with what the game's puzzle ends with, or with the one answer for every game that shows nothing:
 * not solved yet, given up, or a puzzle that has no ending. Until the game is completed neither the puzzle nor
 * what Slop staged for it is looked into at all, so the answer takes as long whatever is there (INV-6).
 *
 * A puzzle ends with its maker's own ending where it has one, and with Slop's show where it has none.
 */
export async function respondEnding(
  c: Context<ApiEnv>,
  { db }: Pick<AppDeps, "db">,
  gameId: string,
): Promise<Response> {
  const [found] = await db
    .select({
      ending: sql<PuzzleEnding | null>`case
        when ${gameState.completedAt} is not null
        then ${games.puzzleSnapshot} -> 'ending'
      end`,
      // A part of a CASE that is not come to is not run.
      show: sql<EndingShow | null>`case
        when ${gameState.completedAt} is not null
        then (select ${slopEndings.show} from ${slopEndings}
               where ${slopEndings.puzzleId} = ${games.puzzleId})
      end`,
    })
    .from(games)
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(eq(games.gameId, gameId))
    .limit(1);
  const ending = found?.ending ?? null;
  const show = found?.show ?? null;
  // What a maker gave the puzzle comes before what Slop staged for it.
  const own =
    ending !== null && (ending.art.length > 0 || ending.strip)
      ? showEnding(ending)
      : null;
  const shown = own ?? (show === null ? null : showStaged(show));
  if (shown === null) {
    c.header("cache-control", "no-store");
    return fail(c, "ENDING_NOT_FOUND", "no ending to show");
  }
  c.header("cache-control", "private, no-cache");
  return c.json(shown);
}
