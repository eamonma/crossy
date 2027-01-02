// Postgres write adapter (DESIGN.md §4 adapters, §6 write-behind, §9 single-writer).
// The session service is the single writer for game_state, cell_events, cell_hands, check_events,
// check_vote_events, reaction_events and room_stays (INV-7). Reaction records and stays are
// written apart from the rest, each in a statement of its own (D34, D41). Every flush is ONE
// transaction: append the buffered cellSet events to the append-only cell_events log, the buffered checks to the append-only check_events log
// (D27), and upsert the game_state snapshot together, so the restored snapshot-plus-log
// pair is always internally consistent (INV-5). Both logs are append-only by grant
// (INSERT + SELECT only), so this file never issues an UPDATE or DELETE against them;
// game_state is a full-DML upsert.
//
// participantCount (PROTOCOL.md §4) is authoritative here, not from actor memory: it is
// DISTINCT user_id over cell_events, computed inside the terminal flush transaction after
// the completing events are appended, so it survives passivation and counts every writer.

import { randomUUID } from "node:crypto";
import type { CellSet } from "@crossy/engine";
import type { Stats } from "@crossy/protocol";
import type { Pool, PoolClient } from "pg";
import { giveBack, isStillHeld } from "./holds";
import type { Stay } from "./stays/recorder";

/**
 * One actor as the writer of its game (INV-7). Every save leaves `id` in the stored row, so the row says who
 * saved it last, and a save passes only when the row is as this writer left it or, until it has saved, as it
 * found it. Anything else is another writer's.
 *
 * A writer that holds its game (holds.ts) also proves with every save that it still does, so one whose game
 * was taken is refused before whoever took it has saved anything.
 *
 * The id is what tells a save that is tried again from another writer. When the answer to a save is lost,
 * the row is either as it was before or has this id, and both pass. Nobody else has the id, while two
 * processes can easily reach the same `seq`, and even with the same command, sent again to the second.
 */
export interface Writer {
  readonly id: string;
  /** The row the game was loaded from, or null when it had none. */
  readonly found: SavedRow | null;
  /** Whether it took its game before it loaded it. */
  readonly holds: boolean;
}

/** Which save a stored row is from: where the game had got to, and who saved it. */
export interface SavedRow {
  readonly lastSeq: number;
  /** Null on a row from before writers left their id. */
  readonly savedBy: string | null;
}

/** A writer for a game that was loaded from this row and that nobody took first. */
export function newWriter(found: SavedRow | null): Writer {
  return { id: randomUUID(), found, holds: false };
}

/**
 * A save that was refused because another process has the game: it has taken it, or saved it since this one
 * loaded it, or ended it (INV-7, INV-4). Nothing of the save is stored (INV-5), and no later one of this writer can pass.
 */
export class AnotherWriterError extends Error {
  constructor(readonly gameId: string) {
    super(
      `a save of game ${gameId} was refused: another process has the game (INV-7)`,
    );
    this.name = "AnotherWriterError";
  }
}

/**
 * The open check vote as the board snapshot persists it (DESIGN.md §9, D32). It carries the engine
 * `CheckVote` fields (so a rehydrated actor resumes the same vote, `commandId` included, and a
 * passing close after rehydrate still attributes `puzzleChecked`) plus the session-owned `expiresAt`
 * (the engine models no clock, INV-9), so the timer re-arms for the remaining time or the vote
 * closes EXPIRED on crash rehydrate. Server-side only; the wire §4 object drops `commandId` and
 * derives `needed` (adapt.ts checkVoteToWire). INV-6: no cell values or answers.
 */
export interface PersistedCheckVote {
  readonly openedSeq: number;
  readonly by: string;
  readonly commandId: string;
  readonly electorate: readonly string[];
  readonly approvals: readonly string[];
  readonly rejections: readonly string[];
  readonly expiresAt: string;
}

