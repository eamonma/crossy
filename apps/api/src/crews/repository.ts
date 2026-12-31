// What the crews tables hold, read and written (design/crews/ARCHITECTURE.md section 1). The API is
// their only writer (INV-7). `lockCrew` comes before every change to a crew, inside one transaction:
// that is the whole answer to races on a chair, on removal and on starting a puzzle. A path that locks
// more than one kind of row takes them in this order: a game, a crew, a waiting room, a person. Slop's own
// lock on asking comes between the last two.
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { schema } from "@crossy/db";
import {
  CREW_MAX_CHAIRS,
  chairOrder,
  crewInvitations,
  deriveMask,
  slotOnJoining,
} from "@crossy/protocol";
import type {
  CrewPerson,
  CrewPuzzleFace,
  CrewSwitch,
  InvitationFacts,
  Painting,
  Role,
  StoneSize,
  TilePlace,
} from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import type { CreatedGame } from "../games/create";
import { filledCount } from "../games/squares";
import { mintToken } from "../http/secret-link";

const {
  crewInvitations: invitations,
  crewLinks,
  crewMembers,
  crewRemovals,
  crews,
  crewTimes,
  crewTiles,
  crewWaits: waits,
  gameDenylist,
  gameState,
  games,
  memberships,
  puzzles,
  slopRooms,
  users,
} = schema;

export type Reader = Db | DbTx;
export type CrewRow = typeof crews.$inferSelect;

const iso = (time: Date | null): string | null => time?.toISOString() ?? null;

/** Find a crew and hold it until the transaction ends. Null when there is none. */
export async function lockCrew(
  tx: DbTx,
  crewId: string,
): Promise<CrewRow | null> {
  const rows = await tx
    .select()
    .from(crews)
    .where(eq(crews.crewId, crewId))
    .for("update");
  return rows[0] ?? null;
}

/** Hold a person, so that two crews they come into at once are counted one after the other. */
export async function lockPerson(tx: DbTx, userId: string): Promise<void> {
  await tx
    .select({ userId: users.userId })
    .from(users)
    .where(eq(users.userId, userId))
    .for("no key update");
}

// Chairs

/** A person in a crew, or a question nobody has answered with Join, which holds its chair. */
export interface Chair {
  readonly userId: string;
  readonly name: string | null;
  readonly avatarUrl: string | null;
  readonly slot: number;
  /** When they were asked. Null for someone who came in without being asked. */
  readonly askedAt: string | null;
  /** Null for a question. */
  readonly joinedAt: string | null;
  /** Who asked, for a question alone. */
  readonly askedBy: string | null;
}

/** Each crew's chairs, in the order they were set. A crew that has gone has none. */
export async function chairsOf(
  db: Reader,
  crewIds: readonly string[],
): Promise<ReadonlyMap<string, readonly Chair[]>> {
  const byCrew = new Map<string, Chair[]>(crewIds.map((id) => [id, []]));
  if (crewIds.length === 0) return byCrew;
  const inside = await db
    .select({
      crewId: crewMembers.crewId,
      userId: crewMembers.userId,
      name: users.displayName,
      avatarUrl: users.avatar,
      slot: crewMembers.slot,
      askedAt: invitations.askedAt,
      joinedAt: crewMembers.joinedAt,
    })
    .from(crewMembers)
    .innerJoin(users, eq(users.userId, crewMembers.userId))
    // The question they came in by. Coming in writes both times at once, so one that somebody
    // answered before they left and came back does not count.
    .leftJoin(
      invitations,
      and(
        eq(invitations.crewId, crewMembers.crewId),
        eq(invitations.userId, crewMembers.userId),
        isNull(invitations.gameId),
        eq(invitations.joinedAt, crewMembers.joinedAt),
      ),
    )
    .where(inArray(crewMembers.crewId, [...crewIds]));
  const asked = await db
    .select({
      crewId: invitations.crewId,
      userId: invitations.userId,
      name: users.displayName,
      avatarUrl: users.avatar,
      slot: invitations.slot,
      askedAt: invitations.askedAt,
      askedBy: invitations.askedBy,
    })
    .from(invitations)
    .innerJoin(users, eq(users.userId, invitations.userId))
    .innerJoin(crews, eq(crews.crewId, invitations.crewId))
    .where(
      and(
        inArray(invitations.crewId, [...crewIds]),
        isOpenQuestion,
        isNull(crews.endedAt),
      ),
    );
  for (const row of inside)
    byCrew.get(row.crewId)!.push({
      ...row,
      askedAt: iso(row.askedAt),
      joinedAt: row.joinedAt.toISOString(),
      askedBy: null,
    });
  for (const row of asked)
    byCrew.get(row.crewId)!.push({
      ...row,
      slot: row.slot!,
      askedAt: row.askedAt.toISOString(),
      joinedAt: null,
    });
  for (const [crewId, chairs] of byCrew) byCrew.set(crewId, chairOrder(chairs));
  return byCrew;
}

export const chairsIn = async (
  db: Reader,
  crewId: string,
): Promise<readonly Chair[]> => (await chairsOf(db, [crewId])).get(crewId)!;

/** What everyone at the table may know of a person. That they pressed Not now is not here. */
export const personOf = (chair: Chair): CrewPerson => ({
  userId: chair.userId,
  name: chair.name,
  avatarUrl: chair.avatarUrl,
  slot: chair.slot,
  joinedAt: chair.joinedAt,
  asked: chair.joinedAt === null,
});

export const isFull = (chairs: readonly Chair[]): boolean =>
  chairs.length >= CREW_MAX_CHAIRS;

/** The crew's colours, user id to slot, everyone still on their way included. */
export const slotsOf = (
  chairs: readonly Pick<Chair, "userId" | "slot">[],
): Record<string, number> =>
  Object.fromEntries(chairs.map((chair) => [chair.userId, chair.slot]));

