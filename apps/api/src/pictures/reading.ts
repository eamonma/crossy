// Reading a puzzle's picture (PROTOCOL.md section 12, "A picture on the board"): for the people of a room
// and its screens, by hash, from the room's own address. Whoever asks has been let into the room first.
//
// INV-6: an ending is an answer. Until its game is completed the answer for its picture is the answer for
// one that never was, and it is given before the bucket is asked, so that it takes no longer either.
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Context } from "hono";
import { schema } from "@crossy/db";
import { PICTURE_HASH } from "@crossy/protocol";
import type { ApiEnv, AppDeps } from "../context";
import { fail } from "../http/errors";
import { pictureType } from "./clean";

const { games, gameState } = schema;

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
  const [found] = await db
    .select({
      board: has(sql`${games.puzzleSnapshot} -> 'art'`),
      ending: sql<boolean>`(${gameState.completedAt} is not null and ${has(
        sql`${games.puzzleSnapshot} -> 'ending' -> 'art'`,
      )})`,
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
  deps: Pick<AppDeps, "db" | "pictures">,
  gameId: string,
  hash: string,
): Promise<Response> {
  const bytes =
    deps.pictures !== undefined &&
    PICTURE_HASH.test(hash) &&
    (await isShown(deps, gameId, hash))
      ? await deps.pictures.get(hash)
      : null;
  const type = bytes === null ? null : pictureType(bytes);
  // What the bucket gives is served only if it is still what was put there.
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