/**
 * One cell as it is stored. A pencilled letter adds `p: true` (D33); a board flushed before pencil has
 * none and reads as ink. A handwritten one adds the `seq` of its write, the key of its hand in
 * `cell_hands` (D54): the hand itself is never here, and the `seq` is never on the wire.
 */
export interface StoredCell {
  readonly v: string | null;
  readonly by: string | null;
  readonly p?: true;
  readonly handSeq?: number;
}

/**
 * The board jsonb the snapshot persists (PROTOCOL.md §4 facts, DESIGN.md §9): the per-cell
 * array plus the standing room-check marks, the permanent count, and the open check vote (D32), so
 * all of it survives passivation with the board it describes (D27, D32). hydrate.ts reads this
 * shape back, and still accepts the pre-check bare cell array a legacy row holds and a pre-vote
 * object with no `checkVote` (expand/contract: the reader widened before any writer produced the
 * new shape).
 */
export interface BoardSnapshot {
  /** Full per-cell array, length rows*cols; black/never-written cells are {v:null,by:null}. */
  readonly cells: readonly StoredCell[];
  /** The standing marks, ascending; `[]` when none stand (PROTOCOL.md §4, §10). */
  readonly checkedWrongCells: readonly number[];
  /** Total accepted checks, permanent and never reset (PROTOCOL.md §10). */
  readonly checkCount: number;
  /** The open vote, or `null` when none (D32). Absent on a pre-vote row (expand/contract). */
  readonly checkVote?: PersistedCheckVote | null;
}

/**
 * One accepted room check awaiting its check_events row (DESIGN.md §9, D27). `userId` is the
 * acting member the actor retains SERVER-SIDE only: it never rides the wire event (PROTOCOL.md
 * §6 neutrality), it lands solely in the append-only log for future scoring.
 */
export interface CheckEventRow {
  readonly seq: number;
  readonly userId: string;
  readonly at: string;
}

/**
 * One vote lifecycle event awaiting its check_vote_events row (DESIGN.md §9, D32). Buffered and
 * flushed exactly like a `CheckEventRow`, in the same transaction as the snapshot that carries the
 * vote state (INV-5). `kind` is `opened`, `cast`, or `closed`; `userId` is the proposer on `opened`,
 * the voter on `cast`, and null on `closed`; `approve` is the ballot on `cast`; `voteSeq` is the
 * opening event's seq (the vote's identity); `electorate` is the frozen array on `opened`; `outcome`
 * and `reason` are set on `closed`. Every field but the wire event's server-only companions matches
 * the row shape §9 names. INV-6: no cell values or answers.
 */
export interface VoteEventRow {
  readonly seq: number;
  readonly kind: "opened" | "cast" | "closed";
  readonly userId: string | null;
  readonly approve: boolean | null;
  readonly voteSeq: number;
  readonly electorate: readonly string[] | null;
  readonly outcome: string | null;
  readonly reason: string | null;
  readonly at: string;
}

/**
 * One closed reaction record awaiting its reaction_events row (PROTOCOL.md §9, DESIGN.md D34): the
 * recorder's record with `at` as an ISO timestamp. Not an event: it has no `seq`, and `afterSeq`
 * only anchors it. INV-6: no letter.
 */
export interface ReactionRecordRow {
  readonly userId: string;
  readonly emoji: string;
  readonly cell: number;
  readonly count: number;
  readonly afterSeq: number;
  readonly at: string;
}

/** The game_state row this flush upserts (DESIGN.md §9). Column shapes match hydrate.ts. */
export interface StateSnapshot {
  readonly status: "ongoing" | "completed" | "abandoned";
  readonly board: BoardSnapshot;
  readonly lastSeq: number;
  readonly firstFillAt: string | null;
  readonly completedAt: string | null;
  readonly abandonedAt: string | null;
  /** null for an ongoing game; the completion stats for a terminal one. */
  readonly stats: Record<string, unknown> | null;
  readonly recentCommandIds: readonly string[];
}