/** The colour for one new chair: the last one they chose, or the one they prefer, unless it is taken, and
 * then the free one furthest away. */
export const slotFor = (
  userId: string,
  chairs: readonly Pick<Chair, "userId" | "slot">[],
  chosen: number | null,
): number => slotOnJoining(userId, {}, slotsOf(chairs), chosen);

/** Give a person's chair another colour, which the caller has read is free under the crew's lock. The chair
 * is the question's while they have not answered. */
export async function setSlot(
  tx: DbTx,
  crewId: string,
  userId: string,
  slot: number,
): Promise<void> {
  const inside = await tx
    .update(crewMembers)
    .set({ slot })
    .where(isMember(crewId, userId));
  if (inside.rowCount === 0)
    await tx
      .update(invitations)
      .set({ slot })
      .where(
        and(
          eq(invitations.crewId, crewId),
          eq(invitations.userId, userId),
          isOpenQuestion,
        ),
      );
}

// People

/** A question nobody has answered with Join and nobody has taken back. */
export const isOpenQuestion = and(
  isNull(invitations.gameId),
  isNull(invitations.joinedAt),
  isNull(invitations.endedAt),
)!;

const isMember = (crewId: string, userId: string) =>
  and(eq(crewMembers.crewId, crewId), eq(crewMembers.userId, userId));

/** The ids of the crews a person is in. */
export async function crewIdsOf(
  db: Reader,
  userId: string,
): Promise<readonly string[]> {
  const rows = await db
    .select({ crewId: crewMembers.crewId })
    .from(crewMembers)
    .where(eq(crewMembers.userId, userId));
  return rows.map((row) => row.crewId);
}

/** A person's own switch for a crew. Null when they are not in it. Private to them. */
export async function switchOf(
  db: Reader,
  crewId: string,
  userId: string,
): Promise<CrewSwitch | null> {
  const rows = await db
    .select()
    .from(crewMembers)
    .where(isMember(crewId, userId));
  return rows[0] === undefined ? null : switchFrom(rows[0]);
}

/** Everyone in a crew with their own switch, for who is asked at a start. */
export async function switchesOf(
  db: Reader,
  crewId: string,
): Promise<readonly (CrewSwitch & { readonly userId: string })[]> {
  const rows = await db
    .select()
    .from(crewMembers)
    .where(eq(crewMembers.crewId, crewId));
  return rows.map((row) => ({ userId: row.userId, ...switchFrom(row) }));
}

export const switchFrom = (
  row: Pick<
    typeof crewMembers.$inferSelect,
    "mutedAt" | "quietAt" | "quietToldAt" | "countingFrom"
  >,
): CrewSwitch => ({
  mutedAt: iso(row.mutedAt),
  quietAt: iso(row.quietAt),
  quietToldAt: iso(row.quietToldAt),
  countingFrom: row.countingFrom.toISOString(),
});

export async function setSwitch(
  tx: DbTx,
  crewId: string,
  userId: string,
  person: CrewSwitch,
): Promise<void> {
  const time = (value: string | null): Date | null =>
    value === null ? null : new Date(value);
  await tx
    .update(crewMembers)
    .set({
      mutedAt: time(person.mutedAt),
      quietAt: time(person.quietAt),
      quietToldAt: time(person.quietToldAt),
      countingFrom: new Date(person.countingFrom),
    })
    .where(isMember(crewId, userId));
}

/**
 * Seat someone in a crew. An open question of theirs is answered by it, whichever door they came in
 * by, and their chair is the one the question held.
 */
export async function addMember(
  tx: DbTx,
  crewId: string,
  userId: string,
  slot: number,
  now: Date,
): Promise<void> {
  await tx.insert(crewMembers).values({
    crewId,
    userId,
    slot,
    joinedAt: now,
    countingFrom: now,
  });
  await tx
    .update(invitations)
    .set({ joinedAt: now, passedAt: null })
    .where(
      and(
        eq(invitations.crewId, crewId),
        eq(invitations.userId, userId),
        isOpenQuestion,
      ),
    );
}

/** End everything a crew was still asking a person. Nothing more is said of any of it. */
export async function endInvitations(
  tx: DbTx,
  crewId: string,
  userId: string,
  now: Date,
): Promise<void> {
  await tx
    .update(invitations)
    .set({ endedAt: now })
    .where(
      and(
        eq(invitations.crewId, crewId),
        eq(invitations.userId, userId),
        isNull(invitations.joinedAt),
        isNull(invitations.endedAt),
      ),
    );
  await tx
    .update(waits)
    .set({ endedAt: now })
    .where(
      and(
        eq(waits.crewId, crewId),
        eq(waits.userId, userId),
        isNull(waits.joinedAt),
        isNull(waits.endedAt),
      ),
    );
}

/**
 * Take a person out of a crew, and write down when they were in it (`crew_times`, told to nobody). When that
 * was the last one, the crew has gone and so have all its times.
 */
export async function takeOut(
  tx: DbTx,
  crewId: string,
  userId: string,
  now: Date,
): Promise<void> {
  const [gone] = await tx
    .delete(crewMembers)
    .where(isMember(crewId, userId))
    .returning({ joinedAt: crewMembers.joinedAt });
  if (gone === undefined) return;
  await tx
    .insert(crewTimes)
    .values({
      crewId,
      userId,
      joinedAt: gone.joinedAt,
      // Two servers' clocks can disagree, and that must keep nobody in a crew.
      leftAt: gone.joinedAt > now ? gone.joinedAt : now,
    })
    .onConflictDoNothing();
  await endInvitations(tx, crewId, userId, now);
  const left = await tx
    .select({ userId: crewMembers.userId })
    .from(crewMembers)
    .where(eq(crewMembers.crewId, crewId))
    .limit(1);
  if (left.length > 0) return;
  await tx.update(crews).set({ endedAt: now }).where(eq(crews.crewId, crewId));
  await tx.delete(crewTimes).where(eq(crewTimes.crewId, crewId));
}

