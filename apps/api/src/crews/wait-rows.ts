// The waiting rooms that are a crew's, and the invitations to them as they are stored (PROTOCOL.md section
// 12d, "A puzzle being made"; design/crews/ARCHITECTURE.md section 3). What anyone reads of an invitation
// is invitation-rows.ts's, which makes one list of these and the rest.
//
// INV-6: what a crew may know of a puzzle being made is its size, how hard it is, who asked and, once Slop
// has passed them, the words. No title and no pattern leave this file.
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { schema } from "@crossy/db";
import { SLOP_HERE_MS, wordsShown } from "@crossy/protocol";
import type { InvitedWait } from "@crossy/protocol";
import type { DbTx } from "../db/client";
import {
  hasAskRunning,
  latestAsks,
  lockRoom,
  peopleOf,
  readRoom,
} from "../slop/repository";
import type { byId, RoomRow } from "../slop/repository";
import { lockCrew } from "./repository";
import type { Reader } from "./repository";

const {
  crewInvitations: invitations,
  crewWaits: waits,
  slopPeople,
  slopRooms,
} = schema;

/**
 * Find a waiting room and hold it, and its crew before it if it has one. A waiting room's crew does not
 * change while the crew is there, so which one to hold is read first.
 */
export async function lockWithCrew(
  tx: DbTx,
  which: ReturnType<typeof byId>,
): Promise<RoomRow | null> {
  const crewId = (await readRoom(tx, which))?.crewId ?? null;
  if (crewId !== null) await lockCrew(tx, crewId);
  return lockRoom(tx, which);
}

/** Ask people to wait for a crew's puzzle. Answers each invitation with its person. */
export async function addWaits(
  tx: DbTx,
  wait: {
    readonly crewId: string;
    readonly roomId: string;
    readonly askedBy: string;
  },
  people: readonly {
    readonly userId: string;
    readonly fromGameId: string | null;
  }[],
  now: Date,
): Promise<readonly { readonly id: string; readonly userId: string }[]> {
  if (people.length === 0) return [];
  return tx
    .insert(waits)
    .values(people.map((person) => ({ ...wait, ...person, askedAt: now })))
    .returning({ id: waits.invitationId, userId: waits.userId });
}

/** The puzzle has landed: its invitations go on as the game's, each with its id and what was done with it. */
export async function moveWaits(
  tx: DbTx,
  roomId: string,
  gameId: string,
): Promise<void> {
  const moved = await tx
    .delete(waits)
    .where(eq(waits.roomId, roomId))
    .returning();
  if (moved.length === 0) return;
  await tx.insert(invitations).values(
    moved.map((row) => ({
      invitationId: row.invitationId,
      crewId: row.crewId,
      gameId,
      userId: row.userId,
      askedBy: row.askedBy,
      fromGameId: row.fromGameId,
      askedAt: row.askedAt,
      asideAt: row.asideAt,
      passedAt: row.passedAt,
      joinedAt: row.joinedAt,
      endedAt: row.endedAt,
    })),
  );
}

/** A puzzle being made, as one person of its crew may know it. Everyone here now, of the crew or not. */
export interface Making extends Omit<InvitedWait, "here"> {
  readonly askedBy: string;
  readonly askedAt: string;
  readonly here: ReadonlySet<string>;
  readonly inRoom: boolean;
}

/**
 * What these waiting rooms are about, by room. `yours`, for a list of the puzzles being made: whoever asked
 * reads their own words. An invitation says to everyone what it says to a friend.
 */
export async function makingIn(
  db: Reader,
  roomIds: readonly string[],
  viewer: string,
  now: Date,
  { yours }: { readonly yours: boolean },
): Promise<ReadonlyMap<string, Making>> {
  const [asks, people] = await Promise.all([
    latestAsks(db, roomIds),
    peopleOf(db, roomIds),
  ]);
  return new Map(
    [...asks].map(([roomId, { ask, making }]) => {
      const inside = people.get(roomId) ?? new Map<string, Date>();
      const isHere = ([, seenAt]: readonly [string, Date]): boolean =>
        now.getTime() - seenAt.getTime() <= SLOP_HERE_MS;
      return [
        roomId,
        {
          waitingRoomId: roomId,
          askedBy: ask.askedBy,
          askedAt: ask.askedAt.toISOString(),
          size: ask.size,
          level: ask.level,
          words: wordsShown(ask, making, yours && viewer === ask.askedBy).words,
          here: new Set([...inside].filter(isHere).map(([userId]) => userId)),
          inRoom: inside.has(viewer),
        },
      ];
    }),
  );
}

const isBeingMade = and(
  isNull(slopRooms.gameId),
  hasAskRunning(slopRooms.roomId),
);

/** The waiting rooms where a puzzle is being made for one of these crews. */
export async function roomsMaking(
  db: Reader,
  crewIds: readonly string[],
): Promise<readonly { readonly roomId: string; readonly crewId: string }[]> {
  if (crewIds.length === 0) return [];
  const rows = await db
    .select({ roomId: slopRooms.roomId, crewId: slopRooms.crewId })
    .from(slopRooms)
    .where(and(inArray(slopRooms.crewId, [...crewIds]), isBeingMade))
    .orderBy(desc(slopRooms.createdAt), desc(slopRooms.roomId));
  return rows.map((row) => ({ roomId: row.roomId, crewId: row.crewId! }));
}

/** The same, of those one person is in. */
export async function waitingIn(
  db: Reader,
  userId: string,
  crewIds: readonly string[],
): Promise<readonly { roomId: string; crewId: string; askedAt: string }[]> {
  if (crewIds.length === 0) return [];
  const rows = await db
    .select({
      roomId: slopRooms.roomId,
      crewId: slopRooms.crewId,
      askedAt: slopRooms.createdAt,
    })
    .from(slopRooms)
    .innerJoin(
      slopPeople,
      and(
        eq(slopPeople.roomId, slopRooms.roomId),
        eq(slopPeople.userId, userId),
      ),
    )
    .where(and(inArray(slopRooms.crewId, [...crewIds]), isBeingMade));
  return rows.map((row) => ({
    roomId: row.roomId,
    crewId: row.crewId!,
    askedAt: row.askedAt.toISOString(),
  }));
}