/** Append buffered cellSets to the immutable log. INSERT only (§9): never UPDATE/DELETE. */
async function insertEvents(
  client: PoolClient,
  gameId: string,
  events: readonly CellSet[],
): Promise<void> {
  for (const event of events) {
    // ON CONFLICT DO NOTHING is for a save tried again after its answer was lost, whose rows are
    // there already. They are never another writer's: `upsertSnapshot` refuses the whole save then.
    // It is still an INSERT (no UPDATE privilege needed), so cell_events stays append-only.
    await client.query(
      `insert into cell_events (game_id, seq, cell, user_id, value, pencil, at)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (game_id, seq) do nothing`,
      [
        gameId,
        event.seq,
        event.cell,
        event.by,
        event.value,
        // Ink and every clear are false; only a pencil write carries the flag (D33).
        event.pencil === true,
        event.at,
      ],
    );
  }
}

/**
 * Write the hands of those events (D54), in one statement, and none when they were all typed. Not of
 * somebody whose account is gone (`users.deleted_at`), whose socket can still be open.
 */
async function insertHands(
  client: PoolClient,
  gameId: string,
  events: readonly CellSet[],
): Promise<void> {
  const written = events.filter((event) => event.hand !== undefined);
  if (written.length === 0) return;
  await client.query(
    `insert into cell_hands (game_id, seq, user_id, hand)
     select $1, w.seq, w.user_id, w.hand
       from unnest($2::bigint[], $3::uuid[], $4::text[]) as w (seq, user_id, hand)
      where not exists (
        select from users u
         where u.user_id = w.user_id and u.deleted_at is not null)
     on conflict (game_id, seq) do nothing`,
    [
      gameId,
      written.map((event) => event.seq),
      written.map((event) => event.by),
      written.map((event) => event.hand),
    ],
  );
}

/**
 * Delete the hands of everybody whose account is gone (DESIGN.md §8; D54), which `users.deleted_at` says.
 *
 * Two steps, so that both go by an index. As one statement the planner reads the whole table, every time,
 * to find that there is nobody: it guesses that each of them wrote as much as anyone.
 */
export async function eraseHands(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ user_id: string }>(FIND_GONE);
  if (rows.length === 0) return;
  await pool.query(ERASE_HANDS, [rows.map((row) => row.user_id)]);
}
/** Everybody gone who has left a hand: one look at the index on `user_id` for each. */
export const FIND_GONE = `select u.user_id
   from users u
  cross join lateral (
    select from cell_hands h where h.user_id = u.user_id limit 1) as one
  where u.deleted_at is not null`;
export const ERASE_HANDS =
  "delete from cell_hands where user_id = any($1::uuid[])";

/** Append buffered room checks to the immutable check_events log (D27). INSERT only (§9). */
async function insertCheckEvents(
  client: PoolClient,
  gameId: string,
  checks: readonly CheckEventRow[],
): Promise<void> {
  for (const check of checks) {
    // Same retry guard as cell_events: ON CONFLICT DO NOTHING is still an INSERT, so the
    // log stays append-only at the grant layer.
    await client.query(
      `insert into check_events (game_id, seq, user_id, at)
       values ($1, $2, $3, $4)
       on conflict (game_id, seq) do nothing`,
      [gameId, check.seq, check.userId, check.at],
    );
  }
}

/** Append buffered vote events to the immutable check_vote_events log (D32). INSERT only (§9). */
async function insertVoteEvents(
  client: PoolClient,
  gameId: string,
  voteEvents: readonly VoteEventRow[],
): Promise<void> {
  for (const row of voteEvents) {
    // Same retry guard as cell_events / check_events: ON CONFLICT DO NOTHING is still an INSERT,
    // so the log stays append-only at the grant layer.
    await client.query(
      `insert into check_vote_events
         (game_id, seq, kind, user_id, approve, vote_seq, electorate, outcome, reason, at)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
       on conflict (game_id, seq) do nothing`,
      [
        gameId,
        row.seq,
        row.kind,
        row.userId,
        row.approve,
        row.voteSeq,
        row.electorate === null ? null : JSON.stringify(row.electorate),
        row.outcome,
        row.reason,
        row.at,
      ],
    );
  }
}

