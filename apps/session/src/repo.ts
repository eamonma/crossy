// Postgres read adapter (DESIGN.md §4 adapters, §9 read-coupling). The session service
// owns writes to game_state and cell_events, but this slice only reads: the puzzle
// snapshot and game_state for hydration, and memberships, the denylist, and
// users.display_name plus users.avatar for the handshake and the participant payload, and
// users.deleted_at for the hand sweep
// (INV-8: it verifies membership, never mutates it). Writes are the write-behind flush in
// Wave 2.2. Reads go through the least-privilege crossy_session role in production (the
// migrations' column grants limit users to those three); the queries here stay
// within that grant. users.avatar holds a resolved URL, never an email (the API's auth port
// hashed it), so reading it exposes no email to the session (INV-6 spirit).

import type { Pool } from "pg";
import type { Role } from "@crossy/protocol";
import type { GameStateRow, PuzzleSnapshot, StoredBoard } from "./hydrate";
import type { SeatFacts } from "./party/seat";
import type { RecordedCounts } from "./reactions/recorder";

/** A member of a game, for the participant payload (PROTOCOL.md §4). */
export interface MemberRow {
  readonly userId: string;
  readonly displayName: string | null;
  /** The resolved avatar URL, or null (PROTOCOL.md §4). Opaque; never an email (INV-6 spirit). */
  readonly avatarUrl: string | null;
  readonly role: Role;
  /** ISO-8601 join instant, feeding the room-aware color assignment's join order (D28). The
   * uniform format keeps ASCII order equal to time order (INV-1). */
  readonly joinedAt: string;
  /** The colour the room keeps for them (`memberships.slot`, PROTOCOL.md §12g; D40), a roster slot. Null
   * for a seat from before slots were kept, which the assignment colours by its rule. */
  readonly slot: number | null;
}

/** A room's members, and the colours its crew was given before anyone came in. */
export interface RoomMembers {
  readonly members: readonly MemberRow[];
  /** `games.crew_slots`, user id to roster slot (PROTOCOL.md §12d; D37), people still on their way
   * included; empty for a room of no crew. The room-aware colour assignment claims these first. */
  readonly crewSlots: Readonly<Record<string, number>>;
}

/** int8 (bigint) columns arrive from pg as strings; make them numbers. */
function toNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value);
}

/** timestamptz arrives as a Date; normalize to the ISO string the wire uses (PROTOCOL.md §3). */
function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/** Read `games.puzzle_snapshot`; `null` when the game does not exist (GAME_NOT_FOUND). */
export async function loadPuzzleSnapshot(
  pool: Pool,
  gameId: string,
): Promise<PuzzleSnapshot | null> {
  const { rows } = await pool.query<{ puzzle_snapshot: PuzzleSnapshot }>(
    "select puzzle_snapshot from games where game_id = $1",
    [gameId],
  );
  return rows[0]?.puzzle_snapshot ?? null;
}

/**
 * Read the game row the actor hydrates from: the puzzle snapshot plus the room's display name
 * (`games.name`, nullable), and its invite code for the screen options (PROTOCOL.md §9b). `null`
 * when the game does not exist (GAME_NOT_FOUND). The name rides
 * here, on the one read the actor already makes at hydration, so the completion alert body needs no
 * extra query on the hot path (PROTOCOL.md 12a: the name rides the facts snapshot). Reads only
 * columns the session's SELECT grant on `games` already covers (INV-6: name is display content, no
 * solution).
 */
export async function loadGameRow(
  pool: Pool,
  gameId: string,
): Promise<{
  snapshot: PuzzleSnapshot;
  roomName: string | null;
  inviteCode: string;
} | null> {
  const { rows } = await pool.query<{
    puzzle_snapshot: PuzzleSnapshot;
    name: string | null;
    invite_code: string;
  }>(
    "select puzzle_snapshot, name, invite_code from games where game_id = $1",
    [gameId],
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    snapshot: row.puzzle_snapshot,
    roomName: row.name ?? null,
    inviteCode: row.invite_code,
  };
}

