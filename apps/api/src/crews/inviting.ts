// Inviting a crew to a puzzle that is already being solved (PROTOCOL.md section 12d, "Inviting a crew
// midway"). It is a start that comes late: the puzzle is the crew's from now on, and whoever is not at the
// board is asked by the rule of a start.
import type { Db } from "../db/client";
import { endOf } from "../games/colours";
import type { RateLimitResult } from "../http/rate-limit";
import type { Refusal } from "./errors";
import { addInvitations, giveBack } from "./invitation-rows";
import type { Written } from "./push";
import {
  barredFrom,
  chairsIn,
  giveRoom,
  lockCrew,
  lockRoom,
} from "./repository";
import { free } from "./removing";
import { startCounting } from "./rooms";
import { mayStart, whoIsAsked } from "./starting";

/** The invitations it wrote, for phones, when it is done or was done before. `spend` counts one start
 * against the person's hour. */
export async function inviteCrew(
  db: Db,
  crewId: string,
  gameId: string,
  by: string,
  now: Date,
  spend: () => RateLimitResult,
): Promise<{ readonly asked: readonly Written[] } | Refusal> {
  return db.transaction(async (tx) => {
    // The room and then the crew, in the order every path takes them.
    const room = await lockRoom(tx, gameId);
    await lockCrew(tx, crewId);
    const chairs = await chairsIn(tx, crewId);
    const inside = new Set(
      chairs.flatMap((c) => (c.joinedAt === null ? [] : c.userId)),
    );
    // Before anything about the room, so that somebody outside the crew learns nothing of it.
    if (!inside.has(by)) return { error: "CREW_NOT_FOUND" };
    const here = new Set(room?.seats.map((seat) => seat.userId));
    if (room === null || !here.has(by)) return { error: "NOT_TOGETHER" };
    if (room.crewId !== null && !room.crewEnded) return { asked: [] };
    // People the host has never met would come in, and the host may not be told that there is a crew.
    const host = room.seats.find((seat) => seat.role === "host")?.userId;
    if (host === undefined || !inside.has(host))
      return { error: "NOT_TOGETHER" };
    const how = await endOf(tx, gameId);
    if (how !== null) return { error: "GAME_ENDED", how };
    const over = await mayStart(tx, crewId, now, spend);
    if (over !== null) return over;

    await free(tx, gameId, now);
    // As one the crew started, but nobody was given a colour by it: each seat keeps its own.
    await giveRoom(tx, gameId, crewId, {});
    for (const userId of here)
      if (inside.has(userId)) await startCounting(tx, crewId, userId, now);
    const people = await whoIsAsked(
      tx,
      crewId,
      new Set([...here, ...(await barredFrom(tx, gameId))]),
      now,
    );
    const puzzle = { crewId, gameId, askedBy: host };
    // Somebody asked to it before, by a crew it was taken out of, has that one invitation and no other.
    const back = await giveBack(tx, puzzle, people, now);
    const asked = await addInvitations(
      tx,
      puzzle,
      people.filter((person) => !back.has(person.userId)),
      now,
    );
    return { asked: asked.map((one) => ({ ...one, kind: "puzzle" })) };
  });
}
