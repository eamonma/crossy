// What the Slop tables hold, read and written (design/slop/ARCHITECTURE.md section 5). The API writes the
// waiting rooms, who is in them and the asks, and only reads what the maker writes (INV-7). `lockRoom`
// comes before a change that a race could spoil: a stop, a join, another try, the turn into a game and
// the deletion of an account all take the waiting room's lock. What changes something of its crew's too
// takes the crew's lock before it (`lockWithCrew`, crews/wait-rows.ts).
//
// INV-6: a job is read by the columns named here. The finished puzzle is in one query of its own,
// `documentOf`, for the turn into a game, and the maker's unfinished work is in none: the role has no
// grant on it.
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import type { Column } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { schema } from "@crossy/db";
import type {
  AskFacts,
  LimitName,
  MakingFacts,
  Mask,
  SlopGameFacts,
  SlopLevel,
  SlopSize,
  SlopTry,
  UsedPuzzle,
  WaitingPersonFacts,
} from "@crossy/protocol";
import { deriveMask, SLOP_LIMITS, SLOP_TRIES_MAX } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { mintToken } from "../http/secret-link";
import type { Facts } from "./limits";

const {
  crewWaits,
  gameDenylist,
  gameState,
  games,
  memberships,
  planUses,
  puzzles,
  slopAsks: asks,
  slopCalls: calls,
  slopJobs: jobs,
  slopMaker,
  slopPeople: people,
  slopRooms: rooms,
  users,
} = schema;

export type Reader = Db | DbTx;
export type RoomRow = typeof rooms.$inferSelect;

const iso = (time: Date | null): string | null => time?.toISOString() ?? null;

// Waiting rooms

export const byId = (roomId: string) => eq(rooms.roomId, roomId);
export const byToken = (token: string) => eq(rooms.token, token);

export async function readRoom(
  db: Reader,
  which: ReturnType<typeof byId>,
): Promise<RoomRow | null> {
  const [room] = await db.select().from(rooms).where(which);
  return room ?? null;
}

/** Find a waiting room and hold it until the transaction ends. Null when there is none. */
export async function lockRoom(
  tx: DbTx,
  which: ReturnType<typeof byId>,
): Promise<RoomRow | null> {
  const [room] = await tx.select().from(rooms).where(which).for("update");
  return room ?? null;
}

const inRoom = (roomId: string, userId: string) =>
  and(eq(people.roomId, roomId), eq(people.userId, userId));

export async function isIn(
  db: Reader,
  roomId: string,
  userId: string,
): Promise<boolean> {
  const found = await db
    .select({ userId: people.userId })
    .from(people)
    .where(inRoom(roomId, userId));
  return found.length > 0;
}

export async function addRoom(
  tx: DbTx,
  hostId: string,
  crewId: string | null,
  now: Date,
): Promise<string> {
  const [room] = await tx
    .insert(rooms)
    .values({ token: mintToken(), hostId, crewId, createdAt: now })
    .returning({ roomId: rooms.roomId });
  await addPerson(tx, room!.roomId, hostId, now);
  return room!.roomId;
}

export async function removeRoom(tx: DbTx, roomId: string): Promise<void> {
  await tx.delete(rooms).where(byId(roomId));
}

/** Somebody who is in it already keeps their place, and the answer is false. */
export async function addPerson(
  tx: DbTx,
  roomId: string,
  userId: string,
  now: Date,
): Promise<boolean> {
  const added = await tx
    .insert(people)
    .values({ roomId, userId, joinedAt: now, seenAt: now })
    .onConflictDoNothing();
  return added.rowCount === 1;
}

/** Who is in each of these waiting rooms, and when they last looked. A room with nobody is left out. */
export async function peopleOf(
  db: Reader,
  roomIds: readonly string[],
): Promise<ReadonlyMap<string, ReadonlyMap<string, Date>>> {
  const byRoom = new Map<string, Map<string, Date>>();
  if (roomIds.length === 0) return byRoom;
  const found = await db
    .select({
      roomId: people.roomId,
      userId: people.userId,
      seenAt: people.seenAt,
    })
    .from(people)
    .where(inArray(people.roomId, [...roomIds]));
  for (const { roomId, userId, seenAt } of found) {
    if (!byRoom.has(roomId)) byRoom.set(roomId, new Map());
    byRoom.get(roomId)!.set(userId, seenAt);
  }
  return byRoom;
}