/** Forget when a person was in any crew, for the deletion of their account. */
export async function forgetTimes(tx: DbTx, userId: string): Promise<void> {
  await tx.delete(crewTimes).where(eq(crewTimes.userId, userId));
}

/**
 * The crew with an open question to a person that was asked at this finish, or that is the room's own
 * crew. The first asked, or null.
 */
export async function askedAtFinish(
  db: Reader,
  userId: string,
  gameId: string,
  roomCrewId: string | null,
): Promise<string | null> {
  const rows = await db
    .select({ crewId: invitations.crewId })
    .from(invitations)
    .innerJoin(crews, eq(crews.crewId, invitations.crewId))
    .where(
      and(
        eq(invitations.userId, userId),
        isOpenQuestion,
        isNull(crews.endedAt),
        or(
          eq(invitations.fromGameId, gameId),
          roomCrewId === null ? undefined : eq(invitations.crewId, roomCrewId),
        ),
      ),
    )
    .orderBy(invitations.askedAt, invitations.crewId)
    .limit(1);
  return rows[0]?.crewId ?? null;
}

/** Whether this person ever asked that one into the crew. */
export async function hasAsked(
  db: Reader,
  crewId: string,
  askedBy: string,
  userId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: invitations.invitationId })
    .from(invitations)
    .where(
      and(
        eq(invitations.crewId, crewId),
        eq(invitations.userId, userId),
        eq(invitations.askedBy, askedBy),
        isNull(invitations.gameId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function addRemoval(
  tx: DbTx,
  crewId: string,
  userId: string,
  removedBy: string,
  now: Date,
): Promise<void> {
  await tx
    .insert(crewRemovals)
    .values({ crewId, userId, removedBy, removedAt: now })
    .onConflictDoNothing();
}

const isRemoval = (crewId: string, userId: string) =>
  and(eq(crewRemovals.crewId, crewId), eq(crewRemovals.userId, userId));

export async function wasRemoved(
  db: Reader,
  crewId: string,
  userId: string,
): Promise<boolean> {
  const rows = await db
    .select({ crewId: crewRemovals.crewId })
    .from(crewRemovals)
    .where(isRemoval(crewId, userId));
  return rows.length > 0;
}

/** Everyone ever removed from a crew. */
export async function removedFrom(
  db: Reader,
  crewId: string,
): Promise<ReadonlySet<string>> {
  const rows = await db
    .select({ userId: crewRemovals.userId })
    .from(crewRemovals)
    .where(eq(crewRemovals.crewId, crewId));
  return new Set(rows.map((row) => row.userId));
}

/** Home has told them. The first time stands. */
export async function setRemovalTold(
  tx: DbTx,
  crewId: string,
  userId: string,
  now: Date,
): Promise<void> {
  await tx
    .update(crewRemovals)
    .set({ toldAt: now })
    .where(and(isRemoval(crewId, userId), isNull(crewRemovals.toldAt)));
}

/** Every crew a person is in or is still asked something by, in the order they are locked. */
export async function crewsToLeave(
  db: Reader,
  userId: string,
): Promise<readonly string[]> {
  const asking = await db
    .selectDistinct({ crewId: invitations.crewId })
    .from(invitations)
    .where(
      and(
        eq(invitations.userId, userId),
        isNull(invitations.joinedAt),
        isNull(invitations.endedAt),
      ),
    );
  const waiting = await db
    .selectDistinct({ crewId: waits.crewId })
    .from(waits)
    .where(
      and(
        eq(waits.userId, userId),
        isNull(waits.joinedAt),
        isNull(waits.endedAt),
      ),
    );
  return [
    ...new Set([
      ...(await crewIdsOf(db, userId)),
      ...[...asking, ...waiting].map((row) => row.crewId),
    ]),
  ].sort();
}

/** Whether crews have anything to do with a person: they are in one, asked into one, or were removed
 * from one and have not been told. */
export async function hasCrews(db: Reader, userId: string): Promise<boolean> {
  const rows = await db.execute<{ has: boolean }>(sql`select
    exists (select 1 from ${crewMembers} where ${crewMembers.userId} = ${userId})
    or exists (select 1 from ${invitations} where ${invitations.userId} = ${userId}
      and ${invitations.gameId} is null and ${invitations.joinedAt} is null
      and ${invitations.endedAt} is null and ${invitations.toldAt} is null)
    or exists (select 1 from ${crewRemovals} where ${crewRemovals.userId} = ${userId}
      and ${crewRemovals.toldAt} is null) as has`);
  return rows.rows[0]!.has;
}

// Crews

/** Make a crew with its maker in it and its link. */
export async function addCrew(
  tx: DbTx,
  crew: {
    readonly name: string | null;
    readonly madeBy: string;
    readonly slot: number;
  },
  now: Date,
): Promise<string> {
  const made = await tx
    .insert(crews)
    .values({ name: crew.name, createdBy: crew.madeBy, createdAt: now })
    .returning({ crewId: crews.crewId });
  const crewId = made[0]!.crewId;
  await addMember(tx, crewId, crew.madeBy, crew.slot, now);
  await addLink(tx, crewId, crew.madeBy, now);
  return crewId;
}

/** Ask people into a crew, each with the chair the question holds. Answers each question with its person. */
export async function addQuestions(
  tx: DbTx,
  crewId: string,
  askedBy: string,
  fromGameId: string,
  people: readonly Pick<Chair, "userId" | "slot">[],
  now: Date,
): Promise<readonly { readonly id: string; readonly userId: string }[]> {
  if (people.length === 0) return [];
  return tx
    .insert(invitations)
    .values(
      people.map(({ userId, slot }) => ({
        crewId,
        userId,
        askedBy,
        fromGameId,
        slot,
        askedAt: now,
      })),
    )
    .returning({ id: invitations.invitationId, userId: invitations.userId });
}

export async function setName(
  tx: DbTx,
  crewId: string,
  name: string | null,
): Promise<void> {
  await tx.update(crews).set({ name }).where(eq(crews.crewId, crewId));
}

/** When each of the crews a person made since `after` was made, newest first, `limit` at most. */
export async function crewsMade(
  db: Reader,
  userId: string,
  after: Date,
  limit: number,
): Promise<readonly Date[]> {
  const rows = await db
    .select({ at: crews.createdAt })
    .from(crews)
    .where(and(eq(crews.createdBy, userId), gt(crews.createdAt, after)))
    .orderBy(desc(crews.createdAt))
    .limit(limit);
  return rows.map((row) => row.at);
}

/** Delete crews that ended before a time, and all they hold but their rooms. How many went. */
export async function deleteEndedCrews(
  db: Db,
  before: Date,
  limit: number,
): Promise<number> {
  const some = db
    .select({ crewId: crews.crewId })
    .from(crews)
    .where(lt(crews.endedAt, before))
    .limit(limit);
  const gone = await db.delete(crews).where(inArray(crews.crewId, some));
  return gone.rowCount ?? 0;
}

// Links

export interface LinkRow {
  readonly crewId: string;
  readonly name: string | null;
  readonly replaced: boolean;
}

/** The crew a link leads to. A crew that has gone has no link, not even a replaced one. */
export async function crewOfLink(
  db: Reader,
  token: string,
): Promise<LinkRow | null> {
  const rows = await db
    .select({
      crewId: crews.crewId,
      name: crews.name,
      replacedAt: crewLinks.replacedAt,
    })
    .from(crewLinks)
    .innerJoin(crews, eq(crews.crewId, crewLinks.crewId))
    .where(and(eq(crewLinks.token, token), isNull(crews.endedAt)));
  const row = rows[0];
  return row === undefined
    ? null
    : {
        crewId: row.crewId,
        name: row.name,
        replaced: row.replacedAt !== null,
      };
}

/** A crew's one live token. */
export async function liveToken(db: Reader, crewId: string): Promise<string> {
  const rows = await db
    .select({ token: crewLinks.token })
    .from(crewLinks)
    .where(and(eq(crewLinks.crewId, crewId), isNull(crewLinks.replacedAt)));
  return rows[0]!.token;
}

async function addLink(
  tx: DbTx,
  crewId: string,
  createdBy: string,
  now: Date,
): Promise<string> {
  const token = mintToken();
  await tx
    .insert(crewLinks)
    .values({ token, crewId, createdBy, createdAt: now });
  return token;
}

/** Stop the live link and make another. The old row stays, so its reader is told. */
export async function replaceLink(
  tx: DbTx,
  crewId: string,
  createdBy: string,
  now: Date,
): Promise<string> {
  await tx
    .update(crewLinks)
    .set({ replacedAt: now })
    .where(and(eq(crewLinks.crewId, crewId), isNull(crewLinks.replacedAt)));
  return addLink(tx, crewId, createdBy, now);
}

// Rooms

/** A room, for keeping its people together. */
export interface TogetherRoom {
  readonly crewId: string | null;
  /** That crew has ended, and holds nothing. */
  readonly crewEnded: boolean;
  /** A crew started it. That says so even once the crew's row is gone. */
  readonly withCrew: boolean;
  readonly crewSlots: Record<string, number>;
  readonly completed: boolean;
  /** Everyone with a seat, as the session orders and colours them. */
  readonly seats: readonly {
    readonly userId: string;
    readonly joinedAt: string;
    readonly role: Role;
    readonly guest: boolean;
    readonly slot: number | null;
    /** They were there as it was solved, and not to watch. */
    readonly solved: boolean;
  }[];
}

/** A seat its person solved the puzzle in: taken by the time it was completed, and not a spectator's. */
const isSolver = sql<boolean>`coalesce(${memberships.role} <> 'spectator'
  and ${memberships.joinedAt} <= ${gameState.completedAt}, false)`;

/** Find a room and hold it, so that two people at its finish make a crew or add to one in turn. */
export async function lockRoom(
  tx: DbTx,
  gameId: string,
): Promise<TogetherRoom | null> {
  const found = await tx
    .select({ crewId: games.crewId, crewSlots: games.crewSlots })
    .from(games)
    .where(eq(games.gameId, gameId))
    .for("no key update");
  if (found[0] === undefined) return null;
  const { crewId } = found[0];
  const ended =
    crewId === null
      ? []
      : await tx
          .select({ crewId: crews.crewId })
          .from(crews)
          .where(and(eq(crews.crewId, crewId), isNotNull(crews.endedAt)));
  const state = await tx
    .select({ completedAt: gameState.completedAt })
    .from(gameState)
    .where(eq(gameState.gameId, gameId));
  const seats = await tx
    .select({
      userId: memberships.userId,
      joinedAt: memberships.joinedAt,
      role: memberships.role,
      guest: users.isAnonymous,
      slot: memberships.slot,
      solved: isSolver,
    })
    .from(memberships)
    .innerJoin(users, eq(users.userId, memberships.userId))
    .leftJoin(gameState, eq(gameState.gameId, memberships.gameId))
    .where(eq(memberships.gameId, gameId));
  return {
    crewId,
    crewEnded: ended.length > 0,
    withCrew: found[0].crewSlots !== null,
    crewSlots: found[0].crewSlots ?? {},
    completed: (state[0]?.completedAt ?? null) !== null,
    seats: seats.map((s) => ({ ...s, joinedAt: s.joinedAt.toISOString() })),
  };
}

/** Everyone a room's host has removed from it. */
export async function barredFrom(
  db: Reader,
  gameId: string,
): Promise<readonly string[]> {
  const rows = await db
    .select({ userId: gameDenylist.userId })
    .from(gameDenylist)
    .where(eq(gameDenylist.gameId, gameId));
  return rows.map((row) => row.userId);
}

/** Make a room one of a crew's puzzles, if no crew has it. With `slots` it is one the crew started, or was
 * invited to while it was being solved, which gave nobody a colour and so has none. */
export async function giveRoom(
  tx: DbTx,
  gameId: string,
  crewId: string,
  slots?: Record<string, number>,
): Promise<void> {
  await tx
    .update(games)
    .set({ crewId, ...(slots !== undefined && { crewSlots: slots }) })
    .where(and(eq(games.gameId, gameId), isNull(games.crewId)));
}

/**
 * Take a room out of whatever crew it is of: its place is given up, and what the crew was still asking
 * people to it ends. The room and its crew are held, and everyone's colour in it is written down, since
 * the crew's colours go with this (crews/removing.ts).
 */
export async function clearRoom(
  tx: DbTx,
  gameId: string,
  now: Date,
): Promise<void> {
  await tx
    .update(games)
    .set({ crewId: null, crewSlots: null })
    .where(eq(games.gameId, gameId));
  await tx.delete(crewTiles).where(eq(crewTiles.gameId, gameId));
  await tx
    .update(invitations)
    .set({ endedAt: now })
    .where(
      and(
        eq(invitations.gameId, gameId),
        isNull(invitations.joinedAt),
        isNull(invitations.endedAt),
      ),
    );
}

/** What `mayRemovePuzzle` asks of a room. */
export interface KeptFacts {
  readonly startedBy: string;
  readonly withCrew: boolean;
  readonly solved: readonly string[];
}

const keptColumns = {
  startedBy: games.createdBy,
  withCrew: sql<boolean>`${games.crewSlots} is not null`,
  solved: sql<
    string[]
  >`array(select ${memberships.userId}::text from ${memberships}
    where ${memberships.gameId} = ${games.gameId} and ${isSolver})`,
};

/** Which crew a room is of, and who may take it out. Null for no room. */
export async function keptIn(
  db: Reader,
  gameId: string,
): Promise<(KeptFacts & { readonly crewId: string | null }) | null> {
  const [row] = await db
    .select({ crewId: games.crewId, ...keptColumns })
    .from(games)
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(eq(games.gameId, gameId));
  return row ?? null;
}

/**
 * A puzzle's face. INV-6: its size and black squares are projected out of the snapshot in SQL, so the
 * solution beside them never enters the process.
 */
export const faceColumns = {
  gameId: games.gameId,
  title: puzzles.title,
  rows: sql<number>`(${games.puzzleSnapshot} ->> 'rows')::int`,
  cols: sql<number>`(${games.puzzleSnapshot} ->> 'cols')::int`,
  blocks: sql<number[] | null>`${games.puzzleSnapshot} -> 'blocks'`,
};

export const faceOf = (row: {
  readonly gameId: string;
  readonly title: string | null;
  readonly rows: number;
  readonly cols: number;
  readonly blocks: number[] | null;
}): CrewPuzzleFace => ({
  gameId: row.gameId,
  title: row.title,
  rows: row.rows,
  cols: row.cols,
  mask: deriveMask({
    rows: row.rows,
    cols: row.cols,
    blocks: row.blocks ?? [],
  }),
});

export interface RoomOn {
  readonly crewId: string;
  readonly puzzleId: string;
  readonly face: CrewPuzzleFace;
  readonly startedBy: string;
  readonly startedAt: string;
  readonly inRoom: boolean;
}

const hasSeat = (userId: string) =>
  sql<boolean>`exists (select 1 from ${memberships}
    where ${memberships.gameId} = ${games.gameId} and ${memberships.userId} = ${userId})`;

/** The puzzles these crews are solving now, newest first. */
export async function roomsOn(
  db: Reader,
  crewIds: readonly string[],
  viewer: string,
): Promise<readonly RoomOn[]> {
  if (crewIds.length === 0) return [];
  const rows = await db
    .select({
      ...faceColumns,
      crewId: games.crewId,
      puzzleId: games.puzzleId,
      startedBy: games.createdBy,
      startedAt: games.createdAt,
      inRoom: hasSeat(viewer),
    })
    .from(games)
    .innerJoin(puzzles, eq(puzzles.puzzleId, games.puzzleId))
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(
      and(
        inArray(games.crewId, [...crewIds]),
        isNull(gameState.completedAt),
        isNull(gameState.abandonedAt),
      ),
    )
    .orderBy(desc(games.createdAt), desc(games.gameId));
  return rows.map((row) => ({
    crewId: row.crewId!,
    puzzleId: row.puzzleId,
    face: faceOf(row),
    startedBy: row.startedBy,
    startedAt: row.startedAt.toISOString(),
    inRoom: row.inRoom,
  }));
}

/** How a puzzle was solved, before it is said which of its people are the crew's. */
export interface SolveFacts {
  readonly seconds: number | null;
  /** Everyone who had a seat when it was solved. */
  readonly seated: readonly string[];
}

export const solveColumns = {
  // Active seconds, or the wall clock for a room from before they were counted.
  seconds: sql<
    number | null
  >`coalesce(${gameState.stats} ->> 'activeSolveSeconds', ${gameState.stats} ->> 'solveTimeSeconds')::float8`,
  seated: sql<
    string[]
  >`array(select ${memberships.userId}::text from ${memberships}
    where ${memberships.gameId} = ${games.gameId} and ${memberships.joinedAt} <= ${gameState.completedAt})`,
};

export interface RoomSolved extends SolveFacts, KeptFacts {
  readonly puzzleId: string;
  readonly face: CrewPuzzleFace;
  readonly completedAt: string;
  readonly open: boolean;
}

/** The puzzles one person has a seat in, of these crews, that are still being solved. */
export async function solvingIn(
  db: Reader,
  userId: string,
  crewIds: readonly string[],
): Promise<readonly { gameId: string; crewId: string; startedAt: string }[]> {
  if (crewIds.length === 0) return [];
  const rows = await db
    .select({
      gameId: games.gameId,
      crewId: games.crewId,
      startedAt: games.createdAt,
    })
    .from(games)
    .innerJoin(
      memberships,
      and(eq(memberships.gameId, games.gameId), eq(memberships.userId, userId)),
    )
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(
      and(
        inArray(games.crewId, [...crewIds]),
        isNull(gameState.completedAt),
        isNull(gameState.abandonedAt),
      ),
    );
  return rows.map((row) => ({
    gameId: row.gameId,
    crewId: row.crewId!,
    startedAt: row.startedAt.toISOString(),
  }));
}

/** A crew's solved puzzles, newest first, solved before a time when one is given. */
export async function roomsSolved(
  db: Reader,
  crewId: string,
  viewer: string,
  before: Date | null,
  limit: number,
): Promise<readonly RoomSolved[]> {
  const rows = await db
    .select({
      ...faceColumns,
      ...solveColumns,
      ...keptColumns,
      puzzleId: games.puzzleId,
      completedAt: gameState.completedAt,
      open: hasSeat(viewer),
    })
    .from(games)
    .innerJoin(puzzles, eq(puzzles.puzzleId, games.puzzleId))
    .innerJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(
      and(
        eq(games.crewId, crewId),
        before === null
          ? sql`${gameState.completedAt} is not null`
          : lt(gameState.completedAt, before),
      ),
    )
    .orderBy(desc(gameState.completedAt), desc(games.gameId))
    .limit(limit);
  return rows.map((row) => ({
    puzzleId: row.puzzleId,
    face: faceOf(row),
    seconds: row.seconds,
    seated: row.seated,
    completedAt: row.completedAt!.toISOString(),
    open: row.open,
    startedBy: row.startedBy,
    withCrew: row.withCrew,
    solved: row.solved,
  }));
}

/** When each crew last solved a puzzle. A crew that never has is left out. */
export async function lastSolved(
  db: Reader,
  crewIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (crewIds.length === 0) return new Map();
  const rows = await db
    .select({
      crewId: games.crewId,
      at: sql<string>`max(${gameState.completedAt})`,
    })
    .from(games)
    .innerJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(
      and(
        inArray(games.crewId, [...crewIds]),
        sql`${gameState.completedAt} is not null`,
      ),
    )
    .groupBy(games.crewId);
  return new Map(
    rows.map((row) => [row.crewId!, new Date(row.at).toISOString()]),
  );
}

/**
 * When a crew started each of its puzzles since `after`, newest first, `limit` at most. A room it was made
 * from is none. One asked of Slop counts from when it was asked for, and as its game once it is one. One
 * the crew was invited to midway counts from then, and one that was taken out of the crew since still does:
 * both are known by the invitations they sent, and with none they asked nobody.
 */
export async function startsOf(
  db: Reader,
  crewId: string,
  after: Date,
  limit: number,
): Promise<readonly Date[]> {
  const started = await db
    .select({ gameId: games.gameId, at: games.createdAt })
    .from(games)
    .where(
      and(
        eq(games.crewId, crewId),
        gt(games.createdAt, after),
        isNotNull(games.crewSlots),
      ),
    )
    .orderBy(desc(games.createdAt))
    .limit(limit);
  const asked = await db
    .select({ at: slopRooms.createdAt })
    .from(slopRooms)
    .where(
      and(
        eq(slopRooms.crewId, crewId),
        gt(slopRooms.createdAt, after),
        isNull(slopRooms.gameId),
      ),
    )
    .orderBy(desc(slopRooms.createdAt))
    .limit(limit);
  const last = sql<Date>`max(${invitations.askedAt})`.mapWith(
    invitations.askedAt,
  );
  const invited = await db
    .select({ gameId: invitations.gameId, at: last })
    .from(invitations)
    .where(
      and(
        eq(invitations.crewId, crewId),
        isNotNull(invitations.gameId),
        gt(invitations.askedAt, after),
      ),
    )
    .groupBy(invitations.gameId)
    .orderBy(desc(last))
    .limit(limit);
  const sent = new Set(invited.map((row) => row.gameId));
  return [
    ...started.filter((row) => !sent.has(row.gameId)),
    ...invited,
    ...asked,
  ]
    .map((row) => row.at)
    .sort((a, b) => b.getTime() - a.getTime())
    .slice(0, limit);
}

/** The game this person started of this puzzle for this crew since `after`, or null. */
export async function sameStart(
  db: Reader,
  crewId: string,
  startedBy: string,
  puzzleId: string,
  after: Date,
): Promise<CreatedGame | null> {
  const rows = await db
    .select({
      gameId: games.gameId,
      inviteCode: games.inviteCode,
      name: games.name,
    })
    .from(games)
    .where(
      and(
        eq(games.crewId, crewId),
        eq(games.createdBy, startedBy),
        eq(games.puzzleId, puzzleId),
        gt(games.createdAt, after),
        isNotNull(games.crewSlots),
      ),
    )
    .orderBy(games.createdAt)
    .limit(1);
  return rows[0] ?? null;
}

/** These crews, with one person's own switch for each. Only crews that person is in. */
export async function crewsWithSwitch(
  db: Reader,
  userId: string,
  crewIds: readonly string[] | null,
): Promise<
  readonly (CrewRow & {
    readonly invitations: ReturnType<typeof crewInvitations>;
  })[]
> {
  const rows = await db
    .select({ crew: crews, member: crewMembers })
    .from(crewMembers)
    .innerJoin(crews, eq(crews.crewId, crewMembers.crewId))
    .where(
      and(
        eq(crewMembers.userId, userId),
        crewIds === null
          ? undefined
          : inArray(crewMembers.crewId, [...crewIds]),
      ),
    );
  return rows.map(({ crew, member }) => ({
    ...crew,
    invitations: crewInvitations(switchFrom(member)),
  }));
}

/** A crew home has something to say about once, and when that came about. */
interface Said {
  readonly crewId: string;
  readonly name: string | null;
  readonly at: number;
}

/** What home has still to say to a person that is not an invitation. */
export async function noticesOf(
  db: Reader,
  userId: string,
): Promise<{
  readonly quiet: readonly Said[];
  readonly removed: readonly Said[];
}> {
  const quiet = await db
    .select({
      crewId: crews.crewId,
      name: crews.name,
      at: crewMembers.quietAt,
    })
    .from(crewMembers)
    .innerJoin(crews, eq(crews.crewId, crewMembers.crewId))
    .where(
      and(
        eq(crewMembers.userId, userId),
        isNotNull(crewMembers.quietAt),
        isNull(crewMembers.quietToldAt),
        // Somebody who muted it already knows why nothing comes.
        isNull(crewMembers.mutedAt),
      ),
    );
  const removed = await db
    .select({
      crewId: crews.crewId,
      name: crews.name,
      at: crewRemovals.removedAt,
    })
    .from(crewRemovals)
    .innerJoin(crews, eq(crews.crewId, crewRemovals.crewId))
    .where(and(eq(crewRemovals.userId, userId), isNull(crewRemovals.toldAt)));
  return {
    quiet: quiet.map((row) => ({ ...row, at: row.at!.getTime() })),
    removed: removed.map((row) => ({ ...row, at: row.at.getTime() })),
  };
}

export interface InvitedTo {
  readonly face: CrewPuzzleFace;
  /** Null until it is solved. */
  readonly solve: SolveFacts | null;
  /** How many of the board's squares hold something, as the session last wrote it. */
  readonly filled: number;
  /** Null when the room has no host left. */
  readonly hostId: string | null;
}

/** The puzzles behind some invitations. */
export async function puzzlesOf(
  db: Reader,
  gameIds: readonly string[],
): Promise<ReadonlyMap<string, InvitedTo>> {
  if (gameIds.length === 0) return new Map();
  const rows = await db
    .select({
      ...faceColumns,
      ...solveColumns,
      filled: filledCount,
      completedAt: gameState.completedAt,
      hostId: memberships.userId,
    })
    .from(games)
    .innerJoin(puzzles, eq(puzzles.puzzleId, games.puzzleId))
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .leftJoin(
      memberships,
      and(eq(memberships.gameId, games.gameId), eq(memberships.role, "host")),
    )
    .where(inArray(games.gameId, [...gameIds]));
  return new Map(
    rows.map((row) => [
      row.gameId,
      {
        face: faceOf(row),
        solve:
          row.completedAt === null
            ? null
            : { seconds: row.seconds, seated: row.seated },
        filled: row.filled,
        hostId: row.hostId,
      },
    ]),
  );
}

/** What one person may do about one of a crew's puzzles now. Null when it is not this crew's. */
export async function roomFacts(
  tx: DbTx,
  crewId: string,
  gameId: string,
  userId: string,
): Promise<Pick<
  InvitationFacts,
  "in" | "barred" | "completedAt" | "abandonedAt"
> | null> {
  const rows = await tx
    .select({
      in: hasSeat(userId),
      barred: sql<boolean>`exists (select 1 from ${gameDenylist}
        where ${gameDenylist.gameId} = ${games.gameId} and ${gameDenylist.userId} = ${userId})`,
      completedAt: gameState.completedAt,
      abandonedAt: gameState.abandonedAt,
    })
    .from(games)
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(and(eq(games.gameId, gameId), eq(games.crewId, crewId)));
  const row = rows[0];
  return row === undefined
    ? null
    : {
        in: row.in,
        barred: row.barred,
        completedAt: iso(row.completedAt),
        abandonedAt: iso(row.abandonedAt),
      };
}

/** A person's role in a room, or null. */
export async function seatOf(
  tx: DbTx,
  gameId: string,
  userId: string,
): Promise<Role | null> {
  const rows = await tx
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.gameId, gameId), eq(memberships.userId, userId)));
  return rows[0]?.role ?? null;
}

