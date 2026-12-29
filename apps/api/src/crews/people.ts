// Coming into a crew by its link, leaving it, and being removed from it (PROTOCOL.md section 12d). Each
// is one transaction that locks the crew first. Rooms are not touched by any of them: whoever has a
// seat in one keeps it.
import { CREW_MAX_EACH, isCrewToken, longestIn } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { chosenSlotOf } from "../identity/chosen-slot";
import type { Refusal } from "./errors";
import {
  addMember,
  addRemoval,
  chairsIn,
  crewIdsOf,
  crewOfLink,
  crewsToLeave,
  endInvitations,
  forgetTimes,
  hasAsked,
  isFull,
  lockCrew,
  lockPerson,
  slotFor,
  takeOut,
  wasRemoved,
} from "./repository";

export interface CameIn {
  readonly crewId: string;
  /** False for someone who was in it already. */
  readonly isNew: boolean;
}

/** Whether a person is in as many crews as one can be. Holds them, so two at once count both. */
export async function atCrewLimit(tx: DbTx, userId: string): Promise<boolean> {
  await lockPerson(tx, userId);
  return (await crewIdsOf(tx, userId)).length >= CREW_MAX_EACH;
}

export async function joinByLink(
  db: Db,
  userId: string,
  token: string,
  now: Date,
): Promise<CameIn | Refusal> {
  if (!isCrewToken(token)) return { error: "CREW_LINK_NOT_FOUND" };
  return db.transaction(async (tx): Promise<CameIn | Refusal> => {
    const found = await crewOfLink(tx, token);
    if (found === null) return { error: "CREW_LINK_NOT_FOUND" };
    const { crewId } = found;
    await lockCrew(tx, crewId);
    // Read again under the lock: someone may have replaced the link, or been the last to leave.
    const link = await crewOfLink(tx, token);
    if (link === null) return { error: "CREW_LINK_NOT_FOUND" };
    if (link.replaced) return { error: "CREW_LINK_REPLACED" };

    const chairs = await chairsIn(tx, crewId);
    const chair = chairs.find((c) => c.userId === userId);
    if (chair !== undefined && chair.joinedAt !== null)
      return { crewId, isNew: false };
    if (await wasRemoved(tx, crewId, userId)) return { error: "DENIED" };
    if (await atCrewLimit(tx, userId)) return { error: "CREW_LIMIT" };
    // An open question holds a chair already.
    if (chair === undefined && isFull(chairs)) return { error: "CREW_FULL" };
    const slot =
      chair?.slot ?? slotFor(userId, chairs, await chosenSlotOf(tx, userId));
    await addMember(tx, crewId, userId, slot, now);
    return { crewId, isNew: true };
  });
}

/** Leave a crew. Nothing happens to someone who is not in it, or for a crew that does not exist. */
export async function leaveCrew(
  db: Db,
  crewId: string,
  userId: string,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    if ((await lockCrew(tx, crewId)) !== null)
      await takeOut(tx, crewId, userId, now);
  });
}

/** Remove a person, or take a question back. Null when it is done, or was already. */
export async function removePerson(
  db: Db,
  crewId: string,
  by: string,
  userId: string,
  now: Date,
): Promise<Refusal | null> {
  return db.transaction(async (tx) => {
    if ((await lockCrew(tx, crewId)) === null)
      return { error: "CREW_NOT_FOUND" };
    const chairs = await chairsIn(tx, crewId);
    if (!chairs.some((c) => c.userId === by && c.joinedAt !== null))
      return { error: "CREW_NOT_FOUND" };
    if (userId === by) return { error: "FORBIDDEN" };

    const chair = chairs.find((c) => c.userId === userId);
    const longest = longestIn(chairs)!.userId === by;
    const askedThem =
      chair === undefined
        ? await hasAsked(tx, crewId, by, userId)
        : chair.askedBy === by;
    if (!longest && !askedThem) return { error: "FORBIDDEN" };

    if (chair === undefined) return null;
    if (chair.joinedAt === null) {
      // The question, and the one puzzle that went with it.
      await endInvitations(tx, crewId, userId, now);
      return null;
    }
    await takeOut(tx, crewId, userId, now);
    await addRemoval(tx, crewId, userId, by, now);
    return null;
  });
}

/**
 * What deleting an account does to crews, inside the deletion's transaction: the same as leaving every
 * one, and as every open question to them being taken back. When they were in each goes too, and in the
 * ones they left long ago. Locks in order of id.
 */
export async function leaveEveryCrew(
  tx: DbTx,
  userId: string,
  now: Date,
): Promise<void> {
  for (const crewId of await crewsToLeave(tx, userId)) {
    await lockCrew(tx, crewId);
    await takeOut(tx, crewId, userId, now);
    await endInvitations(tx, crewId, userId, now);
  }
  await forgetTimes(tx, userId);
}