export interface WaitingPerson extends WaitingPersonFacts {
  readonly isAnonymous: boolean;
}

/** In the order they came. */
export async function peopleIn(
  db: Reader,
  roomId: string,
): Promise<readonly WaitingPerson[]> {
  const found = await db
    .select({
      userId: people.userId,
      name: users.displayName,
      avatarUrl: users.avatar,
      isAnonymous: users.isAnonymous,
      joinedAt: people.joinedAt,
      seenAt: people.seenAt,
      startAsk: people.startAsk,
      startCell: people.startCell,
    })
    .from(people)
    .innerJoin(users, eq(users.userId, people.userId))
    .where(eq(people.roomId, roomId))
    .orderBy(asc(people.joinedAt), asc(people.userId));
  return found.map(({ startAsk, startCell, ...row }) => ({
    ...row,
    joinedAt: row.joinedAt.toISOString(),
    seenAt: row.seenAt.toISOString(),
    start:
      startAsk === null || startCell === null
        ? null
        : { askId: startAsk, cell: startCell },
  }));
}

export async function markSeen(
  db: Db,
  roomId: string,
  userId: string,
  now: Date,
): Promise<void> {
  await db.update(people).set({ seenAt: now }).where(inRoom(roomId, userId));
}

export async function setStart(
  db: Db,
  roomId: string,
  userId: string,
  start: { readonly askId: string; readonly cell: number } | null,
): Promise<void> {
  await db
    .update(people)
    .set({ startAsk: start?.askId ?? null, startCell: start?.cell ?? null })
    .where(inRoom(roomId, userId));
}

// Asks, and how far the maker has got

export interface AskRow extends Pick<AskFacts, "words" | "wordsPrivate"> {
  readonly askId: string;
  readonly roomId: string;
  readonly askedBy: string;
  readonly size: SlopSize;
  readonly level: SlopLevel;
  readonly askedAt: Date;
  readonly endedAt: Date | null;
  readonly endedHow: AskFacts["ended"];
  readonly puzzleId: string | null;
}

/** An ask, and its job once the maker has taken it up. */
export interface AskWithJob {
  readonly ask: AskRow;
  readonly making: MakingFacts | null;
  readonly finishedAt: Date | null;
  /** Until when a maker holds the job, unless it says so again. Null when none does. */
  readonly leasedUntil: Date | null;
}

const askColumns = {
  askId: asks.askId,
  roomId: asks.roomId,
  askedBy: asks.askedBy,
  words: asks.words,
  wordsPrivate: asks.wordsPrivate,
  size: asks.size,
  level: asks.level,
  askedAt: asks.askedAt,
  endedAt: asks.endedAt,
  endedHow: asks.endedHow,
  puzzleId: asks.puzzleId,
};
const columns = {
  ask: askColumns,
  job: {
    state: jobs.state,
    checked: jobs.checked,
    namesSomeone: jobs.namesSomeone,
    title: jobs.title,
    idea: jobs.idea,
    turned: jobs.turned,
    // Every pattern tried is kept until a day after, and only the last few are ever shown.
    patterns: sql<unknown>`case when ${jobs.state} = 'grid'
      then jsonb_path_query_array(${jobs.patterns}, ${`$[last - ${SLOP_TRIES_MAX - 1} to last]`}::jsonpath)
      else '[]'::jsonb end`,
    mask: jobs.mask,
    failed: jobs.failed,
    finishedAt: jobs.finishedAt,
    leasedUntil: jobs.leasedUntil,
  },
};
interface Row {
  readonly ask: { readonly [K in keyof typeof askColumns]: unknown };
  readonly job:
    | {
        readonly [K in keyof typeof columns.job]: unknown;
      }
    | null;
}

/** A value of jsonb as a pattern, if it has the shape of one. What is in it `isPattern` judges. */
const maskIn = (value: unknown): Mask | null =>
  Array.isArray(value) && value.every((row) => typeof row === "string")
    ? value
    : null;

