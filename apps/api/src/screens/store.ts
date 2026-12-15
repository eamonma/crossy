// The screen seat's reads and writes (PROTOCOL.md section 12b; DESIGN.md section 9). The API is
// the single writer of `screen_pairings` and `screen_seats`; the session reads `screen_seats`
// under a SELECT grant. Every instant is compared by Postgres on the stored values, with `now`
// passed in from the app's clock, so a bound is exact to the column and a test can pin the clock.
//
// No query here takes a token or a poll secret, only their hashes.
//
// These are raw queries, and Drizzle's driver hands a raw `timestamptz` back as Postgres text, so
// every instant a query returns is formatted to ISO 8601 in SQL (`iso`) and travels as a string.
import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import {
  SCREEN_CODE_TTL_MS,
  SCREEN_COLLECT_GRACE_MS,
  SEAT_AFTER_END_MS,
  SEAT_TTL_MS,
  SEATS_PER_GAME_MAX,
} from "@crossy/protocol";
import type { AppDeps } from "../context";
import type { Db } from "../db/client";
import { mintScreenCode } from "./code";
import { mintSecret, sha256Hex } from "./secrets";

/** The app's clock: the injected one, else the wall clock. */
export function clockOf(deps: AppDeps): () => Date {
  return deps.clock ?? ((): Date => new Date());
}

/** A JS instant as a Postgres `timestamptz` parameter. */
function at(instant: Date): SQL {
  return sql`${instant.toISOString()}::timestamptz`;
}

/** A millisecond span as a Postgres `interval`. */
function span(ms: number): SQL {
  return sql`${`${ms} milliseconds`}::interval`;
}

