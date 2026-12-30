// Invitations as rows, with what is true around each one now (design/crews/ARCHITECTURE.md section 3).
// Only what a person did is stored. That a puzzle is solved, that somebody came in by another door and
// that the crew has gone are read here, every time, and `invitationState` and its neighbours in
// packages/protocol say what they come to (vectors/crews/state.json).
//
// An invitation to a puzzle being made is a row of `crew_waits` until the puzzle lands, and then a row of
// `crew_invitations` with the same id. It only ever goes that way, so whoever reads both without the crew's
// lock reads `crew_waits` first: one that lands between the two is then seen twice and never missed.
import { and, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { schema } from "@crossy/db";
import { ASK_AGAIN_MS } from "@crossy/protocol";
import type { InvitationRow, PastInvitation } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { isOpenQuestion } from "./repository";
import type { Reader } from "./repository";
import { hasAskRunning } from "../slop/repository";

const {
  crewInvitations: invitations,
  crewMembers,
  crews,
  crewWaits: waits,
  gameDenylist,
  games,
  gameState,
  memberships,
  slopPeople,
  users,
} = schema;

/** One invitation, for its own person. `passedAt` is theirs and goes to nobody else. */
export interface Asked extends InvitationRow {
  readonly userId: string;
  readonly gameId: string | null;
  /** The waiting room of a puzzle being made. Null for the other two kinds, and once it is deleted. */
  readonly roomId: string | null;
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
const isIn = (
  table: typeof invitations | typeof waits,
  who: "userId" | "askedBy",
) => sql<boolean>`exists (select 1 from ${crewMembers}
    where ${crewMembers.crewId} = ${table.crewId} and ${crewMembers.userId} = ${table[who]})`;
const isWaiting = sql<boolean>`exists (select 1 from ${slopPeople}
  where ${slopPeople.roomId} = ${waits.roomId} and ${slopPeople.userId} = ${waits.userId})`;
/** A game is written with its ask's end, and takes the invitations with it, so one still here has none. */
const isNeverMade = sql<boolean>`not ${hasAskRunning(waits.roomId)}`;

/** The last of the crew's puzzles, started since they were asked, that a question's person came into. */
const lastPlayed = sql<
  string | null
>`case when ${invitations.gameId} is null then (
  select ${games.gameId} from ${games}
    join ${memberships} on ${memberships.gameId} = ${games.gameId} and ${memberships.userId} = ${invitations.userId}
   where ${games.crewId} = ${invitations.crewId} and ${games.createdAt} >= ${invitations.askedAt}
   order by ${games.createdAt} desc limit 1) end`;

interface Asker {
  readonly askerName: string | null;
  readonly askerAvatar: string | null;
  readonly askerInCrew: boolean;
}

/** What the two tables' rows have in common, and who asked. */
function askedFrom(
  row: Omit<typeof waits.$inferSelect, "roomId">,
  { askerName, askerAvatar, askerInCrew }: Asker,
) {
  // A deleted account keeps its row with the name and the picture taken off (DESIGN.md section 8), and has
  // left every crew. Nothing else marks it.
  const gone = !askerInCrew && askerName === null && askerAvatar === null;
  return {
    id: row.invitationId,
    crewId: row.crewId,
    userId: row.userId,
    askedBy: gone ? null : row.askedBy,
    asker: gone
      ? null
      : { userId: row.askedBy, name: askerName, inCrew: askerInCrew },
    askedAt: row.askedAt.toISOString(),
    asideAt: iso(row.asideAt),
    passedAt: iso(row.passedAt),
    joinedAt: iso(row.joinedAt),
    endedAt: iso(row.endedAt),
  };
}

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
      inCrew: isIn(invitations, "userId"),
      askerName: users.displayName,
      askerAvatar: users.avatar,
      askerInCrew: isIn(invitations, "askedBy"),
      lastPlayed,
    })
    .from(invitations)
    .innerJoin(crews, eq(crews.crewId, invitations.crewId))
    .innerJoin(users, eq(users.userId, invitations.askedBy))
    .leftJoin(gameState, eq(gameState.gameId, invitations.gameId))
    .where(where);
  return rows.map(({ row, ...now }): Asked => ({
    ...askedFrom(row, now),
    kind: row.gameId === null ? "crew" : "puzzle",
    gameId: row.gameId,
    roomId: null,
    fromGameId: now.lastPlayed ?? row.fromGameId,
    slot: row.slot,
    crewName: now.crewName,
    toldAt: iso(row.toldAt),
    in: row.gameId === null ? now.inCrew : now.seat,
    barred: now.barred,
    completedAt: iso(now.completedAt),
    abandonedAt: iso(now.abandonedAt),
    crewEndedAt: iso(now.crewEndedAt),
  }));
}

