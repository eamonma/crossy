// Invitations as rows, with what is true around each one now (design/crews/ARCHITECTURE.md section 3).
// Only what a person did is stored. That a puzzle is solved, that somebody came in by another door and
// that the crew has gone are read here, every time, and `invitationState` and its neighbours in
// packages/protocol say what they come to (vectors/crews/state.json).
import { and, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { schema } from "@crossy/db";
import { ASK_AGAIN_MS } from "@crossy/protocol";
import type { InvitationRow, PastInvitation } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { isOpenQuestion } from "./repository";
import type { Reader } from "./repository";

const {
  crewInvitations: invitations,
  crewMembers,
  crews,
  gameDenylist,
  games,
  gameState,
  memberships,
  users,
} = schema;

/** One invitation, for its own person. `passedAt` is theirs and goes to nobody else. */
export interface Asked extends InvitationRow {
  readonly userId: string;
  readonly gameId: string | null;
  /** The finished room this follows: where they were asked, or the crew's puzzle they played since. */
  readonly fromGameId: string | null;
  readonly slot: number | null;
  readonly crewName: string | null;
  readonly asker: {
    readonly userId: string;
    readonly name: string | null;
    readonly inCrew: boolean;
  } | null;
}

const iso = (time: Date | null): string | null => time?.toISOString() ?? null;

const hasSeat = sql<boolean>`exists (select 1 from ${memberships}
  where ${memberships.gameId} = ${invitations.gameId} and ${memberships.userId} = ${invitations.userId})`;
const isBarred = sql<boolean>`exists (select 1 from ${gameDenylist}
  where ${gameDenylist.gameId} = ${invitations.gameId} and ${gameDenylist.userId} = ${invitations.userId})`;
const isIn = (userId: typeof invitations.userId | typeof invitations.askedBy) =>
  sql<boolean>`exists (select 1 from ${crewMembers}
    where ${crewMembers.crewId} = ${invitations.crewId} and ${crewMembers.userId} = ${userId})`;

/** The last of the crew's puzzles, started since they were asked, that a question's person came into. */
const lastPlayed = sql<
  string | null
>`case when ${invitations.gameId} is null then (
  select ${games.gameId} from ${games}
    join ${memberships} on ${memberships.gameId} = ${games.gameId} and ${memberships.userId} = ${invitations.userId}
   where ${games.crewId} = ${invitations.crewId} and ${games.createdAt} >= ${invitations.askedAt}
   order by ${games.createdAt} desc limit 1) end`;

async function read(
  db: Reader,
  where: SQL | undefined,
): Promise<readonly Asked[]> {
  const rows = await db
    .select({
      row: invitations,
      crewName: crews.name,
      crewEndedAt: crews.endedAt,
      completedAt: gameState.completedAt,
      abandonedAt: gameState.abandonedAt,
      seat: hasSeat,
      barred: isBarred,
      inCrew: isIn(invitations.userId),
      askerName: users.displayName,
      askerAvatar: users.avatar,
      askerInCrew: isIn(invitations.askedBy),
      lastPlayed,
    })
    .from(invitations)
    .innerJoin(crews, eq(crews.crewId, invitations.crewId))
    .innerJoin(users, eq(users.userId, invitations.askedBy))
    .leftJoin(gameState, eq(gameState.gameId, invitations.gameId))
    .where(where);
  return rows.map(({ row, ...now }): Asked => {
    // A deleted account keeps its row with the name and the picture taken off (DESIGN.md section 8),
    // and has left every crew. Nothing else marks it.
    const gone =
      !now.askerInCrew && now.askerName === null && now.askerAvatar === null;
    return {
      id: row.invitationId,
      kind: row.gameId === null ? "crew" : "puzzle",
      crewId: row.crewId,
      userId: row.userId,
      gameId: row.gameId,
      fromGameId: now.lastPlayed ?? row.fromGameId,
      slot: row.slot,
      crewName: now.crewName,
      askedBy: gone ? null : row.askedBy,
      asker: gone
        ? null
        : {
            userId: row.askedBy,
            name: now.askerName,
            inCrew: now.askerInCrew,
          },
      askedAt: row.askedAt.toISOString(),
      asideAt: iso(row.asideAt),
      passedAt: iso(row.passedAt),
      joinedAt: iso(row.joinedAt),
      toldAt: iso(row.toldAt),
      endedAt: iso(row.endedAt),
      in: row.gameId === null ? now.inCrew : now.seat,
      barred: now.barred,
      completedAt: iso(now.completedAt),
      abandonedAt: iso(now.abandonedAt),
      crewEndedAt: iso(now.crewEndedAt),
    };
  });
}

const isStillOpen = and(
  isNull(invitations.joinedAt),
  isNull(invitations.endedAt),
  isNull(invitations.toldAt),
);

/** Questions asked long enough ago no longer hold back the next one from the same person. */
const askedLately = (now: Date) =>
  and(
    isNull(invitations.gameId),
    gt(invitations.askedAt, new Date(now.getTime() - ASK_AGAIN_MS)),
  );

/**
 * What one person's list is worked out from: everything not finished with, and every question they were
 * asked lately, whatever became of it. The two halves each have an index.
 */
export const invitationsOf = (
  db: Reader,
  userId: string,
  now: Date,
): Promise<readonly Asked[]> =>
  read(
    db,
    or(
      and(eq(invitations.userId, userId), isStillOpen),
      and(eq(invitations.userId, userId), askedLately(now)),
    ),
  );

/** One invitation of a person's own, or null for one that is not theirs or not there. */
export async function invitationOf(
  db: Reader,
  invitationId: string,
  userId: string,
): Promise<Asked | null> {
  const rows = await read(
    db,
    and(
      eq(invitations.invitationId, invitationId),
      eq(invitations.userId, userId),
    ),
  );
  return rows[0] ?? null;
}

/** The questions a crew still has open. */
export const openQuestions = (
  db: Reader,
  crewId: string,
): Promise<readonly Asked[]> =>
  read(db, and(eq(invitations.crewId, crewId), isOpenQuestion));

/** Every question these people were asked lately, by any crew. */
export async function questionsLately(
  db: Reader,
  userIds: readonly string[],
  now: Date,
): Promise<readonly Asked[]> {
  return userIds.length === 0
    ? []
    : read(
        db,
        and(inArray(invitations.userId, [...userIds]), askedLately(now)),
      );
}

/** This crew's puzzles each of these people was asked to since a time of their own. */
export async function askedSince(
  db: Reader,
  crewId: string,
  people: readonly { readonly userId: string; readonly since: string }[],
): Promise<ReadonlyMap<string, readonly PastInvitation[]>> {
  const past = new Map<string, PastInvitation[]>(
    people.map((person) => [person.userId, []]),
  );
  if (people.length === 0) return past;
  const rows = await db
    .select({
      userId: invitations.userId,
      askedAt: invitations.askedAt,
      passedAt: invitations.passedAt,
      // By any door. Only somebody who had come in can have been put out of the room by its host.
      joined: sql<boolean>`(${invitations.joinedAt} is not null or ${hasSeat} or ${isBarred})`,
    })
    .from(invitations)
    .where(
      and(
        eq(invitations.crewId, crewId),
        isNotNull(invitations.gameId),
        or(
          ...people.map((person) =>
            and(
              eq(invitations.userId, person.userId),
              sql`${invitations.askedAt} >= ${person.since}`,
            ),
          ),
        ),
      ),
    );
  for (const row of rows)
    past.get(row.userId)!.push({
      askedAt: row.askedAt.toISOString(),
      passedAt: iso(row.passedAt),
      joined: row.joined,
    });
  return past;
}

/** Ask people to a crew's puzzle. Answers each invitation with its person. */
export async function addInvitations(
  tx: DbTx,
  puzzle: {
    readonly crewId: string;
    readonly gameId: string;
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
    .insert(invitations)
    .values(people.map((person) => ({ ...puzzle, ...person, askedAt: now })))
    .returning({ id: invitations.invitationId, userId: invitations.userId });
}

/** Write down what a person did about one invitation. */
export async function mark(
  tx: DbTx,
  invitationId: string,
  set: Partial<
    Pick<
      typeof invitations.$inferInsert,
      "asideAt" | "passedAt" | "joinedAt" | "toldAt"
    >
  >,
): Promise<void> {
  await tx
    .update(invitations)
    .set(set)
    .where(eq(invitations.invitationId, invitationId));
}

/** Press Not now, or take it back, on a crew's open question to a person. The first press stands. */
export async function markQuestionPassed(
  tx: DbTx,
  crewId: string,
  userId: string,
  passedAt: Date | null,
): Promise<void> {
  await tx
    .update(invitations)
    .set({ passedAt })
    .where(
      and(
        eq(invitations.crewId, crewId),
        eq(invitations.userId, userId),
        isOpenQuestion,
        passedAt === null ? undefined : isNull(invitations.passedAt),
      ),
    );
}

/** The invitation a person has to one puzzle, if it is still theirs to answer. */
export async function openPuzzle(
  tx: DbTx,
  gameId: string,
  userId: string,
): Promise<{ readonly id: string; readonly passed: boolean } | null> {
  const rows = await tx
    .select({
      id: invitations.invitationId,
      passedAt: invitations.passedAt,
    })
    .from(invitations)
    .where(
      and(
        eq(invitations.gameId, gameId),
        eq(invitations.userId, userId),
        isNull(invitations.joinedAt),
        isNull(invitations.endedAt),
      ),
    );
  const row = rows[0];
  return row === undefined
    ? null
    : { id: row.id, passed: row.passedAt !== null };
}

/**
 * Mark as said the invitations that have nothing left to say, so the index that every open app's
 * question reads holds only what may still be listed: a puzzle that is over, or whose crew has gone,
 * after Not now, and a question thirty days after it. How many were marked.
 */
export async function markSaid(
  db: Db,
  passedBefore: Date,
  now: Date,
  limit: number,
): Promise<number> {
  const some = db
    .select({ id: invitations.invitationId })
    .from(invitations)
    .innerJoin(crews, eq(crews.crewId, invitations.crewId))
    .leftJoin(gameState, eq(gameState.gameId, invitations.gameId))
    .where(
      and(
        isStillOpen,
        isNotNull(invitations.passedAt),
        or(
          isNotNull(gameState.completedAt),
          isNotNull(gameState.abandonedAt),
          isNotNull(crews.endedAt),
          and(
            isNull(invitations.gameId),
            sql`${invitations.passedAt} <= ${passedBefore}`,
          ),
        ),
      ),
    )
    .limit(limit);
  const said = await db
    .update(invitations)
    .set({ toldAt: now })
    .where(inArray(invitations.invitationId, some));
  return said.rowCount ?? 0;
}