// Tiles: a crew's solved puzzles laid out round its table (PROTOCOL.md section 12d, "Puzzles laid out")

/** A solved puzzle that has no place yet. */
export interface Unlaid {
  readonly gameId: string;
  readonly crewSlots: Record<string, number>;
  readonly completedAt: string;
  readonly size: StoneSize;
}

/** A crew's solved puzzles that are not laid, in the order they were solved. */
export async function unlaidOf(
  db: Reader,
  crewId: string,
): Promise<readonly Unlaid[]> {
  const rows = await db
    .select({
      gameId: games.gameId,
      crewSlots: games.crewSlots,
      completedAt: gameState.completedAt,
      rows: faceColumns.rows,
      cols: faceColumns.cols,
    })
    .from(games)
    .innerJoin(gameState, eq(gameState.gameId, games.gameId))
    .leftJoin(crewTiles, eq(crewTiles.gameId, games.gameId))
    .where(
      and(
        eq(games.crewId, crewId),
        isNotNull(gameState.completedAt),
        isNull(crewTiles.gameId),
      ),
    )
    .orderBy(gameState.completedAt, games.gameId);
  return rows.map((row) => ({
    gameId: row.gameId,
    crewSlots: row.crewSlots ?? {},
    completedAt: row.completedAt!.toISOString(),
    size: { cols: row.cols, rows: row.rows },
  }));
}

