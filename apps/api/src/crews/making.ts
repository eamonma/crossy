// Making a crew (PROTOCOL.md section 12d, "Making a crew"). A person can be asked only from a finished
// room they were in with the one asking, so nobody is asked by a stranger.
import {
  CREW_MAX_CHAIRS,
  CREW_MAX_EACH,
  assignRoomSlots,
} from "@crossy/protocol";
import type { MakeCrewRequest } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import type { Refusal } from "./errors";
import { readName } from "./names";
import {
  addCrew,
  addQuestions,
  chairsIn,
  chairsOf,
  crewIdsOf,
  crewsMade,
  giveRoom,
  lockCrew,
  lockPerson,
  lockRoom,
  slotFor,
} from "./repository";
import type { Chair, TogetherRoom } from "./repository";

export const DAY_MS = 24 * 60 * 60_000;
const CREWS_A_DAY = 10;

export interface Made {
  readonly crewId: string;
  /** False when these people were one of the maker's crews already. */
  readonly made: boolean;
}

export async function makeCrew(
  db: Db,
  maker: string,
  request: MakeCrewRequest,
  now: Date,
): Promise<Made | Refusal> {
  const named = readName(request.name);
  if ("error" in named) return named;
  const { fromGameId } = request;
  return db.transaction(async (tx) => {
    if (fromGameId === undefined)
      return start(tx, maker, named.name, null, [], now);

    const room = await lockRoom(tx, fromGameId);
    const people = (request.people ?? []).filter((id) => id !== maker);
    const seated = new Set(room?.seats.map((seat) => seat.userId));
    if (room === null || ![maker, ...people].every((id) => seated.has(id)))
      return { error: "NOT_TOGETHER" };
    if (!room.completed) return { error: "GAME_NOT_FOUND" };

    // A guest cannot be in a crew. The answer shows who was asked.
    const guests = new Set(
      room.seats.filter((seat) => seat.guest).map((seat) => seat.userId),
    );
    const asked = people.filter((id) => !guests.has(id));

    const same = await crewOfThese(tx, maker, asked, room.crewId);
    if (same !== null) {
      await giveRoom(tx, fromGameId, same);
      return { crewId: same, made: false };
    }
    if (room.crewId !== null) {
      const kept = await chairsIn(tx, room.crewId);
      if (kept.some((chair) => chair.userId === maker))
        return { error: "CREW_KEPT", crewId: room.crewId };
    }
    return start(
      tx,
      maker,
      named.name,
      { ...room, id: fromGameId },
      asked,
      now,
    );
  });
}

async function start(
  tx: DbTx,
  maker: string,
  name: string | null,
  room: (TogetherRoom & { readonly id: string }) | null,
  asked: readonly string[],
  now: Date,
): Promise<Made | Refusal> {
  if (1 + asked.length > CREW_MAX_CHAIRS) return { error: "CREW_FULL" };
  await lockPerson(tx, maker);
  if ((await crewIdsOf(tx, maker)).length >= CREW_MAX_EACH)
    return { error: "CREW_LIMIT" };
  const today = await crewsMade(
    tx,
    maker,
    new Date(now.getTime() - DAY_MS),
    CREWS_A_DAY,
  );
  if (today.length === CREWS_A_DAY)
    return {
      error: "RATE_LIMITED",
      retryAfterSec: untilADayAfter(today[CREWS_A_DAY - 1]!, now),
    };

  const [first, ...rest] = coloured([maker, ...asked], room);
  const crewId = await addCrew(
    tx,
    { name, madeBy: maker, slot: first!.slot },
    now,
  );
  if (room !== null) {
    await addQuestions(tx, crewId, maker, room.id, rest, now);
    await giveRoom(tx, room.id, crewId);
  }
  return { crewId, made: true };
}

/** Whole seconds until something is a day old. */
export const untilADayAfter = (then: Date, now: Date): number =>
  Math.max(1, Math.ceil((then.getTime() + DAY_MS - now.getTime()) / 1000));

/**
 * The maker's crew with exactly these people at its table, or null. The room's own crew comes first,
 * then the newest. A crew of one is never matched: those are made on purpose.
 */
async function crewOfThese(
  tx: DbTx,
  maker: string,
  asked: readonly string[],
  roomCrewId: string | null,
): Promise<string | null> {
  if (asked.length === 0) return null;
  const table = new Set([maker, ...asked]);
  const isTable = (chairs: readonly Chair[]): boolean =>
    chairs.length === table.size && chairs.every((c) => table.has(c.userId));
  const mine = [...(await chairsOf(tx, await crewIdsOf(tx, maker)))]
    .filter(([, chairs]) => isTable(chairs))
    .map(([crewId, chairs]) => ({
      crewId,
      since: chairs.find((c) => c.userId === maker)!.joinedAt!,
    }))
    .sort(
      (a, b) =>
        Number(b.crewId === roomCrewId) - Number(a.crewId === roomCrewId) ||
        Date.parse(b.since) - Date.parse(a.since) ||
        (a.crewId < b.crewId ? -1 : 1),
    );
  for (const { crewId } of mine) {
    await lockCrew(tx, crewId);
    const chairs = await chairsIn(tx, crewId);
    if (isTable(chairs) && chairs.some((c) => c.userId === maker && c.joinedAt))
      return crewId;
  }
  return null;
}

/**
 * The colours these people had in the room. With more than twelve in a room two can wear one colour
 * there, and then the later of them takes the free one furthest from the rest.
 */
function coloured(
  people: readonly string[],
  room: TogetherRoom | null,
): readonly Pick<Chair, "userId" | "slot">[] {
  const inRoom =
    room === null
      ? new Map<string, number>()
      : assignRoomSlots(room.seats, room.crewSlots);
  const chairs: Pick<Chair, "userId" | "slot">[] = [];
  for (const userId of people) {
    const theirs = inRoom.get(userId);
    const free =
      theirs !== undefined && !chairs.some((chair) => chair.slot === theirs);
    chairs.push({ userId, slot: free ? theirs : slotFor(userId, chairs) });
  }
  return chairs;
}