/** An instant as ISO 8601 UTC with milliseconds, the API's wire form, formatted by Postgres. */
function iso(expr: SQL): SQL {
  return sql`to_char(${expr} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
}

/** The game's end, when it has one: `completed_at`, or `abandoned_at` for an abandoned game. */
const GAME_END = sql`coalesce(gs.completed_at, gs.abandoned_at)`;

/** A seat's effective expiry: the earlier of its own and 2 hours after its game ended. */
const EFFECTIVE_EXPIRY = sql`least(s.expires_at, ${GAME_END} + ${span(SEAT_AFTER_END_MS)})`;

/** Whether seat `s` (with its game's `gs`) is expired at `now`, that instant included. */
function expiredAt(now: Date): SQL {
  return sql`(${at(now)} >= ${EFFECTIVE_EXPIRY})`;
}

/**
 * The play-log entitlement of seat `s` (with its game's `gs`): the game completed, the pairer's
 * copied `joined_at` is at or before it, and the pairer is a member now or was kicked after it.
 * A deleted account has neither a membership nor a denylist row, so it entitles nothing.
 */
const ENTITLED = sql`(
  gs.completed_at is not null
  and s.pairer_joined_at <= gs.completed_at
  and (
    exists (select 1 from memberships m where m.game_id = s.game_id and m.user_id = s.paired_by)
    or exists (
      select 1 from game_denylist d
       where d.game_id = s.game_id and d.user_id = s.paired_by and d.kicked_at > gs.completed_at
    )
  )
)`;

const rowsOf = <T>(result: { rows: unknown[] }): T[] => result.rows as T[];

// --- Pairing (POST /screens, POST /screens/{pairingId}/poll) ---

/** A pairing as the TV receives it from `POST /screens`. */
export interface MintedPairing {
  readonly pairingId: string;
  readonly code: string;
  readonly pollSecret: string;
  readonly expiresAt: string;
}

/** How many fresh codes to draw before giving up on a pathological run of collisions. */
const MINT_ATTEMPTS = 8;

/**
 * Mint a pairing: a fresh code unique among the pairings waiting for a room, and a poll secret
 * stored only as its hash. An expired pairing nobody redeemed is cleared out of the new code's way.
 */
export async function mintPairing(
  db: Db,
  now: Date,
): Promise<MintedPairing | null> {
  const pollSecret = mintSecret();
  const pollSecretHash = sha256Hex(pollSecret);
  const expiresAt = new Date(now.getTime() + SCREEN_CODE_TTL_MS);
  for (let attempt = 0; attempt < MINT_ATTEMPTS; attempt += 1) {
    const code = mintScreenCode();
    const inserted = await db.transaction(async (tx) => {
      await tx.execute(
        sql`delete from screen_pairings
             where code = ${code} and seat_id is null and expires_at <= ${at(now)}`,
      );
      return rowsOf<{ pairing_id: string }>(
        await tx.execute(
          sql`insert into screen_pairings (code, poll_secret_hash, created_at, expires_at)
              values (${code}, ${pollSecretHash}, ${at(now)}, ${at(expiresAt)})
              on conflict do nothing
              returning pairing_id`,
        ),
      );
    });
    if (inserted.length === 1) {
      return {
        pairingId: inserted[0]!.pairing_id,
        code,
        pollSecret,
        expiresAt: expiresAt.toISOString(),
      };
    }
  }
  return null;
}

/** A pairing as the poll reads it, with its seat when a member has redeemed the code. */
export interface PairingForPoll {
  readonly pollSecretHash: string;
  readonly expiresAt: string;
  /** Before `expiresAt`: an unredeemed pairing is still pending. */
  readonly live: boolean;
  /** The seat a member created by redeeming the code, or null while it waits. */
  readonly seatId: string | null;
  /** Whether the redeemed seat can still be collected: not yet used, within the grace. */
  readonly collectable: boolean;
}

export async function pairingForPoll(
  db: Db,
  pairingId: string,
  now: Date,
): Promise<PairingForPoll | null> {
  const rows = rowsOf<{
    poll_secret_hash: string;
    expires_at: string;
    live: boolean;
    seat_id: string | null;
    collectable: boolean;
  }>(
    await db.execute(
      sql`select p.poll_secret_hash, ${iso(sql`p.expires_at`)} as expires_at, p.seat_id,
                 ${at(now)} < p.expires_at as live,
                 (s.seat_id is not null
                   and s.first_used_at is null
                   and ${at(now)} < p.expires_at + ${span(SCREEN_COLLECT_GRACE_MS)}) as collectable
            from screen_pairings p
            left join screen_seats s on s.seat_id = p.seat_id
           where p.pairing_id = ${pairingId}`,
    ),
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    pollSecretHash: row.poll_secret_hash,
    expiresAt: row.expires_at,
    live: row.live,
    seatId: row.seat_id,
    collectable: row.collectable,
  };
}

/** A token the TV collected: the seat it names and the seat's effective expiry. */
export interface CollectedToken {
  readonly gameId: string;
  readonly seatId: string;
  readonly token: string;
  readonly expiresAt: string;
}

/**
 * Mint a fresh seat token and store its hash on the seat, replacing any earlier one, so the token
 * it replaces stops working. Only while the seat is unused and its pairing within the collection
 * grace: the guard sits in the write, so a first use or the grace's end racing this collect wins.
 */
export async function collectToken(
  db: Db,
  seatId: string,
  now: Date,
): Promise<CollectedToken | null> {
  const token = mintSecret();
  const rows = rowsOf<{ game_id: string; seat_id: string }>(
    await db.execute(
      sql`update screen_seats set token_hash = ${sha256Hex(token)}
           where seat_id = ${seatId}
             and first_used_at is null
             and exists (
               select 1 from screen_pairings p
                where p.seat_id = ${seatId}
                  and ${at(now)} < p.expires_at + ${span(SCREEN_COLLECT_GRACE_MS)}
             )
         returning game_id, seat_id`,
    ),
  );
  const row = rows[0];
  if (row === undefined) return null;
  const expiresAt = await effectiveExpiry(db, row.seat_id);
  return { gameId: row.game_id, seatId: row.seat_id, token, expiresAt };
}

/** A seat's effective expiry: the earlier of 12 h after pairing and 2 h after its game ended. */
async function effectiveExpiry(db: Db, seatId: string): Promise<string> {
  const rows = rowsOf<{ expires_at: string }>(
    await db.execute(
      sql`select ${iso(EFFECTIVE_EXPIRY)} as expires_at
            from screen_seats s
            left join game_state gs on gs.game_id = s.game_id
           where s.seat_id = ${seatId}`,
    ),
  );
  return rows[0]!.expires_at;
}

// --- Redemption and the room's list (POST, GET, DELETE /games/{id}/screens) ---

/** The game a member names, and whether it can still take a screen. */
export interface RoomForScreens {
  /** The caller holds a membership, any role. */
  readonly member: boolean;
  /** Completed or abandoned 2 hours or more ago: a seat would be born expired. */
  readonly windowClosed: boolean;
}

export async function roomForScreens(
  db: Db,
  gameId: string,
  userId: string,
  now: Date,
): Promise<RoomForScreens | null> {
  const rows = rowsOf<{ member: boolean; window_closed: boolean }>(
    await db.execute(
      sql`select
            exists (
              select 1 from memberships m where m.game_id = g.game_id and m.user_id = ${userId}
            ) as member,
            coalesce(${at(now)} >= ${GAME_END} + ${span(SEAT_AFTER_END_MS)}, false) as window_closed
            from games g
            left join game_state gs on gs.game_id = g.game_id
           where g.game_id = ${gameId}`,
    ),
  );
  const row = rows[0];
  if (row === undefined) return null;
  return { member: row.member, windowClosed: row.window_closed };
}

/** The outcome of a redemption, after the game, membership and window checks passed. */
export type Redemption =
  | {
      readonly ok: true;
      readonly seatId: string;
      readonly expiresAt: string;
    }
  | {
      readonly ok: false;
      readonly reason: "limit" | "code" | "member";
    };

/** Thrown inside the redemption transaction to roll it back with a refusal. */
class RedemptionRefused extends Error {
  constructor(readonly reason: "code" | "member") {
    super(reason);
  }
}

/**
 * Redeem `code` (null when the input read as no code) for `gameId` on behalf of member `userId`.
 * Under one per-game lock: count the seats that count toward the cap (neither revoked nor expired,
 * holding a token or still collectable), refuse at four, then bind the waiting pairing to a new
 * seat, copying the pairer's `joined_at` as stored. The cap is checked before the code, so a
 * refusal for the cap leaves the code redeemable, and any refusal rolls the whole transaction back.
 */
export async function redeem(
  db: Db,
  gameId: string,
  userId: string,
  code: string | null,
  now: Date,
): Promise<Redemption> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`screen_seats:${gameId}`}, 0))`,
      );
      const counted = rowsOf<{ n: number }>(
        await tx.execute(
          sql`select count(*)::int as n
                from screen_seats s
                left join game_state gs on gs.game_id = s.game_id
                left join screen_pairings p on p.seat_id = s.seat_id
               where s.game_id = ${gameId}
                 and s.revoked_at is null
                 and not ${expiredAt(now)}
                 and (
                   s.token_hash is not null
                   or (
                     s.first_used_at is null
                     and ${at(now)} < p.expires_at + ${span(SCREEN_COLLECT_GRACE_MS)}
                   )
                 )`,
        ),
      );
      if (counted[0]!.n >= SEATS_PER_GAME_MAX) {
        return { ok: false, reason: "limit" } as const;
      }

      if (code === null) throw new RedemptionRefused("code");

      // Lock the waiting pairing, so a redemption of the same code for another game (under
      // another game's lock) waits for this one and then finds it spent.
      const pairing = rowsOf<{ pairing_id: string }>(
        await tx.execute(
          sql`select pairing_id from screen_pairings
               where code = ${code} and seat_id is null and ${at(now)} < expires_at
               for update`,
        ),
      );
      if (pairing.length === 0) throw new RedemptionRefused("code");

      const seat = rowsOf<{ seat_id: string }>(
        await tx.execute(
          sql`insert into screen_seats
                (game_id, paired_by, pairer_joined_at, created_at, expires_at)
              select m.game_id, m.user_id, m.joined_at, ${at(now)},
                     ${at(new Date(now.getTime() + SEAT_TTL_MS))}
                from memberships m
               where m.game_id = ${gameId} and m.user_id = ${userId}
              returning seat_id`,
        ),
      );
      // The membership went between the route's check and this lock (a kick, a deletion).
      if (seat.length === 0) throw new RedemptionRefused("member");
      const seatId = seat[0]!.seat_id;

      const bound = await tx.execute(
        sql`update screen_pairings set seat_id = ${seatId}
             where pairing_id = ${pairing[0]!.pairing_id} and seat_id is null`,
      );
      if (bound.rowCount !== 1) throw new RedemptionRefused("code");

      const expiry = rowsOf<{ expires_at: string }>(
        await tx.execute(
          sql`select ${iso(EFFECTIVE_EXPIRY)} as expires_at
                from screen_seats s
                left join game_state gs on gs.game_id = s.game_id
               where s.seat_id = ${seatId}`,
        ),
      );
      return { ok: true, seatId, expiresAt: expiry[0]!.expires_at } as const;
    });
  } catch (err) {
    if (err instanceof RedemptionRefused)
      return { ok: false, reason: err.reason };
    throw err;
  }
}