/** Everyone with a seat in each room, as the session orders and colours them. */
export async function seatsOf(
  db: Reader,
  gameIds: readonly string[],
): Promise<
  ReadonlyMap<
    string,
    readonly {
      readonly userId: string;
      readonly joinedAt: string;
      /** The colour the room kept for them (DESIGN.md D40). */
      readonly slot: number | null;
    }[]
  >
> {
  const byGame = new Map<
    string,
    { userId: string; joinedAt: string; slot: number | null }[]
  >(gameIds.map((id) => [id, []]));
  if (gameIds.length === 0) return byGame;
  const rows = await db
    .select({
      gameId: memberships.gameId,
      userId: memberships.userId,
      joinedAt: memberships.joinedAt,
      slot: memberships.slot,
    })
    .from(memberships)
    .where(inArray(memberships.gameId, [...gameIds]));
  for (const { gameId, userId, joinedAt, slot } of rows)
    byGame
      .get(gameId)!
      .push({ userId, joinedAt: joinedAt.toISOString(), slot });
  return byGame;
}

/** A laid puzzle and where it lies. */
export interface Laid extends TilePlace {
  readonly gameId: string;
  /** Its place in the order solved when its stone was last laid (tiles.ts). */
  readonly number: number;
  readonly completedAt: string;
  readonly size: StoneSize;
  /** Null for one laid before there were stones, until somebody next asks. */
  readonly stone: TilePlace | null;
}

