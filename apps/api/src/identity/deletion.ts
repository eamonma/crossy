// Account deletion (DESIGN.md §8). Two operations, not one: removing the vendor identity is a
// Supabase admin (service_role) network call behind the injected `VendorIdentityPort`, and
// tombstoning the mirror row is a write to the API-owned `users` table (single writer, INV-7).
// The boundary decision that keeps deleteUser here, not on the shared `packages/auth` port, is
// recorded in that package: it is a rare admin mutation paired with an API-owned write, not the
// per-request verification the port exists for.
//
// The tombstone scrubs PII (display_name, avatar) and the last chosen colour (D40), and keeps the
// stable `user_id`, because
// `cell_events` is immutable and INV-1 replay plus INV-2 contiguity depend on the id surviving
// deletion. `cell_events.user_id` is ON DELETE NO ACTION and is never touched here, so the
// event log stays contiguous through deletion (DESIGN.md §9). Host succession (DESIGN.md §7)
// runs for every game the departing user hosts; a game with no eligible successor is
// auto-abandoned so it is never left unadministrable.
import { and, eq, sql } from "drizzle-orm";
import { schema } from "@crossy/db";
import type { AppDeps } from "../context";
import type { DbTx } from "../db/client";
import { notifyAccountGone, notifyMembership } from "./notify";
import { succeedHost } from "./succession";

/**
 * What another module does when an account is deleted, inside the deletion's transaction. This module
 * calls what it is given (`app.ts` composes the list) and imports none of the modules behind it.
 */
export type AccountCleanup = (tx: DbTx, userId: string) => Promise<void>;

export interface DeleteAccountResult {
  /** Games where a remaining solver was promoted to host. */
  readonly successions: number;
  /** Games auto-abandoned because no eligible successor remained (DESIGN.md §7). */
  readonly abandoned: readonly string[];
  /** Whether the vendor identity was deleted (false when no vendor port is configured; M3a). */
  readonly vendorDeleted: boolean;
}

/**
 * Delete `userId`'s account: run the other modules' `cleanups`, succeed or auto-abandon every game
 * they host, remove their membership and denylist rows, tombstone the mirror row, then remove the
 * vendor identity.
 * The DB writes are one transaction. The cleanups come first because one of them can hold off a game
 * that is about to be made for this person (a waiting room, D38): once it has its locks, every game
 * they will ever host is there to be read. Auto-abandons are signaled before the vendor call so a
 * vendor fault cannot strand an unadministrable game. A configured vendor port that throws
 * propagates, so the caller surfaces INTERNAL; an absent port (M3a local) is a skip.
 *
 * Partial failure: a vendor failure after commit leaves a tombstoned row with a live vendor
 * identity, so the INTERNAL response does not mean nothing changed. Retrying completes the
 * deletion. The caller's token still verifies, and the auth middleware's JIT upsert re-fills
 * the scrubbed name and avatar from the token (coalesce onto null), which this call's tombstone
 * scrubs again. Memberships are already gone, so the retry finds no hosted games: it runs no
 * succession and re-signals no abandon, then calls the vendor port, which treats an
 * already-deleted identity as success. Pinned by the DELETE /account retry test in api.test.ts.
 */
export async function deleteAccount(
  deps: AppDeps,
  userId: string,
  cleanups: readonly AccountCleanup[] = [],
): Promise<DeleteAccountResult> {
  const abandoned: string[] = [];
  let successions = 0;

  await deps.db.transaction(async (tx) => {
    for (const cleanup of cleanups) await cleanup(tx, userId);
    // Games the user currently hosts, by the authoritative membership role (not games.created_by,
    // which stays the historical creator).
    const hosted = await tx
      .select({ gameId: schema.memberships.gameId })
      .from(schema.memberships)
      .where(
        and(
          eq(schema.memberships.userId, userId),
          eq(schema.memberships.role, "host"),
        ),
      );
    for (const { gameId } of hosted) {
      const successor = await succeedHost(tx, gameId, userId);
      if (successor === null) abandoned.push(gameId);
      else successions += 1;
    }
    // Remove the departing user's membership and denylist rows (DESIGN.md §8).
    await tx
      .delete(schema.memberships)
      .where(eq(schema.memberships.userId, userId));
    await tx
      .delete(schema.gameDenylist)
      .where(eq(schema.gameDenylist.userId, userId));
    // Tombstone: scrub PII, keep the stable id, and write down that the account is gone, by the
    // database's clock. cell_events is left untouched (DESIGN.md §9).
    await tx
      .update(schema.users)
      .set({
        displayName: null,
        avatar: null,
        chosenSlot: null,
        deletedAt: sql`now()`,
      })
      .where(eq(schema.users.userId, userId));
  });

  // Their hands are the session's to erase, which it does for everybody with a `deleted_at` (DESIGN.md §8, D54).
  notifyAccountGone(deps);

  // Auto-abandon before the vendor call so a vendor fault cannot leave a game unadministrable.
  for (const gameId of abandoned) {
    await notifyMembership(deps, gameId, { change: "abandon", by: userId });
  }

  let vendorDeleted = false;
  if (deps.vendorIdentity !== undefined) {
    await deps.vendorIdentity.deleteUser(userId);
    vendorDeleted = true;
  }

  return { successions, abandoned, vendorDeleted };
}
