// Create a game and its host membership. Extracted from routes.ts so the POST /games handler, a start
// for a crew (crews/starting.ts) and the signup starter-seed (auth/middleware -> starter/seed) share it
// without a routes <-> middleware import cycle. The API is the single writer on games and memberships
// (INV-7); game_state stays session-owned and materializes on first connect (DESIGN.md §6, §9).
import { schema } from "@crossy/db";
import { slotOnJoining } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { chosenSlotOf } from "../identity/chosen-slot";
import { generateInviteCode } from "./invite-code";

/** How many codes are tried before a clash is taken for a fault. */
const CODES_TRIED = 5;

export interface NewGame {
  readonly puzzleId: string;
  readonly puzzleSnapshot: unknown;
  readonly createdBy: string;
  readonly name: string | null;
  /** The crew that starts it, its colours by user id, and when by the API's clock (D37). */
  readonly crew?: {
    readonly crewId: string;
    readonly slots: Record<string, number>;
    readonly startedAt: Date;
  };
}

export interface CreatedGame {
  readonly gameId: string;
  readonly inviteCode: string;
  readonly name: string | null;
}

/**
 * Write a game and its host's seat in the caller's transaction. An invite code already in use, which is
 * rare, is tried again with another. Only that is: the insert names the one constraint it forgives, so
 * a clash on anything else in the same transaction is the caller's, and fails.
 *
 * The API does NOT create the game_state row: game_state is session-owned, and the actor materializes
 * it on first connect (DESIGN.md §6, §9). INV-7 holds structurally, since a `crossy_api`-role
 * connection has no grant to write game_state at all.
 */
export async function addGameWithHost(
  tx: DbTx,
  { puzzleId, puzzleSnapshot, createdBy, name, crew }: NewGame,
  mintCode: () => string = generateInviteCode,
): Promise<CreatedGame> {
  for (let tried = 0; tried < CODES_TRIED; tried += 1) {
    const inviteCode = mintCode();
    const added = await tx
      .insert(schema.games)
      .values({
        puzzleId,
        puzzleSnapshot,
        inviteCode,
        createdBy,
        name,
        ...(crew !== undefined && {
          crewId: crew.crewId,
          crewSlots: crew.slots,
          createdAt: crew.startedAt,
        }),
      })
      .onConflictDoNothing({ target: schema.games.inviteCode })
      .returning({ gameId: schema.games.gameId });
    if (added[0] === undefined) continue;
    const { gameId } = added[0];
    await tx.insert(schema.memberships).values({
      gameId,
      userId: createdBy,
      role: "host",
      slot: slotOnJoining(
        createdBy,
        {},
        crew?.slots ?? {},
        await chosenSlotOf(tx, createdBy),
      ),
    });
    return { gameId, inviteCode, name };
  }
  throw new Error("could not allocate a unique invite code");
}

/** Create a game of no crew and its host membership in one transaction. */
export function createGameWithHost(
  db: Db,
  puzzleId: string,
  puzzleSnapshot: unknown,
  createdBy: string,
  name: string | null,
): Promise<CreatedGame> {
  return db.transaction((tx) =>
    addGameWithHost(tx, { puzzleId, puzzleSnapshot, createdBy, name }),
  );
}