/**
 * Upsert the board snapshot, or refuse the save (`AnotherWriterError`). game_state is full DML for the
 * session role (§9). The DO UPDATE applies only to a row that this writer saved last or found (`Writer`),
 * and that is not over: a terminal row is final (INV-4), so only the same ending may be written over it,
 * which a save tried again does. An insert and an update both report one row, so none is a refusal.
 *
 * Letters, checks and votes are in three tables and share one count, so their rows cannot show that two
 * writers took one `seq`. This row can, and it takes one save at a time: a second waits here for the first
 * to commit and is then judged by what that one left.
 */
async function upsertSnapshot(
  client: PoolClient,
  writer: Writer,
  gameId: string,
  snap: StateSnapshot,
): Promise<void> {
  const result = await client.query(
    `insert into game_state
       (game_id, status, board, last_seq, first_fill_at,
        completed_at, abandoned_at, stats, recent_command_ids)
     values ($1, $2, $3::jsonb, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
     on conflict (game_id) do update set
       status = excluded.status,
       board = excluded.board,
       last_seq = excluded.last_seq,
       first_fill_at = excluded.first_fill_at,
       completed_at = excluded.completed_at,
       abandoned_at = excluded.abandoned_at,
       stats = excluded.stats,
       recent_command_ids = excluded.recent_command_ids
     where (game_state.status = 'ongoing' or excluded.status = game_state.status)
       and (game_state.board->>'savedBy' = $10
            or (game_state.last_seq = $11
                and game_state.board->>'savedBy' is not distinct from $12))`,
    [
      gameId,
      snap.status,
      JSON.stringify({ ...snap.board, savedBy: writer.id }),
      snap.lastSeq,
      snap.firstFillAt,
      snap.completedAt,
      snap.abandonedAt,
      JSON.stringify(snap.stats ?? {}),
      JSON.stringify(snap.recentCommandIds),
      writer.id,
      writer.found?.lastSeq ?? null,
      writer.found?.savedBy ?? null,
    ],
  );
  if (result.rowCount === 0) {
    throw new AnotherWriterError(gameId);
  }
}

/** DISTINCT writers over cell_events: the authoritative participantCount (PROTOCOL.md §4). */
export async function countDistinctWriters(
  client: PoolClient,
  gameId: string,
): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    "select count(distinct user_id)::text as n from cell_events where game_id = $1",
    [gameId],
  );
  return Number(rows[0]?.n ?? "0");
}

/**
 * The game's cell-event timestamps as epoch ms, in the actor's write order (seq). Read inside
 * the terminal flush transaction after the final append, so the list is the whole log the
 * sittings stats describe (PROTOCOL.md §4, D29). Like `participantCount`, this is authoritative
 * over cell_events rather than actor memory, which is lost on passivation. One narrow column
 * over the `(game_id, seq)` primary key, an index range scan.
 */
export async function selectEventTimesAsc(
  client: PoolClient,
  gameId: string,
): Promise<number[]> {
  const { rows } = await client.query<{ at: Date | string }>(
    "select at from cell_events where game_id = $1 order by seq asc",
    [gameId],
  );
  return rows.map((r) => new Date(r.at).getTime());
}

/**
 * Run `fn` inside one transaction on a dedicated client, if this writer still has its game; rollback and
 * rethrow on error.
 */
