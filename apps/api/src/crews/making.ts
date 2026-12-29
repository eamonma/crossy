// Making a crew (PROTOCOL.md section 12d, "Making a crew"). A person can be asked only from a finished
// room they were in with the one asking, so nobody is asked by a stranger.
import {
  CREW_MAX_CHAIRS,
  CREW_MAX_EACH,
  assignRoomSlots,
} from "@crossy/protocol";
import type { MakeCrewRequest } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { chosenSlotOf } from "../identity/chosen-slot";
import type { Refusal } from "./errors";
import { readName } from "./names";
import type { Written } from "./push";
import { addPuzzle } from "./removing";
import {
  addCrew,
  addQuestions,
  askedAtFinish,
  chairsIn,
  chairsOf,
  crewIdsOf,
  crewsMade,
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
  /** What was written, for their phones. */
  readonly asked: readonly Written[];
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

    const found = await lockRoom(tx, fromGameId);
    const able = whoCanBeAsked(found, maker, request.people ?? []);
    if ("error" in able) return able;
    const { room, people: asked } = able;

    const same = await crewOfThese(tx, maker, asked, room.crewId);
    if (same !== null) {
      await addPuzzle(tx, { ...room, id: fromGameId }, same, maker, now);
      return { crewId: same, made: false, asked: [] };
    }
    // Somebody else pressed first and asked the maker, who is shown that in place of a second crew.
    const kept = await askedAtFinish(tx, maker, fromGameId, room.crewId);
    if (kept !== null) return { error: "CREW_KEPT", crewId: kept };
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

/**
 * Which of these people somebody may ask from a room: all of them were in it together, it is solved, and
 * a guest cannot be in a crew. The answer shows who was asked.
 */
export function whoCanBeAsked(
  found: TogetherRoom | null,
  by: string,
  named: readonly string[],
):
  | { readonly room: TogetherRoom; readonly people: readonly string[] }
  | { readonly error: "NOT_TOGETHER" | "GAME_NOT_FOUND" } {
  const people = named.filter((id) => id !== by);
  const guest = new Map(found?.seats.map((seat) => [seat.userId, seat.guest]));
  if (found === null || ![by, ...people].every((id) => guest.has(id)))
    return { error: "NOT_TOGETHER" };
  if (!found.completed) return { error: "GAME_NOT_FOUND" };
  return { room: found, people: people.filter((id) => !guest.get(id)) };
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

  const [first, ...rest] =
    room === null
      ? [
          {
            userId: maker,
            slot: slotFor(maker, [], await chosenSlotOf(tx, maker)),
          },
        ]
      : coloured([maker, ...asked], room);
  const crewId = await addCrew(
    tx,
    { name, madeBy: maker, slot: first!.slot },
    now,
  );
  if (room === null) return { crewId, made: true, asked: [] };
  const questions = await addQuestions(tx, crewId, maker, room.id, rest, now);
  await addPuzzle(tx, room, crewId, maker, now);
  return {
    crewId,
    made: true,
    asked: questions.map((one) => ({ ...one, kind: "crew" })),
  };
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
 * The colours these people had in the room, beside the chairs a crew has already. Where one is taken, by
 * a chair or since two of more than twelve in a room can wear one colour there, the later person takes
 * the free one furthest from the rest.
 */
export function coloured(
  people: readonly string[],
  room: TogetherRoom,
  there: readonly Pick<Chair, "userId" | "slot">[] = [],
): readonly Pick<Chair, "userId" | "slot">[] {
  const inRoom = assignRoomSlots(room.seats, room.crewSlots);
  const chairs = [...there];
  for (const userId of people) {
    const theirs = inRoom.get(userId);
    const free =
      theirs !== undefined && !chairs.some((chair) => chair.slot === theirs);
    chairs.push({
      userId,
      slot: free ? theirs : slotFor(userId, chairs, null),
    });
  }
  return chairs.slice(there.length);
}
