// The one way into a room (DESIGN.md §7, §8). The join routes come here through crews/rooms.ts, which
// tells the room's crew, if it has one; an invitation's Join comes here too.
import { and, eq, sql } from "drizzle-orm";
import { schema } from "@crossy/db";
import type { Role } from "@crossy/protocol";
import type { DbTx } from "../db/client";
import { slotForNewSeat } from "./colours";

/** The outcome of a join: refused by the denylist, or seated with the resulting role. */
export type SeatResult =
  | { readonly denied: true }
  | {
      readonly denied: false;
      readonly role: Role;
      /** False for someone who had a seat already. */
      readonly isNew: boolean;
    };

/**
 * Seat a caller in a game whose existence the caller already proved (by id + code, by resolving the
 * invite code, or by an invitation from a crew). This is the shared tail of every way in, so they all
 * have byte-identical semantics: the denylist is checked first and refuses a kicked
 * user with DENIED before any seat (DESIGN.md §7).
 *
 * A genuinely NEW membership seats a full account directly as `solver`, so a joiner can play at
 * once, and a guest as `spectator` (owner decision 2026-07-10; DESIGN.md §7, §8). Guests never
 * hold solver or host (owner decision 2026-07-09), so a guest keeps the one-tap upgrade path
 * (POST /games/{id}/role, refused FULL_ACCOUNT_REQUIRED for guests). The seat is an idempotent,
 * non-demoting upsert (`onConflictDoNothing`), so an EXISTING member keeps their role: a re-join
 * by a host or solver stays as-is, and a pre-existing spectator stays spectator (and still
 * upgrades via the self-upgrade endpoint). Only a new row gets the role-by-account seating. No
 * session notify: a fresh join has no live socket to update (unlike a role change or kick); the
 * joiner connects afterward and the session reads authoritative membership on `hello`.
 *
 * A new seat is given its colour here, and the room keeps it (D40). So the caller holds the room, or two
 * people coming in at once could be given one colour: `holdRoom`, or the lock on the crew whose room this
 * is, which `holdRoom` takes as well.
 *
 * `after` puts several people seated in one transaction in an order: the database's clock stands still
 * inside one, and the order of `joined_at` is who came first. Each is that many milliseconds after it.
 */
export async function seatJoiner(
  db: DbTx,
  gameId: string,
  userId: string,
  isAnonymous: boolean,
  after = 0,
): Promise<SeatResult> {
  const denied = await db
    .select({ userId: schema.gameDenylist.userId })
    .from(schema.gameDenylist)
    .where(
      and(
        eq(schema.gameDenylist.gameId, gameId),
        eq(schema.gameDenylist.userId, userId),
      ),
    )
    .limit(1);
  if (denied.length > 0) return { denied: true };

  const seat = (): Promise<{ role: Role }[]> =>
    db
      .select({ role: schema.memberships.role })
      .from(schema.memberships)
      .where(
        and(
          eq(schema.memberships.gameId, gameId),
          eq(schema.memberships.userId, userId),
        ),
      )
      .limit(1);
  const already = await seat();
  if (already[0] !== undefined)
    return { denied: false, role: already[0].role, isNew: false };

  // Full account seats solver (play at once); guest seats spectator (upgrade path). Existing
  // members keep their role via onConflictDoNothing (DESIGN.md §7, §8; owner decision 2026-07-10).
  const seatRole: Role = isAnonymous ? "spectator" : "solver";
  const added = await db
    .insert(schema.memberships)
    .values({
      gameId,
      userId,
      role: seatRole,
      slot: await slotForNewSeat(db, gameId, userId),
      ...(after > 0 && {
        joinedAt: sql`now() + ${after}::int * interval '1 millisecond'`,
      }),
    })
    .onConflictDoNothing({
      target: [schema.memberships.gameId, schema.memberships.userId],
    });

  return {
    denied: false,
    role: (await seat())[0]!.role,
    isNew: added.rowCount === 1,
  };
}
