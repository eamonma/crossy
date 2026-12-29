// A waiting room's link (PROTOCOL.md section 12e, "The link"): what a stranger who holds it may read, and
// what pressing it does. The rules are packages/protocol's (vectors/slop/wait.json, `link` and `join`).
// The token is a secret, so nothing here logs one.
import type { Identity } from "@crossy/auth";
import { isSlopToken, joinSlop, linkShown } from "@crossy/protocol";
import type { JoinedSlop, SlopLinkView } from "@crossy/protocol";
import { comeIntoCrewWait, comeIntoHeldRoom } from "../crews/rooms";
import { lockWithCrew } from "../crews/wait-rows";
import type { Db } from "../db/client";
import { holdRoom } from "../games/colours";
import type { Refusal } from "./errors";
import {
  addPerson,
  byToken,
  gameAndNames,
  gameFactsFor,
  isIn,
  latestAsk,
  lockRoom,
  nameOf,
  peopleIn,
  readRoom,
} from "./repository";
import type { AskWithJob } from "./repository";
import { askFacts } from "./waiting";

/** When the latest ask ended with no puzzle, whichever of the API and the maker has written it down. */
const endedAt = ({ ask, making, finishedAt }: AskWithJob): string | null =>
  (
    ask.endedAt ?? (making?.state === "failed" ? finishedAt : null)
  )?.toISOString() ?? null;

/** What the link's page is sent, or null when no waiting room has this link. */
export async function linkView(
  db: Db,
  token: string,
  now: Date,
): Promise<SlopLinkView | null> {
  const room = isSlopToken(token) ? await readRoom(db, byToken(token)) : null;
  if (room === null) return null;
  const latest = await latestAsk(db, room.roomId);
  const played =
    room.gameId === null ? null : await gameAndNames(db, room.gameId);
  return linkShown({
    now: now.toISOString(),
    host: room.closedAt === null ? await nameOf(db, room.hostId) : null,
    people:
      played?.names ??
      (await peopleIn(db, room.roomId)).map((person) => person.name),
    endedAt: endedAt(latest),
    closedAt: room.closedAt?.toISOString() ?? null,
    game: played?.game ?? null,
    ask: askFacts(latest.ask),
    making: latest.making,
  });
}

/**
 * Press the link: into the waiting room, or into the game it became. Under the waiting room's lock, so
 * somebody who presses as the game is made is among the people seated or is given a seat after.
 *
 * INV-6: no seat is made in a game that is over, since a finished board is the answer. The session writes
 * that a puzzle is solved before it tells anyone (INV-3), so a press that reads "not over" was in time.
 *
 * In a crew's waiting room this is a door like any other of the crew's, and goes through crews/rooms.ts. To
 * somebody from outside the crew it is a seat and nothing more. Once there is a game it is the game's own
 * crew that counts, since the puzzle can be taken out of the one it was made for.
 */
export async function joinByLink(
  db: Db,
  token: string,
  { userId, isAnonymous }: Pick<Identity, "userId" | "isAnonymous">,
  now: Date,
): Promise<JoinedSlop | Refusal> {
  if (!isSlopToken(token)) return { error: "SLOP_LINK_NOT_FOUND" };
  return db.transaction(async (tx): Promise<JoinedSlop | Refusal> => {
    // The room it became comes first, in the order every path takes, since a seat there is given a colour.
    const landed = (await readRoom(tx, byToken(token)))?.gameId ?? null;
    if (landed !== null) await holdRoom(tx, landed);
    const room =
      landed === null
        ? await lockWithCrew(tx, byToken(token))
        : await lockRoom(tx, byToken(token));
    if (room === null) return { error: "SLOP_LINK_NOT_FOUND" };
    const latest = await latestAsk(tx, room.roomId);
    const { crewId, gameId, roomId } = room;
    const game =
      gameId === null ? null : await gameFactsFor(tx, gameId, userId);
    const to = joinSlop({
      now: now.toISOString(),
      waiting: await isIn(tx, room.roomId, userId),
      endedAt: endedAt(latest),
      closedAt: room.closedAt?.toISOString() ?? null,
      game,
    });
    switch (to.join) {
      case "wait":
        if (crewId === null) await addPerson(tx, roomId, userId, now);
        else await comeIntoCrewWait(tx, { roomId, crewId }, userId, now);
        return { waitingRoomId: roomId };
      case "game": {
        if (game!.seated) return { gameId: gameId! };
        const seat = await comeIntoHeldRoom(
          tx,
          { gameId: gameId!, crewId: game!.crewId },
          { userId, isAnonymous },
          now,
        );
        return seat.denied ? { error: "DENIED" } : { gameId: gameId! };
      }
      case "denied":
        return { error: "DENIED" };
      case "over":
        return {
          error: "SLOP_OVER",
          how: to.how,
          ...(to.how === "solved" && { puzzleId: latest.ask.puzzleId! }),
        };
    }
  });
}