async function inTransaction<T>(
  pool: Pool,
  writer: Writer,
  gameId: string,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    if (writer.holds && !(await isStillHeld(client, gameId, writer.id)))
      throw new AnotherWriterError(gameId);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      // The connection is being discarded; a failed rollback changes nothing durable.
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Write-behind flush (DESIGN.md §6): the buffered events and the snapshot land in ONE
 * transaction. A fault anywhere rolls back both, so neither the events nor the snapshot
 * are ever half-written (INV-5). Called on the ~25-event / ~5-second thresholds, on
 * transition to idle, and on drain (SIGTERM).
 */
export async function flushToPostgres(
  pool: Pool,
  writer: Writer,
  gameId: string,
  events: readonly CellSet[],
  checks: readonly CheckEventRow[],
  voteEvents: readonly VoteEventRow[],
  snap: StateSnapshot,
): Promise<void> {
  await inTransaction(pool, writer, gameId, async (client) => {
    await insertEvents(client, gameId, events);
    await insertHands(client, gameId, events);
    await insertCheckEvents(client, gameId, checks);
    await insertVoteEvents(client, gameId, voteEvents);
    await upsertSnapshot(client, writer, gameId, snap);
  });
}

/**
 * Terminal (completion) flush, synchronous before the broadcast (INV-3). The completing
 * cellSets are appended first, then participantCount is read DISTINCT over cell_events and
 * the event timestamps are read in seq order inside the same transaction (so both count the
 * completing writer's rows), then the snapshot is upserted with the stats. `buildSnapshot`
 * receives the authoritative participantCount and the full log's epoch-ms timestamps (the
 * sittings inputs, D29) and returns the snapshot to persist plus the stats to broadcast.
 */
export async function flushTerminalToPostgres(
  pool: Pool,
  writer: Writer,
  gameId: string,
  events: readonly CellSet[],
  checks: readonly CheckEventRow[],
  voteEvents: readonly VoteEventRow[],
  buildSnapshot: (
    participantCount: number,
    eventAtMs: readonly number[],
  ) => {
    snap: StateSnapshot;
    stats: Stats;
  },
): Promise<Stats> {
  return inTransaction(pool, writer, gameId, async (client) => {
    await insertEvents(client, gameId, events);
    await insertHands(client, gameId, events);
    await insertCheckEvents(client, gameId, checks);
    await insertVoteEvents(client, gameId, voteEvents);
    const participantCount = await countDistinctWriters(client, gameId);
    const eventAtMs = await selectEventTimesAsc(client, gameId);
    const { snap, stats } = buildSnapshot(participantCount, eventAtMs);
    await upsertSnapshot(client, writer, gameId, snap);
    return stats;
  });
}

/**
 * Append closed reaction records in one multi-row INSERT (DESIGN.md §9, D34), on its own, never
 * inside the letters' transaction: a reaction write that fails or waits can never delay or roll
 * back a flush of letters. INSERT only (append-only at the grant layer). `id` is the table's
 * identity. A single statement is atomic, so a failed write leaves nothing half-written; the
 * actor drops the batch rather than retrying it (best-effort, D24 as amended).
 */
export async function insertReactionRecords(
  pool: Pool,
  gameId: string,
  records: readonly ReactionRecordRow[],
): Promise<void> {
  if (records.length === 0) return;
  const values: unknown[] = [];
  const tuples = records.map((r, i) => {
    values.push(gameId, r.afterSeq, r.at, r.userId, r.emoji, r.cell, r.count);
    const params = Array.from({ length: 7 }, (_, j) => `$${i * 7 + j + 1}`);
    return `(${params.join(", ")})`;
  });
  await pool.query(
    `insert into reaction_events (game_id, after_seq, at, user_id, emoji, cell, count)
     values ${tuples.join(", ")}`,
    values,
  );
}

/**
 * Write stays (DESIGN.md §9, D41) in one statement of its own: a new one is inserted, and one already there
 * is told when its person was last seen and when they went. Repeating it changes nothing, so a write that
 * failed can be sent again, and one that has ended is never opened or moved. Only for people with a seat in
 * the room: with an account deleted or somebody removed, their stays went with the seat, and one still open
 * in memory must not bring any back.
 */
export async function upsertStays(
  pool: Pool,
  gameId: string,
  stays: readonly Stay[],
): Promise<void> {
  if (stays.length === 0) return;
  const iso = (ms: number): string => new Date(ms).toISOString();
  await pool.query(
    `insert into room_stays
       (game_id, user_id, came_at, seen_at, went_at, utc_offset_minutes)
     select $1::uuid, s.user_id, s.came_at, s.seen_at, s.went_at, s.utc_offset_minutes
       from unnest($2::uuid[], $3::timestamptz[], $4::timestamptz[], $5::timestamptz[], $6::smallint[])
              as s(user_id, came_at, seen_at, went_at, utc_offset_minutes)
      where exists (select 1 from memberships m
                     where m.game_id = $1::uuid and m.user_id = s.user_id)
     on conflict (game_id, user_id, came_at) do update
       set seen_at = excluded.seen_at, went_at = excluded.went_at
     where room_stays.went_at is null`,
    [
      gameId,
      stays.map((s) => s.userId),
      stays.map((s) => iso(s.cameAt)),
      stays.map((s) => iso(s.seenAt)),
      stays.map((s) => (s.wentAt === null ? null : iso(s.wentAt))),
      stays.map((s) => s.utcOffsetMinutes),
    ],
  );
}

/**
 * The actor's persistence port (DESIGN.md §4 application ring depends on a port, the
 * adapter binds it to Postgres). The actor holds this, never a `Pool`, so its flush logic
 * stays testable and IO stays at the boundary. Both flushes reject with `AnotherWriterError`
 * once another process has saved the game, and the actor is then over (INV-7).
 */
export interface GamePersistence {
  /**
   * Write-behind flush: buffered cellSets, buffered checks, buffered vote events (D32), and the
   * snapshot in one transaction, so every consumed seq stays accounted for with the snapshot that
   * carries its state (INV-5).
   */
  flush(
    gameId: string,
    events: readonly CellSet[],
    checks: readonly CheckEventRow[],
    voteEvents: readonly VoteEventRow[],
    snap: StateSnapshot,
  ): Promise<void>;
  /**
   * Terminal flush: append all three logs, read the authoritative participantCount and the log's
   * event timestamps (seq order, epoch ms; the sittings inputs, D29), upsert snapshot.
   */
  flushTerminal(
    gameId: string,
    events: readonly CellSet[],
    checks: readonly CheckEventRow[],
    voteEvents: readonly VoteEventRow[],
    buildSnapshot: (
      participantCount: number,
      eventAtMs: readonly number[],
    ) => {
      snap: StateSnapshot;
      stats: Stats;
    },
  ): Promise<Stats>;
  /**
   * The reaction lane (D34): append closed reaction records in their own write, apart from the
   * letters' transaction. Optional, so a port with no reaction log (a test, the simulation) records
   * nothing and the actor behaves as before.
   */
  writeReactions?(
    gameId: string,
    records: readonly ReactionRecordRow[],
  ): Promise<void>;
  /**
   * The stay lane (D41): write when people were in the room, apart from the letters' transaction.
   * Optional, so a port that keeps none leaves the actor as it was.
   */
  writeStays?(gameId: string, stays: readonly Stay[]): Promise<void>;
  /**
   * Give the game back once nothing more will be saved, and say whether it was given (holds.ts). It does not
   * reject. Optional, so a port whose game nobody took has nothing to give.
   */
  giveBack?(gameId: string): Promise<boolean>;
}

/** Bind the persistence port to a `pg` Pool (the crossy_session-role connection, §9), for one actor. */
export function createPgPersistence(
  pool: Pool,
  writer: Writer,
): GamePersistence {
  return {
    flush: (gameId, events, checks, voteEvents, snap) =>
      flushToPostgres(pool, writer, gameId, events, checks, voteEvents, snap),
    flushTerminal: (gameId, events, checks, voteEvents, build) =>
      flushTerminalToPostgres(
        pool,
        writer,
        gameId,
        events,
        checks,
        voteEvents,
        build,
      ),
    writeReactions: (gameId, records) =>
      insertReactionRecords(pool, gameId, records),
    writeStays: (gameId, stays) => upsertStays(pool, gameId, stays),
    ...(writer.holds && {
      giveBack: (gameId) => giveBack(pool, gameId, writer.id),
    }),
  };
}
