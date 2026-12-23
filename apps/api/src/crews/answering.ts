// Answering an invitation (PROTOCOL.md section 12d, "Joining" and "Marks"), and coming into a crew's
// puzzle without one. INV-6: a finished board is the solution, so nothing here makes a seat in a room
// that is over. What Join does is `joinOutcome`, decided under the crew's lock over what is true then.
// The session writes that a puzzle is solved before it tells anyone (INV-3), so a Join that reads "not
// solved" was in time.
import { invitationState, joinOutcome } from "@crossy/protocol";
import type {
  InvitationFacts,
  InvitationMark,
  JoinedCrew,
  JoinedGame,
} from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import type { Refusal } from "./errors";
import { invitationOf, mark, markQuestionPassed } from "./invitation-rows";
import type { Asked } from "./invitation-rows";
import { atCrewLimit } from "./people";
import { addMember, lockCrew, roomFacts, seatOf } from "./repository";
import { comeIntoCrewRoom } from "./rooms";
import { inCrew } from "./settings";

export type Joined =
  | JoinedGame
  | (JoinedCrew & {
      /** False for someone who was in it already. */
      readonly isNew: boolean;
    });

/** Do something about one of a person's invitations, with its crew held. */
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
    // Read again: it may have been taken back, or answered on another device, while this waited.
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
  return inCrew(
    db,
    crewId,
    userId,
    async (tx): Promise<JoinedGame | Refusal> => {
      const room = await roomFacts(tx, crewId, gameId, userId);
      if (room === null) return { error: "GAME_NOT_FOUND" };
      const facts = {
        kind: "puzzle",
        askedAt: now.toISOString(),
        ...room,
      } as const;
      const joined = await joinRoom(tx, crewId, gameId, userId, facts, now);
      return "how" in joined
        ? { error: "GAME_ENDED", how: joined.how }
        : joined;
    },
  );
}

/** The one place that seats somebody in a crew's room without its code. */
async function joinRoom(
  tx: DbTx,
  crewId: string,
  gameId: string,
  userId: string,
  facts: InvitationFacts,
  now: Date,
): Promise<
  | JoinedGame
  | { readonly error: "DENIED" }
  | {
      readonly how: Extract<
        ReturnType<typeof joinOutcome>,
        { how: unknown }
      >["how"];
    }
> {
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
    const isPuzzle = invitation.kind === "puzzle";
    switch (what) {
      case "passed":
        // Also just after the solve: the press stands, and nothing more is said.
        if (state !== "waiting" && state !== "ended") break;
        await mark(tx, id, { passedAt: now });
        // One start is one card, so for someone who has not answered the crew it is both answers.
        if (isPuzzle) await markQuestionPassed(tx, crewId, userId, now);
        break;
      case "waiting":
        if (state !== "passed") break;
        await mark(tx, id, { passedAt: null });
        if (isPuzzle) await markQuestionPassed(tx, crewId, userId, null);
        break;
      case "aside":
        if (state === "waiting" && (invitation.asideAt ?? null) === null)
          await mark(tx, id, { asideAt: now });
        break;
      case "told":
        if (state === "ended") await mark(tx, id, { toldAt: now });
        break;
    }
    return null;
  });
}
