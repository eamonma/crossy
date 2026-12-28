// Asking somebody about a clue, coming into a room by an ask, and muting a room (PROTOCOL.md section 12h).
// What becomes of an ask is `askOutcome` and what Join does is `askJoin`, both pinned by vectors/asks and
// decided over what is true while the room is held.
//
// INV-6: a finished board is the solution, so no ask stands in a room that is over and nobody comes in by
// one. The session writes that a puzzle is solved before it tells anyone (INV-3), so a Join that reads "not
// over" was in time.
import type { Identity } from "@crossy/auth";
import { askJoin, askOutcome, askStands, askWasFilled } from "@crossy/protocol";
import type { AskRequest, JoinedGame, EndAsksRequest } from "@crossy/protocol";
import { comeIntoHeldRoom } from "../crews/rooms";
import type { Db } from "../db/client";
import { holdRoom } from "../games/colours";
import type { RateLimiter } from "../http/rate-limit";
import type { Refusal } from "./errors";
import {
  askingFacts,
  asksOf,
  dropAsksAbout,
  holdGame,
  mute,
  placeIn,
  unmute,
  wasAsked,
  writeAsk,
} from "./repository";

export interface Asked {
  /** False when the room's host had removed them. Whoever asked is not told, and nor is anyone else. */
  readonly written: boolean;
}

/**
 * Ask one person about one clue. `again` counts one person's asks to another; it is spent only by an ask that
 * is not refused for another reason, and the same whatever is true of the person asked.
 */
export function askAbout(
  db: Db,
  gameId: string,
  askerId: string,
  { userId, clue, filled }: AskRequest,
  again: RateLimiter,
  now: Date,
): Promise<Asked | Refusal> {
  return db.transaction(async (tx): Promise<Asked | Refusal> => {
    if (!(await holdGame(tx, gameId))) return { error: "GAME_NOT_FOUND" };
    const facts = await askingFacts(tx, gameId, askerId, userId, clue);
    if (facts === null) return { error: "GAME_NOT_FOUND" };
    const outcome = askOutcome({ ...facts, self: askerId === userId });
    if ("error" in outcome) return outcome;
    const allowed = again.check(`${askerId}:${userId}`);
    if (!allowed.ok)
      return { error: "RATE_LIMITED", retryAfterSec: allowed.retryAfterSec };
    if (outcome.ask === "nothing") return { written: false };
    const wasFilled = askWasFilled(filled ?? null, facts.clue === "filled");
    const row = { gameId, userId, askedBy: askerId, clue, wasFilled };
    await writeAsk(tx, row, now);
    return { written: true };
  });
}

/** Come into a room because somebody in it asked. Someone in it already is in it. */
export function joinByAsk(
  db: Db,
  gameId: string,
  who: Pick<Identity, "userId" | "isAnonymous">,
  now: Date,
): Promise<JoinedGame | Refusal> {
  return db.transaction(async (tx): Promise<JoinedGame | Refusal> => {
    await holdRoom(tx, gameId);
    const place = await placeIn(tx, gameId, who.userId);
    // A room that does not exist is one nobody asked them into.
    if (place === null) return { error: "ASK_ENDED" };
    const { role, barred } = place;
    const rows = await asksOf(tx, who.userId, gameId);
    switch (
      askJoin({
        inRoom: role !== null,
        barred,
        asked: rows.some(({ facts }) => askStands(facts)),
      })
    ) {
      case "already":
        return { gameId, role: role! };
      case "denied":
        return { error: "DENIED" };
      case "ended":
        return { error: "ASK_ENDED" };
      case "in": {
        const room = { gameId, crewId: place.crewId };
        const seated = await comeIntoHeldRoom(tx, room, who, now);
        return seated.denied
          ? { error: "DENIED" }
          : { gameId, role: seated.role };
      }
    }
  });
}

/**
 * The caller has been on a clue and left it. Null when that is done, whether or not anybody had asked: it is
 * their own, and whoever asked is told nothing of it and answered no differently after.
 */
export async function haveVisited(
  db: Db,
  gameId: string,
  userId: string,
  { clue, askedAt }: EndAsksRequest,
): Promise<Refusal | null> {
  const place = await placeIn(db, gameId, userId);
  if (place === null) return { error: "GAME_NOT_FOUND" };
  if (place.role === null) return { error: "NOT_PARTICIPANT" };
  await dropAsksAbout(db, gameId, userId, clue, new Date(askedAt), "filled");
  return null;
}

/**
 * The caller is done with what they were asked about a clue. Null when that is done, whether or not anything
 * waited, so a second device that says the same is not refused. Nothing is kept of it, and whoever asked is
 * told nothing. Somebody asked from outside the room has no seat in it, and the rows are the caller's own.
 */
export async function dismissClue(
  db: Db,
  gameId: string,
  userId: string,
  { clue, askedAt }: EndAsksRequest,
): Promise<Refusal | null> {
  if ((await placeIn(db, gameId, userId)) === null)
    return { error: "GAME_NOT_FOUND" };
  await dropAsksAbout(db, gameId, userId, clue, new Date(askedAt), "all");
  return null;
}

/** Turn one room's notifications off or on for the caller. Null when it is done, or was already. */
export async function setMuted(
  db: Db,
  gameId: string,
  userId: string,
  muted: boolean,
  now: Date,
): Promise<Refusal | null> {
  const place = await placeIn(db, gameId, userId);
  if (place === null) return { error: "GAME_NOT_FOUND" };
  if (place.role === null && !(await wasAsked(db, gameId, userId)))
    return { error: "NOT_PARTICIPANT" };
  // A room that is over keeps no switches, and asks nobody anything.
  if (muted && !place.over) await mute(db, gameId, userId, now);
  if (!muted) await unmute(db, gameId, userId);
  return null;
}