/** One live seat in the room menu. */
export interface LiveSeat {
  readonly seatId: string;
  readonly pairedBy: string;
  readonly createdAt: string;
  readonly expiresAt: string;
}

/** The game's live seats, oldest first: collected, neither revoked nor expired. */
export async function liveSeats(
  db: Db,
  gameId: string,
  now: Date,
): Promise<LiveSeat[]> {
  const rows = rowsOf<{
    seat_id: string;
    paired_by: string;
    created_at: string;
    expires_at: string;
  }>(
    await db.execute(
      sql`select s.seat_id, s.paired_by, ${iso(sql`s.created_at`)} as created_at,
                 ${iso(EFFECTIVE_EXPIRY)} as expires_at
            from screen_seats s
            left join game_state gs on gs.game_id = s.game_id
           where s.game_id = ${gameId}
             and s.token_hash is not null
             and s.revoked_at is null
             and not ${expiredAt(now)}
           order by s.created_at, s.seat_id`,
    ),
  );
  return rows.map((r) => ({
    seatId: r.seat_id,
    pairedBy: r.paired_by,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
  }));
}

/**
 * Set `revoked_at` on a seat if it is unset. With `gameId`, only a seat of that game. Returns
 * whether this call revoked it, so the caller signals the session only on a real change.
 */
