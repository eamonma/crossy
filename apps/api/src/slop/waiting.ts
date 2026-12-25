// What a person in a waiting room is sent (PROTOCOL.md section 12e). The rules are packages/protocol's,
// pinned by vectors/slop/wait.json; this reads the facts for them. INV-6: `slopWait` is the only thing
// that makes an answer here, and no fact it takes has a field for a letter or a clue.
import { slopWait } from "@crossy/protocol";
import type { AskFacts, SlopWait, WaitFacts } from "@crossy/protocol";
import type { AppDeps } from "../context";
import { crewBriefFor } from "../crews/view";
import type { Db } from "../db/client";
import { secretLink } from "../http/secret-link";
import type { Refusal } from "./errors";
import { isToSettle, settleRoom } from "./landing";
import {
  aheadOf,
  byId,
  latestAsk,
  markSeen,
  peopleIn,
  readRoom,
  setStart,
  usualSeconds,
} from "./repository";
import type { AskRow } from "./repository";

type Deps = Pick<AppDeps, "db" | "analytics" | "webOrigin">;

/** A person's last look is written no oftener than this. They look every two seconds. */
const SEEN_EVERY_MS = 5_000;

export const askFacts = (ask: AskRow, ahead = 0): AskFacts => ({
  size: ask.size,
  words: ask.words,
  wordsPrivate: ask.wordsPrivate,
  ended: ask.endedHow,
  ahead,
});

/** A waiting room as it is now for one reader, or null when there is none that they are in. */
export async function waitFor(
  deps: Deps,
  roomId: string,
  reader: string,
  now: Date,
): Promise<SlopWait | null> {
  let facts = await factsFor(deps, roomId, reader, now);
  if (facts?.finished === true) {
    await settleRoom(deps, roomId, now);
    facts = await factsFor(deps, roomId, reader, now);
  }
  if (facts === null) return null;
  const you = facts.people.find((person) => person.userId === reader)!;
  if (now.getTime() - Date.parse(you.seenAt) >= SEEN_EVERY_MS)
    await markSeen(deps.db, roomId, reader, now);
  return slopWait(facts);
}

async function factsFor(
  { db, webOrigin }: Deps,
  roomId: string,
  reader: string,
  now: Date,
): Promise<(WaitFacts & { readonly finished: boolean }) | null> {
  // The room after its ask: a game that lands between the two is then seen with an ask still running,
  // and never the other way round.
  const people = await peopleIn(db, roomId);
  if (!people.some((person) => person.userId === reader)) return null;
  const latest = await latestAsk(db, roomId);
  const room = await readRoom(db, byId(roomId));
  if (room === null) return null;
  const { ask, making } = latest;
  const isQueued = making === null && ask.endedAt === null;
  return {
    now: now.toISOString(),
    reader,
    waitingRoomId: roomId,
    link: secretLink(
      webOrigin === undefined ? {} : { webOrigin },
      "slop",
      room.token,
    ),
    host: room.hostId,
    gameId: room.gameId,
    people,
    ask: {
      ...askFacts(ask, isQueued ? await aheadOf(db, ask) : 0),
      askId: ask.askId,
      level: ask.level,
      askedAt: ask.askedAt.toISOString(),
    },
    making,
    usuallySeconds: await usualSeconds(db, ask.size),
    crew:
      room.crewId === null ? null : await crewBriefFor(db, room.crewId, reader),
    finished: room.gameId === null && isToSettle(latest, now),
  };
}

/**
 * Pick the square to start on, or take it back with null. One that is not on the pattern showing is not
 * kept, and what was picked before stands.
 */
export async function pickStart(
  deps: Deps,
  roomId: string,
  userId: string,
  start: number | null,
  now: Date,
): Promise<Refusal | null> {
  const facts = await factsFor(deps, roomId, userId, now);
  if (facts === null) return { error: "SLOP_NOT_FOUND" };
  const { ask } = slopWait(facts);
  if (start === null) await save(deps.db, null);
  else if (ask.mask?.join("")[start] === ".")
    await save(deps.db, { askId: ask.askId, cell: start });
  return null;

  async function save(
    db: Db,
    square: { askId: string; cell: number } | null,
  ): Promise<void> {
    await setStart(db, roomId, userId, square);
  }
}
