// Answering an invitation (PROTOCOL.md section 12d, "Joining" and "Marks"), and coming into a crew's
// puzzle, or into the wait for one, without. INV-6: a finished board is the solution, so nothing here
// makes a seat in a room that is over. What Join does is `joinOutcome`, decided under the crew's lock over
// what is true then.
// The session writes that a puzzle is solved before it tells anyone (INV-3), so a Join that reads "not
// solved" was in time.
import { invitationState, joinOutcome } from "@crossy/protocol";
import type {
  InvitationFacts,
  InvitationMark,
  JoinedCrew,
  JoinedGame,
  JoinedWait,
} from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import type { Refusal as SlopRefusal } from "../slop/errors";
import { byId, isBeingMade, isIn, lockRoom } from "../slop/repository";
import type { Refusal } from "./errors";
import {
  invitationOf,
  mark,
  markQuestionPassed,
  markTold,
} from "./invitation-rows";
import type { Asked } from "./invitation-rows";
import { atCrewLimit } from "./people";
import { addMember, lockCrew, roomFacts, seatOf } from "./repository";
import { comeIntoCrewRoom, comeIntoCrewWait } from "./rooms";
import { inCrew } from "./settings";

export type Joined =
  | JoinedGame
  | JoinedWait
  | (JoinedCrew & {
      /** False for someone who was in it already. */
      readonly isNew: boolean;
    });

/** Do something about one of a person's invitations, with its crew held, and its waiting room after. */
async function withInvitation<T>(
  db: Db,
  invitationId: string,
  userId: string,
  act: (tx: DbTx, invitation: Asked) => Promise<T>,
): Promise<T | Refusal> {
  return db.transaction(async (tx) => {
    const found = await invitationOf(tx, invitationId, userId);
    if (found === null) return { error: "INVITATION_NOT_FOUND" } as const;
    await lockCrew(tx, found.crewId);
    if (found.roomId !== null) await lockRoom(tx, byId(found.roomId));
    // Read again: it may have been taken back, answered on another device or become a puzzle's, while this
    // waited.
    const invitation = await invitationOf(tx, invitationId, userId);
    if (invitation === null) return { error: "INVITATION_NOT_FOUND" } as const;
    return act(tx, invitation);
  });
}

export function joinInvitation(
  db: Db,
  invitationId: string,
  userId: string,
  now: Date,
): Promise<Joined | Refusal> {
  return withInvitation(
    db,
    invitationId,
    userId,
    async (tx, invitation): Promise<Joined | Refusal> => {
      const { crewId, gameId, slot } = invitation;
      if (gameId !== null) {
        const joined = await joinRoom(
          tx,
          crewId,
          gameId,
          userId,
          invitation,
          now,
        );
        return "how" in joined
          ? { error: "INVITATION_ENDED", how: joined.how }
          : joined;
      }
      if (invitation.kind === "wait") {
        const joined = await joinWait(tx, invitation, invitation, userId, now);
        return "how" in joined
          ? { error: "INVITATION_ENDED", how: joined.how }
          : joined;
      }
      const outcome = joinOutcome(invitation);
      if (outcome.join === "already") return { crewId, isNew: false };
      if (outcome.join === "denied") return { error: "DENIED" };
      if (outcome.join === "ended")
        return { error: "INVITATION_ENDED", how: outcome.how };
      if (await atCrewLimit(tx, userId)) return { error: "CREW_LIMIT" };
      await addMember(tx, crewId, userId, slot!, now);
      return { crewId, isNew: true };
    },
  );
}

/** Come into the crew's puzzle as someone in the crew, asked to it or not. */
export function joinCrewGame(
  db: Db,
  crewId: string,
  gameId: string,
  userId: string,
  now: Date,
): Promise<JoinedGame | Refusal> {
  return inCrew(db, crewId, userId, (tx) =>
    joinGameOf(tx, crewId, gameId, userId, now),
  );
}

async function joinGameOf(
  tx: DbTx,
  crewId: string,
  gameId: string,
  userId: string,
  now: Date,
): Promise<JoinedGame | Refusal> {
  const room = await roomFacts(tx, crewId, gameId, userId);
  if (room === null) return { error: "GAME_NOT_FOUND" };
  const facts = {
    kind: "puzzle",
    askedAt: now.toISOString(),
    ...room,
  } as const;
  const joined = await joinRoom(tx, crewId, gameId, userId, facts, now);
  return "how" in joined ? { error: "GAME_ENDED", how: joined.how } : joined;
}