export async function revokeSeat(
  db: Db,
  seatId: string,
  gameId: string | null,
  now: Date,
): Promise<boolean> {
  const result = await db.execute(
    gameId === null
      ? sql`update screen_seats set revoked_at = ${at(now)}
             where seat_id = ${seatId} and revoked_at is null`
      : sql`update screen_seats set revoked_at = ${at(now)}
             where seat_id = ${seatId} and game_id = ${gameId} and revoked_at is null`,
  );
  return result.rowCount === 1;
}

// --- The seat credential (Authorization: Seat <token>) ---

/** The seat a token's hash names. */
export interface SeatByToken {
  readonly seatId: string;
  readonly gameId: string;
  /** Whether the seat's credential has been used yet. */
  readonly used: boolean;
}

export async function seatByTokenHash(
  db: Db,
  tokenHash: string,
): Promise<SeatByToken | null> {
  const rows = rowsOf<{
    seat_id: string;
    game_id: string;
    used: boolean;
  }>(
    await db.execute(
      sql`select seat_id, game_id, first_used_at is not null as used
            from screen_seats where token_hash = ${tokenHash}`,
    ),
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    seatId: row.seat_id,
    gameId: row.game_id,
    used: row.used,
  };
}

/**
 * Stamp `first_used_at` on the first request carrying the seat's credential, which closes token
 * collection. Only while the hash is still this token's: `false` means a collect replaced it in
 * between, so the token no longer names the seat.
 */
export async function stampFirstUse(
  db: Db,
  seatId: string,
  tokenHash: string,
  now: Date,
): Promise<boolean> {
  const result = await db.execute(
    sql`update screen_seats set first_used_at = ${at(now)}
         where seat_id = ${seatId} and token_hash = ${tokenHash} and first_used_at is null`,
  );
  return result.rowCount === 1;
}

/** Where a seat stands against the game a request names (PROTOCOL.md section 12b reads). */
export interface SeatStanding {
  /** The seat is paired to this game. */
  readonly ownGame: boolean;
  readonly revoked: boolean;
  /** At or past the earlier of its own expiry and 2 hours after its game ended. */
  readonly expired: boolean;
  readonly completed: boolean;
  /**
   * The game is in the lobby: not ended, and no letter placed yet (`game_state.first_fill_at`
   * null, which the session sets once with the first letter and never clears). A game the
   * session has not yet written a row for is in the lobby. Only then does a seat read the
   * invite code (PROTOCOL.md section 12b).
   */
  readonly lobby: boolean;
  /** The play-log entitlement. */
  readonly entitled: boolean;
}

/** `null` when the game does not exist. */
export async function seatStanding(
  db: Db,
  seatId: string,
  gameId: string,
  now: Date,
): Promise<SeatStanding | null> {
  const rows = rowsOf<{
    own_game: boolean;
    revoked: boolean;
    expired: boolean;
    completed: boolean;
    lobby: boolean;
    entitled: boolean;
  }>(
    await db.execute(
      sql`select s.game_id = g.game_id as own_game,
                 s.revoked_at is not null as revoked,
                 ${expiredAt(now)} as expired,
                 gs.completed_at is not null as completed,
                 (${GAME_END} is null and gs.first_fill_at is null) as lobby,
                 ${ENTITLED} as entitled
            from games g
            join screen_seats s on s.seat_id = ${seatId}
            left join game_state gs on gs.game_id = s.game_id
           where g.game_id = ${gameId}`,
    ),
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    ownGame: row.own_game,
    revoked: row.revoked,
    expired: row.expired,
    completed: row.completed,
    lobby: row.lobby,
    entitled: row.entitled,
  };
}