/** The hands of a game written at these `seq`s, by `seq` (D54). One that is gone is simply not there. */
export async function loadHands(
  pool: Pool,
  gameId: string,
  seqs: readonly number[],
): Promise<ReadonlyMap<number, string>> {
  if (seqs.length === 0) return new Map();
  const { rows } = await pool.query<{ seq: unknown; hand: string }>(
    LOAD_HANDS,
    [gameId, seqs],
  );
  return new Map(rows.map((row) => [toNumber(row.seq), row.hand]));
}
export const LOAD_HANDS =
  "select seq, hand from cell_hands where game_id = $1 and seq = any($2::bigint[])";

/** Which of these people's accounts are gone (`users.deleted_at`; D54). */
export async function whoIsGone(
  pool: Pool,
  userIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (userIds.length === 0) return new Set();
  const { rows } = await pool.query<{ user_id: string }>(
    `select user_id::text from users
      where user_id = any($1::uuid[]) and deleted_at is not null`,
    [userIds],
  );
  return new Set(rows.map((row) => row.user_id));
}

/**
 * How many reaction records the game already holds, overall and per person (PROTOCOL.md §9, D34),
 * so a hydrated actor's caps count the game's whole life, not just this actor's. One grouped read
 * over the `(game_id, id)` primary key.
 */
export async function loadReactionCounts(
  pool: Pool,
  gameId: string,
): Promise<RecordedCounts> {
  const { rows } = await pool.query<{ user_id: string; n: string }>(
    `select user_id::text as user_id, count(*)::text as n
       from reaction_events where game_id = $1 group by user_id`,
    [gameId],
  );
  const byUser: Record<string, number> = {};
  let total = 0;
  for (const row of rows) {
    const n = Number(row.n);
    byUser[row.user_id] = n;
    total += n;
  }
  return { rows: total, byUser };
}

/** Read the `game_state` row, or `null` when no one has played the game yet. */
export async function loadGameState(
  pool: Pool,
  gameId: string,
): Promise<GameStateRow | null> {
  const { rows } = await pool.query(
    `select status, board, last_seq, first_fill_at, completed_at,
            abandoned_at, stats, recent_command_ids
       from game_state where game_id = $1`,
    [gameId],
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    status: row.status,
    // Either board generation passes through as stored (hydrate.ts StoredBoard): the
    // current {cells, checkedWrongCells, checkCount} object or a legacy bare cell array.
    board: (row.board ?? []) as StoredBoard,
    lastSeq: toNumber(row.last_seq),
    firstFillAt: toIso(row.first_fill_at),
    completedAt: toIso(row.completed_at),
    abandonedAt: toIso(row.abandoned_at),
    stats: row.stats && Object.keys(row.stats).length > 0 ? row.stats : null,
    recentCommandIds: Array.isArray(row.recent_command_ids)
      ? row.recent_command_ids
      : [],
  };
}

/** The connecting user's role in the game, or `null` when they are not a member (NOT_PARTICIPANT). */
export async function findRole(
  pool: Pool,
  gameId: string,
  userId: string,
): Promise<Role | null> {
  const { rows } = await pool.query<{ role: Role }>(
    "select role from memberships where game_id = $1 and user_id = $2",
    [gameId, userId],
  );
  return rows[0]?.role ?? null;
}

/** Whether the user is on the game's denylist (DENIED). Checked at connect (DESIGN.md §7). */
export async function isDenied(
  pool: Pool,
  gameId: string,
  userId: string,
): Promise<boolean> {
  const { rows } = await pool.query(
    "select 1 from game_denylist where game_id = $1 and user_id = $2",
    [gameId, userId],
  );
  return rows.length > 0;
}

/** All members of the game with their display names, for the participant payload. */
export async function loadMembers(
  pool: Pool,
  gameId: string,
): Promise<RoomMembers> {
  const { rows } = await pool.query<{
    user_id: string;
    display_name: string | null;
    avatar: string | null;
    role: Role;
    joined_at: Date | string;
    slot: number | null;
    crew_slots: Record<string, number> | null;
  }>(
    `select m.user_id, m.role, m.joined_at, m.slot, u.display_name, u.avatar,
            g.crew_slots
       from memberships m
       join users u on u.user_id = m.user_id
       join games g on g.game_id = m.game_id
      where m.game_id = $1
      order by m.joined_at, m.user_id`,
    [gameId],
  );
  return {
    members: rows.map((r) => ({
      userId: r.user_id,
      displayName: r.display_name,
      avatarUrl: r.avatar,
      role: r.role,
      // joined_at is NOT NULL (schema default now()); toIso never sees a null here.
      joinedAt: toIso(r.joined_at) ?? "",
      slot: r.slot,
    })),
    // One game's column, so every row holds the same value.
    crewSlots: rows[0]?.crew_slots ?? {},
  };
}