async function readWaits(
  db: Reader,
  where: SQL | undefined,
): Promise<readonly Asked[]> {
  const rows = await db
    .select({
      row: waits,
      crewName: crews.name,
      crewEndedAt: crews.endedAt,
      in: isWaiting,
      neverMade: isNeverMade,
      askerName: users.displayName,
      askerAvatar: users.avatar,
      askerInCrew: isIn(waits, "askedBy"),
    })
    .from(waits)
    .innerJoin(crews, eq(crews.crewId, waits.crewId))
    .innerJoin(users, eq(users.userId, waits.askedBy))
    .where(where);
  return rows.map(({ row, ...now }): Asked => ({
    ...askedFrom(row, now),
    kind: "wait",
    gameId: null,
    roomId: row.roomId,
    fromGameId: row.fromGameId,
    slot: null,
    crewName: now.crewName,
    in: now.in,
    neverMade: now.neverMade,
    crewEndedAt: iso(now.crewEndedAt),
  }));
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
export async function invitationsOf(
  db: Reader,
  userId: string,
  now: Date,
): Promise<readonly Asked[]> {
  const waiting = await readWaits(
    db,
    and(
      eq(waits.userId, userId),
      isNull(waits.joinedAt),
      isNull(waits.endedAt),
      isNotNull(waits.roomId),
    ),
  );
  const rest = await read(
    db,
    or(
      and(eq(invitations.userId, userId), isStillOpen),
      and(eq(invitations.userId, userId), askedLately(now)),
    ),
  );
  const landed = new Set(rest.map((row) => row.id));
  return [...rest, ...waiting.filter((row) => !landed.has(row.id))];
}

/** One invitation of a person's own, or null for one that is not theirs or not there. */
export async function invitationOf(
  db: Reader,
  invitationId: string,
  userId: string,
): Promise<Asked | null> {
  const [waiting] = await readWaits(
    db,
    and(eq(waits.invitationId, invitationId), eq(waits.userId, userId)),
  );
  if (waiting !== undefined) return waiting;
  const [one] = await read(
    db,
    and(
      eq(invitations.invitationId, invitationId),
      eq(invitations.userId, userId),
    ),
  );
  return one ?? null;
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

/**
 * This crew's puzzles each of these people was asked to since a time of their own, those being made and
 * those that never were among them. The crew is held.
 */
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
      // Taken out of the crew before they came. It went by nobody, as one that was never made did not.
      neverMade: sql<boolean>`(${invitations.endedAt} is not null)`,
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
  const waiting = await db
    .select({
      userId: waits.userId,
      askedAt: waits.askedAt,
      passedAt: waits.passedAt,
      joined: sql<boolean>`(${waits.joinedAt} is not null or ${isWaiting})`,
      neverMade: isNeverMade,
    })
    .from(waits)
    .where(
      and(
        eq(waits.crewId, crewId),
        or(
          ...people.map((person) =>
            and(
              eq(waits.userId, person.userId),
              sql`${waits.askedAt} >= ${person.since}`,
            ),
          ),
        ),
      ),
    );
  for (const { userId, askedAt, passedAt, ...row } of [...rows, ...waiting])
    past.get(userId)!.push({
      ...row,
      askedAt: askedAt.toISOString(),
      passedAt: iso(passedAt),
    });
  return past;
}

interface AskedTo {
  readonly crewId: string;
  readonly gameId: string;
  readonly askedBy: string;
}
interface Invited {
  readonly userId: string;
  readonly fromGameId: string | null;
}

/**
 * Give people the invitation to this puzzle that ended when it was taken out of a crew, for the crew that
 * has it now. What they did with it stands. Answers whose were given back; somebody who has come in since
 * their invitation is not among them.
 */
export async function giveBack(
  tx: DbTx,
  { gameId, ...puzzle }: AskedTo,
  people: readonly Invited[],
  now: Date,
): Promise<ReadonlySet<string>> {
  const back = new Set<string>();
  for (const { userId, fromGameId } of people) {
    const given = await tx
      .update(invitations)
      .set({ ...puzzle, fromGameId, askedAt: now, endedAt: null })
      .where(
        and(
          eq(invitations.gameId, gameId),
          eq(invitations.userId, userId),
          isNull(invitations.joinedAt),
          isNotNull(invitations.endedAt),
        ),
      );
    if (given.rowCount === 1) back.add(userId);
  }
  return back;
}

/** Ask people to a crew's puzzle, each once. Answers each invitation it wrote with its person. */
export async function addInvitations(
  tx: DbTx,
  puzzle: AskedTo,
  people: readonly Invited[],
  now: Date,
): Promise<readonly { readonly id: string; readonly userId: string }[]> {
  if (people.length === 0) return [];
  return tx
    .insert(invitations)
    .values(people.map((person) => ({ ...puzzle, ...person, askedAt: now })))
    .onConflictDoNothing({ target: [invitations.gameId, invitations.userId] })
    .returning({ id: invitations.invitationId, userId: invitations.userId });
}

/** Write down what a person did about one invitation, wherever it is. The crew is held. */
export async function mark(
  tx: DbTx,
  { id, kind }: Pick<Asked, "id" | "kind">,
  set: Partial<
    Pick<typeof waits.$inferInsert, "asideAt" | "passedAt" | "joinedAt">
  >,
): Promise<void> {
  if (kind === "wait")
    await tx.update(waits).set(set).where(eq(waits.invitationId, id));
  else
    await tx
      .update(invitations)
      .set(set)
      .where(eq(invitations.invitationId, id));
}

/** Home has said that it is over. Nothing is ever said of a puzzle that was never made. */
export async function markTold(
  tx: DbTx,
  invitationId: string,
  now: Date,
): Promise<void> {
  await tx
    .update(invitations)
    .set({ toldAt: now })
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

/** An invitation that is still its person's to answer. */
export interface Open extends Pick<Asked, "id" | "kind"> {
  readonly passed: boolean;
}

/** The invitation a person has to one puzzle, if it is still theirs to answer. */
export async function openPuzzle(
  tx: DbTx,
  gameId: string,
  userId: string,
): Promise<Open | null> {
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
    : { id: row.id, kind: "puzzle", passed: row.passedAt !== null };
}

/** The same for a puzzle being made. */
export async function openWait(
  tx: DbTx,
  roomId: string,
  userId: string,
): Promise<Open | null> {
  const [row] = await tx
    .select({ id: waits.invitationId, passedAt: waits.passedAt })
    .from(waits)
    .where(
      and(
        eq(waits.roomId, roomId),
        eq(waits.userId, userId),
        isNull(waits.joinedAt),
        isNull(waits.endedAt),
      ),
    );
  return row === undefined
    ? null
    : { id: row.id, kind: "wait", passed: row.passedAt !== null };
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