const stoneAt = ({
  stoneX,
  stoneY,
}: {
  readonly stoneX: number | null;
  readonly stoneY: number | null;
}): TilePlace | null =>
  stoneX === null || stoneY === null ? null : { x: stoneX, y: stoneY };

/** Where a crew's puzzles lie, in no order. */
export async function placesLaid(
  db: Reader,
  crewId: string,
): Promise<readonly Laid[]> {
  const rows = await db
    .select({
      gameId: crewTiles.gameId,
      number: crewTiles.number,
      completedAt: gameState.completedAt,
      x: crewTiles.x,
      y: crewTiles.y,
      stoneX: crewTiles.stoneX,
      stoneY: crewTiles.stoneY,
      rows: faceColumns.rows,
      cols: faceColumns.cols,
    })
    .from(crewTiles)
    .innerJoin(games, eq(games.gameId, crewTiles.gameId))
    .innerJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(eq(crewTiles.crewId, crewId));
  return rows.map(({ stoneX, stoneY, rows, cols, completedAt, ...one }) => ({
    ...one,
    completedAt: completedAt!.toISOString(),
    size: { cols, rows },
    stone: stoneAt({ stoneX, stoneY }),
  }));
}

/**
 * Lay puzzles that have a tile again: another number and another stone for each. The caller holds the crew.
 * Both are one to a puzzle and are checked row by row, so all of them give theirs up before any takes another's.
 */
