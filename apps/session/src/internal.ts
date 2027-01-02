// The internal membership-changed handler (DESIGN.md §6, INV-8). The API is the single writer
// on memberships and the denylist; when it commits a change it signals the session here so a
// live actor enforces the new authoritative state. The session verifies, never mutates:
//
//  - The request body is only a hint. For a kick or role change the session re-reads
//    membership and the denylist from Postgres and acts on that, so a leaked bearer cannot
//    assert a membership fact; its blast radius stays a forced re-verification or disconnect.
//  - Kick or role change touches only the LIVE actor's connected sockets: denied users are
//    disconnected, the rest have their cached role refreshed. A passivated game has no live
//    actor, so this is a no-op (the denylist plus connect-time re-verify enforce it at the
//    next connect, PROTOCOL.md §2), which is why this path never hydrates.
//  - Abandon hydrates the actor on demand (only the actor may write game_state) and abandons
//    it, which emits and synchronously flushes gameAbandoned; a no-op on a terminal game
//    (INV-4). It is the one change that waits for a game another process has (ABANDON_WAIT_MS).
//  - A screen change (a seat revoked, PROTOCOL.md §12b) re-reads the row of every seat connected
//    to the LIVE actor and acts on what it finds, never on the body. The hint is a shortcut: the
//    30 s re-read closes a revoked seat without it. A passivated game has no seat sockets.
//  - A colour change (D40) re-reads the room's members and sends the person as they are now, with the
//    `playerConnected` notice every app has always repainted from, to everyone in the LIVE actor's
//    room. The colour is the row's, never the body's.
//
// The other internal read is presence (D37): who has a room open now, for the API's crews.
import type { Pool } from "pg";
import type { PlayerConnectedMessage } from "@crossy/protocol";
import type { ActorRegistry } from "./registry";
import { findRole, isDenied } from "./repo";

/** The membership-changed request body (DESIGN.md §6). Every field is a hint, never authority. */
export interface MembershipChangedBody {
  readonly change: "kick" | "role" | "abandon" | "screen" | "colour";
  readonly userId?: string;
  readonly by?: string;
}

/**
 * The longest an abandon waits for a game that another process has (holds.ts). Whoever asked is told that it
 * failed after that, and it does not happen. An app on Android gives up on an answer after ten seconds, and
 * must not show a failure for something that then happens.
 */
export const ABANDON_WAIT_MS = 8_000;

export interface InternalDeps {
  readonly pool: Pool;
  readonly registry: ActorRegistry;
  /** A person as the room's rows have them now, or null for one with no seat in it (server.ts). */
  readonly personNow: (
    gameId: string,
    userId: string,
  ) => Promise<PlayerConnectedMessage | null>;
  readonly abandonWaitMs: number;
}

/** Parse and validate the request body into a `MembershipChangedBody`, or `null` if malformed. */
export function parseMembershipChangedBody(
  raw: unknown,
): MembershipChangedBody | null {
  if (typeof raw !== "object" || raw === null) return null;
  const change = (raw as { change?: unknown }).change;
  if (
    change !== "kick" &&
    change !== "role" &&
    change !== "abandon" &&
    change !== "screen" &&
    change !== "colour"
  ) {
    return null;
  }
  const userId = (raw as { userId?: unknown }).userId;
  const by = (raw as { by?: unknown }).by;
  return {
    change,
    ...(typeof userId === "string" ? { userId } : {}),
    ...(typeof by === "string" ? { by } : {}),
  };
}

/**
 * Apply a membership change signaled by the API. The session re-reads authoritative state and
 * enforces it on live sockets; it never mutates membership (INV-8).
 */
export async function applyMembershipChange(
  deps: InternalDeps,
  gameId: string,
  body: MembershipChangedBody,
): Promise<void> {
  if (body.change === "abandon") {
    // Hydrate on demand so a passivated game can still be abandoned (only the actor writes
    // game_state). Abandon is a no-op on a terminal game (INV-4).
    const actor = await deps.registry.getOrHydrateWithin(
      gameId,
      deps.abandonWaitMs,
    );
    if (actor !== null) await actor.abandon(body.by ?? "");
    return;
  }

  // Kick or role change: re-verify the live actor's connected users. No live actor means a
  // passivated game, which the denylist plus connect-time re-verify already enforce.
  const actor = await deps.registry.getIfLive(gameId);
  if (actor === null) return;
  if (body.change === "screen") {
    await Promise.all(actor.seatConnections().map((seat) => seat.reread()));
    return;
  }
  if (body.change === "colour") {
    const { userId } = body;
    if (userId !== undefined)
      await actor.repaint(() => deps.personNow(gameId, userId));
    return;
  }
  for (const userId of actor.connectedUserIds()) {
    if (await isDenied(deps.pool, gameId, userId)) {
      actor.disconnectUser(userId, "removed from this game");
      continue;
    }
    const role = await findRole(deps.pool, gameId, userId);
    if (role === null) actor.disconnectUser(userId, "no longer a member");
    else actor.setUserRole(userId, role);
  }
}

/** The most rooms one presence request asks about. */
const PRESENCE_MAX_GAMES = 50;

/** The game ids of a presence request, or null if it is malformed or asks about too many. */
export function parsePresenceBody(raw: unknown): readonly string[] | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { gameIds } = raw as { gameIds?: unknown };
  return Array.isArray(gameIds) &&
    gameIds.length <= PRESENCE_MAX_GAMES &&
    gameIds.every((id) => typeof id === "string")
    ? (gameIds as string[])
    : null;
}

/**
 * Who has each of these rooms open now, by game id. Read from actors in memory alone, so asking never
 * hydrates one: a passivated room has nobody in it.
 */
export async function whoIsHere(
  registry: ActorRegistry,
  gameIds: readonly string[],
): Promise<Record<string, string[]>> {
  const rooms = await Promise.all(
    gameIds.map(async (gameId): Promise<[string, string[]]> => {
      const actor = await registry.getIfLive(gameId);
      return [gameId, actor === null ? [] : [...actor.connectedUserIds()]];
    }),
  );
  return Object.fromEntries(rooms);
}