/** Come into the wait for a crew's puzzle as someone in the crew, or into the puzzle once it is one. */
export function joinCrewWait(
  db: Db,
  crewId: string,
  roomId: string,
  userId: string,
  now: Date,
): Promise<JoinedWait | JoinedGame | Refusal | SlopRefusal> {
  return inCrew(
    db,
    crewId,
    userId,
    async (tx): Promise<JoinedWait | JoinedGame | Refusal | SlopRefusal> => {
      const room = await lockRoom(tx, byId(roomId));
      if (room === null || room.crewId !== crewId)
        return { error: "SLOP_NOT_FOUND" };
      if (room.gameId !== null)
        return joinGameOf(tx, crewId, room.gameId, userId, now);
      const facts = {
        kind: "wait",
        askedAt: now.toISOString(),
        in: await isIn(tx, roomId, userId),
        neverMade: !(await isBeingMade(tx, roomId)),
      } as const;
      const joined = await joinWait(tx, { roomId, crewId }, facts, userId, now);
      return "how" in joined
        ? { error: "SLOP_OVER", how: "neverMade" }
        : joined;
    },
  );
}

type JoinEnd = {
  readonly how: Extract<
    ReturnType<typeof joinOutcome>,
    { how: unknown }
  >["how"];
};

/** The one place that lets somebody into a crew's waiting room without its link. The room is held. */
async function joinWait(
  tx: DbTx,
  {
    roomId,
    crewId,
  }: { readonly roomId: string | null; readonly crewId: string },
  facts: InvitationFacts,
  userId: string,
  now: Date,
): Promise<JoinedWait | JoinEnd> {
  const outcome = joinOutcome(facts);
  if (outcome.join === "ended") return { how: outcome.how };
  // One whose waiting room is deleted was never made, which is an end.
  const waitingRoomId = roomId!;
  if (outcome.join === "in")
    await comeIntoCrewWait(tx, { roomId: waitingRoomId, crewId }, userId, now);
  return { waitingRoomId };
}

/** The one place that seats somebody in a crew's room without its code. */
async function joinRoom(
  tx: DbTx,
  crewId: string,
  gameId: string,
  userId: string,
  facts: InvitationFacts,
  now: Date,
): Promise<JoinedGame | { readonly error: "DENIED" } | JoinEnd> {
  const outcome = joinOutcome(facts);
  if (outcome.join === "denied") return { error: "DENIED" };
  if (outcome.join === "ended") return { how: outcome.how };
  if (outcome.join === "already")
    return { gameId, role: (await seatOf(tx, gameId, userId))! };
  const seated = await comeIntoCrewRoom(
    tx,
    { gameId, crewId },
    // Crews are for full accounts, which the routes have checked.
    { userId, isAnonymous: false },
    now,
  );
  return seated.denied ? { error: "DENIED" } : { gameId, role: seated.role };
}

/** Write down a press or a sight of a card. A mark that no longer means anything changes nothing. */
export async function markInvitation(
  db: Db,
  invitationId: string,
  userId: string,
  what: InvitationMark,
  now: Date,
): Promise<Refusal | null> {
  return withInvitation(db, invitationId, userId, async (tx, invitation) => {
    const { state } = invitationState(invitation, now.toISOString());
    const { crewId, id } = invitation;
    const isPuzzle = invitation.kind !== "crew";
    switch (what) {
      case "passed":
        // Also just after the solve: the press stands, and nothing more is said.
        if (state !== "waiting" && state !== "ended") break;
        await mark(tx, invitation, { passedAt: now });
        // One start is one card, so for someone who has not answered the crew it is both answers.
        if (isPuzzle) await markQuestionPassed(tx, crewId, userId, now);
        break;
      case "waiting":
        if (state !== "passed") break;
        await mark(tx, invitation, { passedAt: null });
        if (isPuzzle) await markQuestionPassed(tx, crewId, userId, null);
        break;
      case "aside":
        if (state === "waiting" && (invitation.asideAt ?? null) === null)
          await mark(tx, invitation, { asideAt: now });
        break;
      case "told":
        if (state === "ended") await markTold(tx, id, now);
        break;
    }
    return null;
  });
}