export async function moveTiles(
  tx: DbTx,
  tiles: readonly Pick<NewTile, "gameId" | "number" | "stone">[],
): Promise<void> {
  if (tiles.length === 0) return;
  await tx
    .update(crewTiles)
    .set({ number: sql`-${crewTiles.number}`, stoneX: null, stoneY: null })
    .where(
      inArray(
        crewTiles.gameId,
        tiles.map((tile) => tile.gameId),
      ),
    );
  const rows = tiles.map(
    ({ gameId, number, stone }) =>
      sql`(${gameId}::uuid, ${number}::int, ${stone.x}::int, ${stone.y}::int)`,
  );
  await tx.execute(sql`
    UPDATE ${crewTiles} AS t SET number = s.number, stone_x = s.x, stone_y = s.y
    FROM (VALUES ${sql.join(rows, sql`, `)}) AS s (game_id, number, x, y)
    WHERE t.game_id = s.game_id`);
}

export interface NewTile extends TilePlace {
  readonly gameId: string;
  readonly number: number;
  readonly stone: TilePlace;
  readonly painting: Painting;
}

/** Lay puzzles, each for as long as it is the crew's. The caller holds the crew. */
export async function addTiles(
  tx: DbTx,
  crewId: string,
  tiles: readonly NewTile[],
): Promise<void> {
  if (tiles.length === 0) return;
  await tx.insert(crewTiles).values(
    tiles.map(({ gameId, number, x, y, stone, painting }) => ({
      gameId,
      crewId,
      number,
      x,
      y,
      stoneX: stone.x,
      stoneY: stone.y,
      people: painting.people,
      squares: painting.squares,
      placed: painting.order,
    })),
  );
}

