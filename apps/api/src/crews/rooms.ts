// Coming into a room, and what that says to its crew. Every way in is one of these, all but one over the
// games module's own `seatJoiner` (games/seat.ts) and one into the waiting room of a puzzle being made:
// joining any of a crew's puzzles, by any door, starts its invitations again (PROTOCOL.md section 12d,
// "Quiet").
import type { Identity } from "@crossy/auth";
import { afterCrewAct } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { holdRoom } from "../games/colours";
import { seatJoiner } from "../games/seat";
import type { SeatResult } from "../games/seat";
import { addPerson } from "../slop/repository";
import {
  mark,
  markQuestionPassed,
  openPuzzle,
  openWait,
} from "./invitation-rows";
import type { Open } from "./invitation-rows";
import { setSwitch, switchOf } from "./repository";

/** Come in by the room's own code. A room of no crew is a seat and nothing more. */
export async function comeIntoRoom(
  db: Db,
  { gameId }: { readonly gameId: string },
  who: Pick<Identity, "userId" | "isAnonymous">,
  now: Date,
): Promise<SeatResult> {
  return db.transaction(async (tx) => {
    // Read under the lock, since a crew can have been invited to the room a moment ago.
    const crewId = await holdRoom(tx, gameId);
    return comeIntoHeldRoom(tx, { gameId, crewId }, who, now);
  });
}

/** The same with the room held already, for an ask's Join, which was decided under its lock (asks/). */
export async function comeIntoHeldRoom(
  tx: DbTx,
  {
    gameId,
    crewId,
  }: { readonly gameId: string; readonly crewId: string | null },
  who: Pick<Identity, "userId" | "isAnonymous">,
  now: Date,
): Promise<SeatResult> {
  return crewId === null
    ? seatJoiner(tx, gameId, who.userId, who.isAnonymous)
    : comeIntoCrewRoom(tx, { gameId, crewId }, who, now);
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
  await cameIn(
    tx,
    crewId,
    who.userId,
    await openPuzzle(tx, gameId, who.userId),
    now,
  );
  return seated;
}

/** Come into the waiting room of a crew's puzzle being made. The crew is held, and then the room. */
export async function comeIntoCrewWait(
  tx: DbTx,
  { roomId, crewId }: { readonly roomId: string; readonly crewId: string },
  userId: string,
  now: Date,
): Promise<void> {
  if (await addPerson(tx, roomId, userId, now))
    await cameIn(tx, crewId, userId, await openWait(tx, roomId, userId), now);
}

/** What coming in by any door is to the crew: they are counted from now, and an invitation is answered. */
async function cameIn(
  tx: DbTx,
  crewId: string,
  userId: string,
  asked: Open | null,
  now: Date,
): Promise<void> {
  await startCounting(tx, crewId, userId, now);
  if (asked === null) return;
  await mark(tx, asked, { joinedAt: now, passedAt: null });
  // Not now to the puzzle was Not now to the crew, and so is taking it back.
  if (asked.passed) await markQuestionPassed(tx, crewId, userId, null);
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
