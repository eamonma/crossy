// A solved puzzle joining a crew, and a crew's puzzle being taken out (PROTOCOL.md section 12d, "Adding a
// puzzle" and "Taking a puzzle out"). Both hold the room and then its crew, so of two presses at once one
// is first, and a puzzle is never in two crews.
//
// Nobody in the room changes colour (DESIGN.md D40). Each seat keeps its own, and where a room from before
// that leans on the crew's (`games.crew_slots`), everyone's is written down before those go.
import type { Db, DbTx } from "../db/client";
import { holdRoom, keepColours } from "../games/colours";
import type { Refusal } from "./errors";
import { chairsIn, clearRoom, giveRoom, keptIn } from "./repository";
import type { TogetherRoom } from "./repository";
import { canRemovePuzzle } from "./view";

export const solvedBy = (room: TogetherRoom, userId: string): boolean =>
  room.seats.some((seat) => seat.userId === userId && seat.solved);

/**
 * Make a room's puzzle one of a crew's, if no crew has it and this person solved it. The room is held, and
 * the crew.
 */
export async function addPuzzle(
  tx: DbTx,
  room: TogetherRoom & { readonly id: string },
  crewId: string,
  by: string,
  now: Date,
): Promise<void> {
  if (!solvedBy(room, by)) return;
  // One that a crew which has gone had started is added to this one, and not started with it.
  if (room.crewEnded || (room.crewId === null && room.withCrew))
    await free(tx, room.id, now);
  await giveRoom(tx, room.id, crewId);
}

/** Take a puzzle out of a crew. Null when that is done, or it was not in the crew. */
export async function removePuzzle(
  db: Db,
  crewId: string,
  gameId: string,
  by: string,
  now: Date,
): Promise<Refusal | null> {
  return db.transaction(async (tx) => {
    await holdRoom(tx, gameId);
    const chairs = await chairsIn(tx, crewId);
    // Before anything about the room, so that somebody outside the crew learns nothing of it.
    if (!chairs.some((c) => c.userId === by && c.joinedAt !== null))
      return { error: "CREW_NOT_FOUND" };
    const kept = await keptIn(tx, gameId);
    if (kept?.crewId !== crewId) return null;
    if (!canRemovePuzzle(chairs, by, kept)) return { error: "FORBIDDEN" };
    await free(tx, gameId, now);
    return null;
  });
}

/** Leave a room with no crew, and everyone in it with a colour of their own. The room is held, and its crew. */
export async function free(tx: DbTx, gameId: string, now: Date): Promise<void> {
  await keepColours(tx, gameId);
  await clearRoom(tx, gameId, now);
}