export interface TileRow extends SolveFacts {
  readonly at: TilePlace;
  readonly face: CrewPuzzleFace;
  readonly completedAt: string;
  readonly open: boolean;
  readonly painting: Painting;
}

/** These of a crew's laid puzzles, in no order. One taken out since it was named is not among them. */
export async function tilesOf(
  db: Reader,
  crewId: string,
  viewer: string,
  gameIds: readonly string[],
): Promise<readonly TileRow[]> {
  if (gameIds.length === 0) return [];
  const rows = await db
    .select({
      ...faceColumns,
      ...solveColumns,
      tile: crewTiles,
      completedAt: gameState.completedAt,
      open: hasSeat(viewer),
    })
    .from(crewTiles)
    .innerJoin(games, eq(games.gameId, crewTiles.gameId))
    .innerJoin(puzzles, eq(puzzles.puzzleId, games.puzzleId))
    .innerJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(
      and(
        eq(crewTiles.crewId, crewId),
        inArray(crewTiles.gameId, [...gameIds]),
      ),
    );
  return rows.map(({ tile, ...row }) => ({
    at: { x: tile.x, y: tile.y },
    face: faceOf(row),
    seconds: row.seconds,
    seated: row.seated,
    completedAt: row.completedAt!.toISOString(),
    open: row.open,
    painting: {
      people: tile.people as Painting["people"],
      squares: tile.squares as Painting["squares"],
      order: tile.placed as Painting["order"],
    },
  }));
}