const triesIn = (value: unknown): SlopTry[] =>
  (Array.isArray(value) ? (value as unknown[]) : []).flatMap((one) => {
    const { n, mask } = (one ?? {}) as { n?: unknown; mask?: unknown };
    const tried = maskIn(mask);
    return Number.isInteger(n) && tried !== null
      ? [{ n: n as number, mask: tried }]
      : [];
  });

/** The columns with a CHECK are the strings it lists, so they are read as those. */
function askFrom({ ask, job }: Row): AskWithJob {
  return {
    ask: ask as unknown as AskRow,
    making:
      job === null
        ? null
        : ({
            state: job.state,
            checked: job.checked,
            namesSomeone: job.namesSomeone,
            title: job.title,
            idea: job.idea,
            turned: job.turned,
            tries: triesIn(job.patterns),
            mask: maskIn(job.mask),
            failed: job.failed,
          } as MakingFacts),
    finishedAt: (job?.finishedAt ?? null) as Date | null,
    leasedUntil: (job?.leasedUntil ?? null) as Date | null,
  };
}

/** The ask a waiting room is about: its latest, which is the running one if one runs. */
export async function latestAsk(
  db: Reader,
  roomId: string,
): Promise<AskWithJob> {
  const [row] = await db
    .select(columns)
    .from(asks)
    .leftJoin(jobs, eq(jobs.askId, asks.askId))
    .where(eq(asks.roomId, roomId))
    .orderBy(desc(asks.askedAt), sql`${asks.endedAt} desc nulls first`)
    .limit(1);
  // A waiting room is made with an ask in it, and an ask goes only with its waiting room.
  return askFrom(row!);
}

/** The ask each of these waiting rooms is about, by room. Read together. */
export async function latestAsks(
  db: Reader,
  roomIds: readonly string[],
): Promise<ReadonlyMap<string, AskWithJob>> {
  if (roomIds.length === 0) return new Map();
  const found = await db
    .selectDistinctOn([asks.roomId], columns)
    .from(asks)
    .leftJoin(jobs, eq(jobs.askId, asks.askId))
    .where(inArray(asks.roomId, [...roomIds]))
    .orderBy(
      asc(asks.roomId),
      desc(asks.askedAt),
      sql`${asks.endedAt} desc nulls first`,
    );
  return new Map(
    found.map((row) => {
      const one = askFrom(row);
      return [one.ask.roomId, one];
    }),
  );
}

/**
 * Whether a waiting room has an ask that is running, as somebody asked to it is told. One the maker has
 * failed is over, though the API has not copied that yet; one that is done and is no game yet is not.
 */
export const hasAskRunning = (
  roomId: Column,
) => sql<boolean>`exists (select 1 from ${asks}
  left join ${jobs} on ${jobs.askId} = ${asks.askId}
  where ${asks.roomId} = ${roomId} and ${asks.endedAt} is null
    and ${jobs.state} is distinct from 'failed')`;

/** The same for one waiting room, on its own. */
export async function isBeingMade(
  db: Reader,
  roomId: string,
): Promise<boolean> {
  const latest = (await latestAsks(db, [roomId])).get(roomId);
  return (
    latest !== undefined &&
    latest.ask.endedAt === null &&
    latest.making?.state !== "failed"
  );
}

export async function runningAsk(
  db: Reader,
  userId: string,
): Promise<AskRow | null> {
  const [row] = await db
    .select(askColumns)
    .from(asks)
    .where(and(eq(asks.askedBy, userId), isNull(asks.endedAt)));
  return (row as AskRow | undefined) ?? null;
}

/** The ask that made each of these puzzles, and whether the account that asked is still there. */
export async function asksOfPuzzles(
  db: Reader,
  puzzleIds: readonly string[],
): Promise<
  readonly (AskWithJob & {
    readonly name: string | null;
    readonly gone: boolean;
  })[]
> {
  if (puzzleIds.length === 0) return [];
  const found = await db
    .selectDistinctOn([asks.puzzleId], {
      ...columns,
      name: users.displayName,
      gone: sql<boolean>`${rooms.closedAt} is not null`,
    })
    .from(asks)
    .innerJoin(rooms, eq(rooms.roomId, asks.roomId))
    .innerJoin(users, eq(users.userId, asks.askedBy))
    .leftJoin(jobs, eq(jobs.askId, asks.askId))
    .where(inArray(asks.puzzleId, [...puzzleIds]))
    .orderBy(asc(asks.puzzleId), desc(asks.endedAt));
  return found.map((row) => ({
    ...askFrom(row),
    name: row.name,
    gone: row.gone,
  }));
}

