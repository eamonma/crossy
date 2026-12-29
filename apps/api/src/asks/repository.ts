// The rows of `clue_asks` and `clue_ask_mutes`, with what is true around each one now (DESIGN.md D45). Only
// who asked whom, about which clue, when, and whether it was filled in then is stored. That the clue is filled in, that the puzzle is over
// and that somebody has gone are read here, every time, and packages/protocol says what they come to
// (vectors/asks).
//
// INV-6: two things are taken out of a puzzle and a board in SQL, so the rest of either never enters the
// process: a clue's words, and for each square of its word whether it holds anything. Never what it holds.
import { and, desc, eq, lte, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { schema } from "@crossy/db";
import { isFilledIn } from "@crossy/protocol";
import type {
  AskGameEnd,
  ClueAsk,
  ClueRef,
  CrewPuzzleFace,
  Role,
  StandingAskFacts,
} from "@crossy/protocol";
import { faceColumns, faceOf } from "../crews/repository";
import type { Reader } from "../crews/repository";
import type { Db, DbTx } from "../db/client";

const {
  clueAsks: asks,
  clueAskMutes: mutes,
  crewMembers,
  gameDenylist,
  gameState,
  games,
  memberships,
  puzzles,
  users,
} = schema;

type Value = SQL | typeof asks.gameId | string;

const hasSeat = (gameId: Value, userId: Value) =>
  sql<boolean>`exists (select 1 from ${memberships} seat
    where seat.game_id = ${gameId} and seat.user_id = ${userId})`;
const isBarred = (gameId: Value, userId: Value) =>
  sql<boolean>`exists (select 1 from ${gameDenylist} barred
    where barred.game_id = ${gameId} and barred.user_id = ${userId})`;
/** Both came into it. Somebody only asked into a crew has no row there. */
const shareCrew = (one: Value, other: Value) =>
  sql<boolean>`exists (select 1 from ${crewMembers} mine
    join ${crewMembers} theirs on theirs.crew_id = mine.crew_id
    where mine.user_id = ${one} and theirs.user_id = ${other})`;
const isMuted = (gameId: Value, userId: Value) =>
  sql<boolean>`exists (select 1 from ${mutes} muted
    where muted.game_id = ${gameId} and muted.user_id = ${userId})`;
const isOver = sql<boolean>`(${gameState.completedAt} is not null or ${gameState.abandonedAt} is not null)`;

/** One clue of the game's own puzzle, as jsonb. Null when it has none. */
const clueAt = (number: Value, direction: Value) =>
  sql`(select clue from jsonb_array_elements(${games.puzzleSnapshot} -> 'clues' -> ${direction}::text) clue
    where clue ->> 'number' = ${number}::text limit 1)`;
/** The board as the session last wrote it: a bare list of squares before checks were kept, and now a part. */
const squares = sql`case jsonb_typeof(${gameState.board}) when 'array' then ${gameState.board}
  else ${gameState.board} -> 'cells' end`;
/** Whether each square of a clue holds something. A pencilled letter does, and so does a wrong one. */
const holdsAt = (clue: SQL) =>
  sql<
    boolean[]
  >`(select coalesce(jsonb_agg(((${squares}) -> cell::int ->> 'v') is not null), '[]'::jsonb)
    from jsonb_array_elements_text(${clue} -> 'cellIndices') cell)`;

/** Hold a room until the transaction ends, so an ask and a removal come one after the other. */
export async function holdGame(tx: DbTx, gameId: string): Promise<boolean> {
  const rows = await tx
    .select({ gameId: games.gameId })
    .from(games)
    .where(eq(games.gameId, gameId))
    .for("no key update");
  return rows.length > 0;
}

/** All that decides one ask. Null for no such game. */
export async function askingFacts(
  db: Reader,
  gameId: string,
  askerId: string,
  userId: string,
  { number, direction }: ClueRef,
): Promise<{
  readonly role: Role | null;
  readonly how: AskGameEnd | null;
  readonly clue: "open" | "filled" | null;
  readonly person: {
    readonly inRoom: boolean;
    readonly sharesCrew: boolean;
    readonly barred: boolean;
  };
} | null> {
  const clue = clueAt(String(number), direction);
  const [row] = await db
    .select({
      role: memberships.role,
      completedAt: gameState.completedAt,
      abandonedAt: gameState.abandonedAt,
      hasClue: sql<boolean>`${clue} is not null`,
      holds: holdsAt(clue),
      inRoom: hasSeat(sql`${games.gameId}`, userId),
      sharesCrew: shareCrew(askerId, userId),
      barred: isBarred(sql`${games.gameId}`, userId),
    })
    .from(games)
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .leftJoin(
      memberships,
      and(
        eq(memberships.gameId, games.gameId),
        eq(memberships.userId, askerId),
      ),
    )
    .where(eq(games.gameId, gameId));
  if (row === undefined) return null;
  const { role, inRoom, sharesCrew, barred } = row;
  return {
    role,
    how:
      row.completedAt !== null
        ? "solved"
        : row.abandonedAt !== null
          ? "closed"
          : null,
    clue: !row.hasClue ? null : isFilledIn(row.holds) ? "filled" : "open",
    person: { inRoom, sharesCrew, barred },
  };
}

/** Write an ask, in place of the same one from before. The room is held. */
export async function writeAsk(
  tx: DbTx,
  ask: {
    readonly gameId: string;
    readonly userId: string;
    readonly askedBy: string;
    readonly clue: ClueRef;
    readonly wasFilled: boolean;
  },
  now: Date,
): Promise<void> {
  const { gameId, userId, askedBy, clue, wasFilled } = ask;
  await tx
    .delete(asks)
    .where(
      and(
        eq(asks.gameId, gameId),
        eq(asks.userId, userId),
        eq(asks.askedBy, askedBy),
        eq(asks.clueNumber, clue.number),
        eq(asks.clueDirection, clue.direction),
      ),
    );
  await tx.insert(asks).values({
    gameId,
    userId,
    askedBy,
    clueNumber: clue.number,
    clueDirection: clue.direction,
    askedAt: now,
    wasFilled,
  });
}

/**
 * What one person was asked about a clue goes, up to a time: `askDismissed` said in SQL, and `askGone` for only
 * what was asked about it while it was filled in.
 */
export async function dropAsksAbout(
  db: Reader,
  gameId: string,
  userId: string,
  { number, direction }: ClueRef,
  upTo: Date,
  which: "all" | "filled",
): Promise<void> {
  await db.delete(asks).where(
    and(
      eq(asks.gameId, gameId),
      eq(asks.userId, userId),
      // A number no clue could have is no row's, and is compared as one all the same.
      sql`${asks.clueNumber}::text = ${String(number)}`,
      eq(asks.clueDirection, direction),
      which === "filled" ? asks.wasFilled : undefined,
      lte(asks.askedAt, upTo),
    ),
  );
}

/** One ask with what is true around it now, for the person asked and nobody else. */
export interface AskRow {
  readonly facts: StandingAskFacts;
  readonly filled: boolean;
  readonly face: CrewPuzzleFace;
  /** The room's own name. */
  readonly name: string | null;
  readonly crewId: string | null;
  readonly muted: boolean;
  readonly ask: ClueAsk;
}

/** Everything one person has been asked, in every room or in one, the latest first. */
export async function asksOf(
  db: Reader,
  userId: string,
  gameId?: string,
): Promise<readonly AskRow[]> {
  const clue = clueAt(sql`${asks.clueNumber}`, sql`${asks.clueDirection}`);
  const rows = await db
    .select({
      ...faceColumns,
      name: games.name,
      crewId: games.crewId,
      askedBy: asks.askedBy,
      number: asks.clueNumber,
      direction: asks.clueDirection,
      askedAt: asks.askedAt,
      wasFilled: asks.wasFilled,
      text: sql<string | null>`${clue} ->> 'text'`,
      holds: holdsAt(clue),
      over: isOver,
      askerIn: sql<boolean>`${memberships.userId} is not null`,
      askerSlot: memberships.slot,
      askerName: users.displayName,
      askerAvatar: users.avatar,
      inRoom: hasSeat(asks.gameId, userId),
      sharesCrew: shareCrew(sql`${asks.askedBy}`, userId),
      barred: isBarred(asks.gameId, userId),
      muted: isMuted(asks.gameId, userId),
    })
    .from(asks)
    .innerJoin(games, eq(games.gameId, asks.gameId))
    .innerJoin(puzzles, eq(puzzles.puzzleId, games.puzzleId))
    .innerJoin(users, eq(users.userId, asks.askedBy))
    .leftJoin(gameState, eq(gameState.gameId, asks.gameId))
    .leftJoin(
      memberships,
      and(
        eq(memberships.gameId, asks.gameId),
        eq(memberships.userId, asks.askedBy),
      ),
    )
    .where(
      and(
        eq(asks.userId, userId),
        gameId === undefined ? undefined : eq(asks.gameId, gameId),
      ),
    )
    // A whole order, so one list has one tag.
    .orderBy(
      desc(asks.askedAt),
      asks.gameId,
      asks.askedBy,
      asks.clueNumber,
      asks.clueDirection,
    );
  return rows.map((row) => ({
    facts: {
      askerIn: row.askerIn,
      inRoom: row.inRoom,
      sharesCrew: row.sharesCrew,
      barred: row.barred,
      over: row.over,
    },
    filled: isFilledIn(row.holds),
    face: faceOf(row),
    name: row.name,
    crewId: row.crewId,
    muted: row.muted,
    ask: {
      clue: {
        number: row.number,
        // The column's CHECK holds it to the two.
        direction: row.direction as ClueRef["direction"],
        text: row.text ?? "",
      },
      by: {
        userId: row.askedBy,
        name: row.askerName,
        avatarUrl: row.askerAvatar,
        slot: row.askerSlot,
      },
      askedAt: row.askedAt.toISOString(),
      wasFilled: row.wasFilled,
    },
  }));
}

/** What a person is to a room: their role, whether its host removed them, and its crew. Null for no room. */
export async function placeIn(
  db: Reader,
  gameId: string,
  userId: string,
): Promise<{
  readonly role: Role | null;
  readonly barred: boolean;
  readonly crewId: string | null;
  readonly over: boolean;
  readonly muted: boolean;
} | null> {
  const [row] = await db
    .select({
      role: memberships.role,
      barred: isBarred(sql`${games.gameId}`, userId),
      crewId: games.crewId,
      over: isOver,
      muted: isMuted(sql`${games.gameId}`, userId),
    })
    .from(games)
    .leftJoin(gameState, eq(gameState.gameId, games.gameId))
    .leftJoin(
      memberships,
      and(eq(memberships.gameId, games.gameId), eq(memberships.userId, userId)),
    )
    .where(eq(games.gameId, gameId));
  return row ?? null;
}

/** Whether somebody has a row in a room, whatever has become of it. */
export async function wasAsked(
  db: Reader,
  gameId: string,
  userId: string,
): Promise<boolean> {
  const rows = await db
    .select({ gameId: asks.gameId })
    .from(asks)
    .where(and(eq(asks.gameId, gameId), eq(asks.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

export async function mute(
  db: Reader,
  gameId: string,
  userId: string,
  now: Date,
): Promise<void> {
  await db
    .insert(mutes)
    .values({ gameId, userId, mutedAt: now })
    .onConflictDoNothing();
}

export async function unmute(
  db: Reader,
  gameId: string,
  userId: string,
): Promise<void> {
  await db
    .delete(mutes)
    .where(and(eq(mutes.gameId, gameId), eq(mutes.userId, userId)));
}

// Forgetting

/** Somebody's asks and their switch go, to them and by them, in one room or in all of them. */
export async function forgetAsksOf(
  tx: DbTx,
  userId: string,
  gameId?: string,
): Promise<void> {
  await tx
    .delete(asks)
    .where(
      and(
        or(eq(asks.userId, userId), eq(asks.askedBy, userId)),
        gameId === undefined ? undefined : eq(asks.gameId, gameId),
      ),
    );
  await tx
    .delete(mutes)
    .where(
      and(
        eq(mutes.userId, userId),
        gameId === undefined ? undefined : eq(mutes.gameId, gameId),
      ),
    );
}

/**
 * Delete what nobody can use any more, a batch at a time: the switches of rooms whose puzzle is over, and the
 * asks that do not stand, which is `askStands` said in SQL. How many went.
 */
export async function dropSpentMutes(db: Db, limit: number): Promise<number> {
  const gone = await db.execute(sql`delete from ${mutes}
    where (game_id, user_id) in (
      select one.game_id, one.user_id from ${mutes} one
        join ${gameState} on ${gameState.gameId} = one.game_id
       where ${isOver} limit ${limit})`);
  return gone.rowCount ?? 0;
}

export async function dropSpentAsks(db: Db, limit: number): Promise<number> {
  const [game, person, asker] = [
    sql`one.game_id`,
    sql`one.user_id`,
    sql`one.asked_by`,
  ];
  const gone = await db.execute(sql`delete from ${asks}
    where (game_id, user_id, asked_by, clue_number, clue_direction) in (
      select one.game_id, one.user_id, one.asked_by, one.clue_number, one.clue_direction
        from ${asks} one
        left join ${gameState} on ${gameState.gameId} = one.game_id
       where ${isOver}
          or not ${hasSeat(game, asker)}
          or ${isBarred(game, person)}
          or not (${hasSeat(game, person)} or ${shareCrew(asker, person)})
       limit ${limit})`);
  return gone.rowCount ?? 0;
}