// --- Screen seats (PROTOCOL.md §2, §12b) ---
// The session reads `screen_seats` and never writes it: the API is its single writer (DESIGN.md
// §9). Instants come back as epoch milliseconds with Postgres' sub-millisecond fraction, so the
// session's comparisons (expiry, the entitlement's joined-at-or-before-completion and kicked-after)
// order exactly as the API's SQL does on the same values.

/** One seat with its game's completion and its pairer's standing, for `SeatFacts`. */
const SEAT_FACTS_SELECT = `
  select s.seat_id, s.game_id, s.token_hash,
         s.revoked_at is not null as revoked,
         extract(epoch from s.expires_at) * 1000 as expires_at_ms,
         extract(epoch from s.pairer_joined_at) * 1000 as pairer_joined_at_ms,
         extract(epoch from gs.completed_at) * 1000 as completed_at_ms,
         exists (
           select 1 from memberships m
            where m.game_id = s.game_id and m.user_id = s.paired_by
         ) as pairer_is_member,
         (select extract(epoch from d.kicked_at) * 1000 from game_denylist d
           where d.game_id = s.game_id and d.user_id = s.paired_by) as pairer_kicked_at_ms
    from screen_seats s
    left join game_state gs on gs.game_id = s.game_id`;

interface SeatFactsRow {
  seat_id: string;
  game_id: string;
  token_hash: string | null;
  revoked: boolean;
  expires_at_ms: string | number;
  pairer_joined_at_ms: string | number;
  completed_at_ms: string | number | null;
  pairer_is_member: boolean;
  pairer_kicked_at_ms: string | number | null;
}

function toSeatFacts(row: SeatFactsRow): SeatFacts {
  const msOrNull = (v: string | number | null): number | null =>
    v === null ? null : Number(v);
  return {
    seatId: row.seat_id,
    gameId: row.game_id,
    tokenHash: row.token_hash,
    revoked: row.revoked,
    expiresAtMs: Number(row.expires_at_ms),
    pairerJoinedAtMs: Number(row.pairer_joined_at_ms),
    completedAtMs: msOrNull(row.completed_at_ms),
    pairerIsMember: row.pairer_is_member,
    pairerKickedAtMs: msOrNull(row.pairer_kicked_at_ms),
  };
}

/** The seat whose token hashes to `tokenHash` (the seat handshake), or null when none does. */
export async function loadSeatByTokenHash(
  pool: Pool,
  tokenHash: string,
): Promise<SeatFacts | null> {
  const { rows } = await pool.query<SeatFactsRow>(
    `${SEAT_FACTS_SELECT} where s.token_hash = $1`,
    [tokenHash],
  );
  return rows[0] === undefined ? null : toSeatFacts(rows[0]);
}

/** A connected seat's row, read again (the 30 s re-read and every hint), or null when it is gone. */
export async function loadSeatById(
  pool: Pool,
  seatId: string,
): Promise<SeatFacts | null> {
  const { rows } = await pool.query<SeatFactsRow>(
    `${SEAT_FACTS_SELECT} where s.seat_id = $1`,
    [seatId],
  );
  return rows[0] === undefined ? null : toSeatFacts(rows[0]);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether the game exists, by a read of `games` (the seat handshake's GAME_NOT_FOUND step), never
 * by hydrating its actor. An id that is not a UUID names no game.
 */
export async function gameExists(pool: Pool, gameId: string): Promise<boolean> {
  if (!UUID.test(gameId)) return false;
  const { rows } = await pool.query("select 1 from games where game_id = $1", [
    gameId,
  ]);
  return rows.length > 0;
}