/** Write an ask down. Null when the person, or the waiting room, has one running already. */
export async function addAsk(
  tx: DbTx,
  ask: typeof asks.$inferInsert,
): Promise<string | null> {
  const [added] = await tx
    .insert(asks)
    .values(ask)
    .onConflictDoNothing()
    .returning({ askId: asks.askId });
  return added?.askId ?? null;
}

export async function endAsk(
  tx: DbTx,
  askId: string,
  how: "landed" | "stopped" | "failed",
  at: Date,
  puzzleId: string | null = null,
): Promise<void> {
  await tx
    .update(asks)
    .set({ endedAt: at, endedHow: how, puzzleId })
    .where(eq(asks.askId, askId));
}

/** False when there is no such ask of theirs. */
export async function setWordsPrivate(
  db: Db,
  askId: string,
  userId: string,
  wordsPrivate: boolean,
): Promise<boolean> {
  const { rowCount } = await db
    .update(asks)
    .set({ wordsPrivate })
    .where(and(eq(asks.askId, askId), eq(asks.askedBy, userId)));
  return rowCount === 1;
}

// The line

const other = alias(asks, "other");
const notTakenUp = (ask: typeof asks | typeof other) =>
  and(
    isNull(ask.endedAt),
    sql`not exists (select 1 from ${jobs} where ${jobs.askId} = ${ask.askId})`,
  );

/** How many asks no maker has taken up. */
export const inLine = (db: Reader): Promise<number> =>
  db.$count(asks, notTakenUp(asks));

/** How many of them were asked before this one. */
export async function aheadOf(
  db: Reader,
  { askId, askedAt }: Pick<AskRow, "askId" | "askedAt">,
): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(other)
    .where(
      and(
        notTakenUp(other),
        sql`(${other.askedAt}, ${other.askId}) < (${askedAt.toISOString()}::timestamptz, ${askId}::uuid)`,
      ),
    );
  return row!.n;
}

// What was asked and what was spent

/**
 * Hold everybody else's asks off until the transaction ends. Taken after a crew's lock and a waiting
 * room's and never before one, and by nothing else, so no two can wait for each other.
 */
