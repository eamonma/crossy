// Coming into a room, and what that says to its crew. Every way in is one of these two, over the games
// module's own `seatJoiner` (games/seat.ts): joining any of a crew's puzzles, by any door, starts its
// invitations again (PROTOCOL.md section 12d, "Quiet").
import type { Identity } from "@crossy/auth";
import { afterCrewAct } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { seatJoiner } from "../games/seat";
import type { SeatResult } from "../games/seat";
import { mark, markQuestionPassed, openPuzzle } from "./invitation-rows";
import { lockCrew, setSwitch, switchOf } from "./repository";

/** Come in by the room's own code. A room of no crew is a seat and nothing more. */
export async function comeIntoRoom(
  db: Db,
  room: { readonly gameId: string; readonly crewId: string | null },
  who: Pick<Identity, "userId" | "isAnonymous">,
  now: Date,
): Promise<SeatResult> {
  const { gameId, crewId } = room;
  if (crewId === null)
    return seatJoiner(db, gameId, who.userId, who.isAnonymous);
  return db.transaction(async (tx) => {
    await lockCrew(tx, crewId);
    return comeIntoCrewRoom(tx, { gameId, crewId }, who, now);
  });
}

/** The same with the crew held already, for a Join that was decided under its lock. */
export async function comeIntoCrewRoom(
  tx: DbTx,
  { gameId, crewId }: { readonly gameId: string; readonly crewId: string },
  who: Pick<Identity, "userId" | "isAnonymous">,
  now: Date,
): Promise<SeatResult> {
  const seated = await seatJoiner(tx, gameId, who.userId, who.isAnonymous);
  if (seated.denied || !seated.isNew) return seated;
  await startCounting(tx, crewId, who.userId, now);
  const asked = await openPuzzle(tx, gameId, who.userId);
  if (asked !== null) {
    await mark(tx, asked.id, { joinedAt: now, passedAt: null });
    // Not now to the puzzle was Not now to the crew, and so is taking it back.
    if (asked.passed) await markQuestionPassed(tx, crewId, who.userId, null);
  }
  return seated;
}

/** They came into one of the crew's puzzles, so what went by before no longer counts. */
export async function startCounting(
  tx: DbTx,
  crewId: string,
  userId: string,
  now: Date,
): Promise<void> {
  const before = await switchOf(tx, crewId, userId);
  if (before === null) return;
  const { person } = afterCrewAct(before, "join", now.toISOString());
  await setSwitch(tx, crewId, userId, person);
}
