// What Slop does with time and with an account that goes (design/slop/ARCHITECTURE.md section 5). The
// maker's own rows are the maker's to clear: the API has no grant to write one.
import type { Db, DbTx } from "../db/client";
import { forgetAsker } from "../puzzles/library";
import { deleteOldRooms, eraseFrom, lockRoomsOf } from "./repository";

const KEPT_MS = 7 * 24 * 60 * 60_000;
/** Waiting rooms deleted in one statement, so none holds its locks for long. */
const BATCH = 100;
/** How often finished asks are looked for, beside whenever somebody's screen asks. */
export const LAND_EVERY_MS = 5_000;

/** Delete waiting rooms with no game, a week after their last ask ended. How many went. */
export async function tidySlop(db: Db, now: Date): Promise<number> {
  const before = new Date(now.getTime() - KEPT_MS);
  let deleted = 0;
  for (;;) {
    const gone = await deleteOldRooms(db, before, BATCH);
    deleted += gone;
    if (gone < BATCH) return deleted;
  }
}

/**
 * What deleting an account does here, inside the deletion's transaction: a running ask stops, what they
 * typed is erased, the waiting rooms they opened close, they leave the others, and a puzzle made for them
 * no longer says so. The puzzle stays for whoever is playing.
 *
 * It takes the waiting rooms' locks before it changes anything, and the deletion reads which games the
 * person hosts after that. So a puzzle landing at this moment is either dropped, or is a game that the
 * deletion finds and hands on.
 */
export async function forgetPerson(
  tx: DbTx,
  userId: string,
  now: Date,
): Promise<void> {
  await lockRoomsOf(tx, userId);
  await eraseFrom(tx, userId, now);
  await forgetAsker(tx, userId);
}