export async function lockAsking(tx: DbTx): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended('slop_asking', 0))`,
  );
}

/** What a call counts for. One with no price is from before they had one (`SLOP_LIMITS.unpricedUsd`). */
const cost = sql`coalesce(${calls.usd},
  (${calls.tokensIn} * ${SLOP_LIMITS.unpricedUsd.in}::numeric
    + ${calls.tokensOut} * ${SLOP_LIMITS.unpricedUsd.out}::numeric) / 1000000)`;

/** The first moment of a time's calendar month, UTC. */
const monthOf = (time: Date): Date =>
  new Date(Date.UTC(time.getUTCFullYear(), time.getUTCMonth()));

/**
 * Whether an ask took one of the person's puzzles: one that was made or is being made, and one they stopped
 * once the model had been asked anything, unless the maker had already failed. Asks beside their jobs.
 */
const counts = sql<boolean>`(${asks.endedAt} is null or ${asks.endedHow} = 'landed'
  or (${asks.endedHow} = 'stopped' and ${jobs.state} is distinct from 'failed'
    and exists (select 1 from ${calls} where ${calls.askId} = ${asks.askId})))`;

/** The name of what is counted, in `plan_uses`. */
const COUNTED: LimitName = "slopPuzzles";

/** The puzzles that counted and whose own asks are gone. */
const keptUses = (db: Reader, userId: string) =>
  db
    .select({ at: planUses.usedAt, counts: sql<boolean>`true` })
    .from(planUses)
    .where(and(eq(planUses.userId, userId), eq(planUses.name, COUNTED)));

/** When a person asked for each puzzle that counts, since their plan began. */
export async function puzzlesCounted(
  db: Reader,
  userId: string,
  since: Date | null,
): Promise<readonly Date[]> {
  // One statement, so an ask on its way from one table to the other is in one of them.
  const found = await db
    .select({ at: asks.askedAt, counts })
    .from(asks)
    .leftJoin(jobs, eq(jobs.askId, asks.askId))
    .where(
      and(
        eq(asks.askedBy, userId),
        since === null ? undefined : gte(asks.askedAt, since),
        counts,
      ),
    )
    .unionAll(keptUses(db, userId));
  return found.map(({ at }) => at);
}

/** The games their puzzles became, asked for from a time on, oldest first. Black squares only (INV-6). */
export async function puzzlesAskedSince(
  db: Reader,
  userId: string,
  from: Date,
): Promise<readonly UsedPuzzle[]> {
  const found = await db
    .select({
      gameId: sql<string>`${rooms.gameId}`,
      title: puzzles.title,
      rows: sql<number>`(${puzzles.data} ->> 'rows')::int`,
      cols: sql<number>`(${puzzles.data} ->> 'cols')::int`,
      blocks: sql<number[] | null>`${puzzles.data} -> 'blocks'`,
    })
    .from(asks)
    .innerJoin(rooms, eq(rooms.roomId, asks.roomId))
    .innerJoin(puzzles, eq(puzzles.puzzleId, asks.puzzleId))
    .where(
      and(
        eq(asks.askedBy, userId),
        gte(asks.askedAt, from),
        isNotNull(rooms.gameId),
      ),
    )
    .orderBy(asc(asks.askedAt));
  return found.map(({ gameId, title, blocks, ...size }) => ({
    gameId,
    title,
    mask: deriveMask({ ...size, blocks: blocks ?? [] }),
  }));
}

/** What decides whether a person may ask for one more puzzle (`standingFrom`). */
export async function spendingFacts(
  db: Reader,
  userId: string,
  since: Date | null,
  now: Date,
): Promise<Facts> {
  const dayAgo = new Date(now.getTime() - SLOP_LIMITS.dayMs);
  const theirs = await db
    .select({ at: asks.askedAt, counts })
    .from(asks)
    .leftJoin(jobs, eq(jobs.askId, asks.askId))
    .where(
      and(
        eq(asks.askedBy, userId),
        or(
          gt(asks.askedAt, dayAgo),
          since === null ? counts : and(gte(asks.askedAt, since), counts),
        ),
      ),
    )
    .unionAll(keptUses(db, userId));
  // One statement, so one moment: a call written between two would be in neither, since what an ask has used
  // comes off what it holds.
  const inDay = gt(calls.at, dayAgo);
  const inMonth = gte(calls.at, monthOf(now));
  const { rows: money } = await db.execute<
    Pick<Facts, "day" | "month" | "held">
  >(sql`
    with spent as (
      select coalesce(sum(${cost}) filter (where ${inDay}), 0) as day,
             coalesce(sum(${cost}) filter (where ${inMonth}), 0) as month
        from ${calls} where ${or(inDay, inMonth)}),
    running as (
      select (select coalesce(sum(${cost}), 0) from ${calls} where ${calls.askId} = ${asks.askId}) as used
        from ${asks} where ${isNull(asks.endedAt)})
    select day::float8, month::float8,
           (select coalesce(sum(greatest(${SLOP_LIMITS.puzzleUsd}::numeric - used, 0)), 0) from running)::float8 as held
      from spent`);
  return { asks: theirs, line: await inLine(db), ...money[0]! };
}

/** When a maker last said that it is running. */
export async function lastBeat(db: Reader): Promise<Date | null> {
  const [row] = await db.select({ at: slopMaker.beatAt }).from(slopMaker);
  return row?.at ?? null;
}

/** How many recent puzzles the usual time is taken from, and the fewest that say anything. */
const RECENT = 20;
const ENOUGH = 5;

/** The middle time of the last few puzzles of a size, in whole seconds, or null for too few. */
export async function usualSeconds(
  db: Reader,
  size: SlopSize,
): Promise<number | null> {
  const recent = db
    .select({
      seconds:
        sql<number>`extract(epoch from ${asks.endedAt} - ${asks.askedAt})`.as(
          "seconds",
        ),
    })
    .from(asks)
    .where(and(eq(asks.size, size), eq(asks.endedHow, "landed")))
    .orderBy(desc(asks.endedAt))
    .limit(RECENT)
    .as("recent");
  const [row] = await db
    .select({
      made: sql<number>`count(*)::int`,
      middle: sql<
        number | null
      >`percentile_cont(0.5) within group (order by ${recent.seconds})`,
    })
    .from(recent);
  return row!.made < ENOUGH ? null : Math.round(row!.middle!);
}

// The turn into a game

/** Long after a maker would have failed the ask itself, so by now there is none, or none that can. */
const FORSAKEN_MS = 10 * 60_000;

/** Whether the maker has finished an ask that is still running by our own rows. */
export const isFinished = ({ ask, making }: AskWithJob): boolean =>
  ask.endedAt === null &&
  (making?.state === "done" || making?.state === "failed");

/** Whether a running ask has been left: it was asked long ago, and no maker holds its job. */
export const isForsaken = (one: AskWithJob, now: Date): boolean =>
  one.ask.endedAt === null &&
  !isFinished(one) &&
  now.getTime() - one.ask.askedAt.getTime() >= FORSAKEN_MS &&
  (one.leasedUntil === null || one.leasedUntil < now);

/** Waiting rooms whose ask is finished or forsaken, with nobody having looked since. */
export async function roomsToSettle(
  db: Reader,
  now: Date,
  limit: number,
): Promise<readonly string[]> {
  const found = await db
    .select({ roomId: asks.roomId })
    .from(asks)
    .leftJoin(jobs, eq(jobs.askId, asks.askId))
    .where(
      and(
        isNull(asks.endedAt),
        or(
          inArray(jobs.state, ["done", "failed"]),
          and(
            lte(asks.askedAt, new Date(now.getTime() - FORSAKEN_MS)),
            or(isNull(jobs.leasedUntil), lt(jobs.leasedUntil, now)),
          ),
        ),
      ),
    )
    .orderBy(asc(jobs.finishedAt))
    .limit(limit);
  return found.map((row) => row.roomId);
}

/** The finished puzzle, answers and clues included. Read once, to become a game (INV-6). */
export async function documentOf(tx: DbTx, askId: string): Promise<unknown> {
  const [row] = await tx
    .select({ document: jobs.document })
    .from(jobs)
    .where(eq(jobs.askId, askId));
  return row?.document;
}

/**
 * Crews' waiting rooms that code from before crews turned into a game of nobody's, asked in since a time. Its
 * invitations still wait, since that code knew of none to move. A game that was the crew's and was taken out
 * of it since has none waiting, and is left alone.
 */
export async function roomsLandedAlone(
  db: Reader,
  since: Date,
): Promise<readonly { readonly roomId: string; readonly gameId: string }[]> {
  return db
    .select({ roomId: rooms.roomId, gameId: games.gameId })
    .from(rooms)
    .innerJoin(games, eq(games.gameId, rooms.gameId))
    .where(
      and(
        isNotNull(rooms.crewId),
        gt(rooms.createdAt, since),
        isNull(games.crewId),
        exists(
          db
            .select({ id: crewWaits.invitationId })
            .from(crewWaits)
            .where(eq(crewWaits.roomId, rooms.roomId)),
        ),
      ),
    );
}

export async function setGame(
  tx: DbTx,
  roomId: string,
  gameId: string,
): Promise<void> {
  await tx.update(rooms).set({ gameId }).where(byId(roomId));
}

/** The game, whose crew it is now, and where one person stands in it. */
export async function gameFactsFor(
  db: Reader,
  gameId: string,
  userId: string,
): Promise<SlopGameFacts & { readonly crewId: string | null }> {
  const [row] = await db
    .select({
      crewId: games.crewId,
      completedAt: gameState.completedAt,
      abandonedAt: gameState.abandonedAt,
      seated: sql<boolean>`exists (select 1 from ${memberships}
        where ${memberships.gameId} = ${games.gameId} and ${memberships.userId} = ${userId})`,
      barred: sql<boolean>`exists (select 1 from ${gameDenylist}
        where ${gameDenylist.gameId} = ${games.gameId} and ${gameDenylist.userId} = ${userId})`,
    })
    .from(games)
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .where(eq(games.gameId, gameId));
  return {
    crewId: row!.crewId,
    completedAt: iso(row!.completedAt),
    abandonedAt: iso(row!.abandonedAt),
    seated: row!.seated,
    barred: row!.barred,
  };
}

/** How a game stands, and the names of who has a seat, or had one when it was solved. */
export async function gameAndNames(
  db: Reader,
  gameId: string,
): Promise<{
  readonly game: Pick<SlopGameFacts, "completedAt" | "abandonedAt">;
  readonly names: readonly (string | null)[];
}> {
  const [state] = await db
    .select({
      completedAt: gameState.completedAt,
      abandonedAt: gameState.abandonedAt,
    })
    .from(gameState)
    .where(eq(gameState.gameId, gameId));
  const completedAt = state?.completedAt ?? null;
  const seated = await db
    .select({ name: users.displayName })
    .from(memberships)
    .innerJoin(users, eq(users.userId, memberships.userId))
    .where(
      and(
        eq(memberships.gameId, gameId),
        completedAt === null
          ? undefined
          : sql`${memberships.joinedAt} <= ${completedAt.toISOString()}::timestamptz`,
      ),
    )
    .orderBy(asc(memberships.joinedAt), asc(memberships.userId));
  return {
    game: {
      completedAt: iso(completedAt),
      abandonedAt: iso(state?.abandonedAt ?? null),
    },
    names: seated.map((row) => row.name),
  };
}

export async function nameOf(
  db: Reader,
  userId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ name: users.displayName })
    .from(users)
    .where(eq(users.userId, userId));
  return row?.name ?? null;
}

// An account that goes, and time that passes

/** Hold every waiting room a person is in, their own among them, in order of id. */
export async function lockRoomsOf(tx: DbTx, userId: string): Promise<void> {
  await tx
    .select({ roomId: rooms.roomId })
    .from(rooms)
    .where(
      inArray(
        rooms.roomId,
        tx
          .select({ roomId: people.roomId })
          .from(people)
          .where(eq(people.userId, userId)),
      ),
    )
    .orderBy(asc(rooms.roomId))
    .for("update");
}

/** Take a person out of every waiting room, close the ones they opened and erase what they typed. */
export async function eraseFrom(
  tx: DbTx,
  userId: string,
  now: Date,
): Promise<void> {
  const at = now.toISOString();
  await tx
    .update(asks)
    .set({
      words: null,
      endedAt: sql`coalesce(${asks.endedAt}, ${at}::timestamptz)`,
      endedHow: sql`coalesce(${asks.endedHow}, 'stopped')`,
    })
    .where(eq(asks.askedBy, userId));
  await tx
    .update(rooms)
    .set({ closedAt: now })
    .where(and(eq(rooms.hostId, userId), isNull(rooms.closedAt)));
  await tx.delete(people).where(eq(people.userId, userId));
}

/**
 * Delete some of the waiting rooms with no game whose every ask ended before a time. The rooms are held
 * first and their asks looked at again after, so one that somebody has just asked in stays. A puzzle that
 * counted still does: `plan_uses` keeps who and when, but for an account that is gone.
 */
export function deleteOldRooms(
  db: Db,
  before: Date,
  limit: number,
): Promise<number> {
  const old = and(
    isNull(rooms.gameId),
    lt(rooms.createdAt, before),
    notExists(
      db
        .select({ one: sql`1` })
        .from(asks)
        .where(
          and(
            eq(asks.roomId, rooms.roomId),
            sql`(${asks.endedAt} is null or ${asks.endedAt} >= ${before.toISOString()}::timestamptz)`,
          ),
        ),
    ),
  );
  return db.transaction(async (tx) => {
    const found = await tx
      .select({ roomId: rooms.roomId })
      .from(rooms)
      .where(old)
      .limit(limit)
      .for("update", { skipLocked: true });
    if (found.length === 0) return 0;
    const going = and(
      inArray(
        rooms.roomId,
        found.map((row) => row.roomId),
      ),
      old,
    );
    await tx.insert(planUses).select(
      tx
        .select({
          userId: asks.askedBy,
          name: sql<string>`${COUNTED}`.as("name"),
          usedAt: asks.askedAt,
        })
        .from(asks)
        .innerJoin(rooms, eq(rooms.roomId, asks.roomId))
        .leftJoin(jobs, eq(jobs.askId, asks.askId))
        .where(and(going, isNull(rooms.closedAt), counts)),
    );
    const { rowCount } = await tx.delete(rooms).where(going);
    return rowCount ?? 0;
  });
}
