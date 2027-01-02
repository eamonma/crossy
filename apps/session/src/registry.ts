// The actor registry (DESIGN.md §6 "hydrate lazily"): one actor per game, built on the
// first connection and cached. Hydration is async (it reads Postgres), so the in-flight
// Promise is cached, not just the resolved actor: two sockets racing to open the same
// game share one hydration and therefore one actor, which is what makes the actor the
// single writer (INV-2, INV-7). A game that does not exist resolves to null and is not
// cached, so a game created after a failed lookup can still hydrate later.
//
// Passivation (DESIGN.md §6 "passivate"): a periodic sweep evicts actors that have held
// zero sockets for the idle window, so the map is bounded by concurrently active games
// rather than every game touched since the last deploy. The eviction order preserves the
// single writer (INV-7): drain the pending tail through the actor's mailbox FIRST, then,
// synchronously with no await in between, recheck zero sockets, mark the actor evicted,
// and delete the map entry. The evicted mark closes the remaining race: a handshake that
// resolved this actor before the delete but attaches after is refused and re-resolves
// through `getOrHydrate`, hydrating fresh from the row the drain just flushed. Nothing is
// lost, because an evicted actor by construction held zero sockets and an empty buffer at
// the moment it was dropped.
//
// A game is taken before it is loaded (holds.ts), and while another process has it, everybody who asks here
// waits for the same take. An actor can also find, as it saves, that another process has its game (INV-7). It
// is then over, and dropped at once, so that whoever comes back loads what is stored.

import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { GameActor } from "./actor";
import type { ActorOptions } from "./actor";
import type { Analytics } from "./analytics/analytics";
import { handSeqsOf, hydrateGame, savedRowOf } from "./hydrate";
import { HeldElsewhereError, giveBack } from "./holds";
import type { GameHolds } from "./holds";
import type { ActivityPushEmitter, BoardFacts } from "./push/emitter";
import {
  loadGameRow,
  loadGameState,
  loadHands,
  loadReactionCounts,
  whoIsGone,
} from "./repo";
import { createPgPersistence, eraseHands } from "./writer";

/** DESIGN.md §15: the passivation delay, a guess to tune with real traffic. */
export const PASSIVATE_AFTER_MS_DEFAULT = 30 * 60_000;

/**
 * The longest somebody waits for a game that another process has. It covers a deploy, in which the old process
 * was told to stop up to 17 seconds after the new one listened, and no app gives up on a welcome this soon.
 */
export const HOLD_WAIT_MS = 20_000;
/** How often a process that waits for a game asks for it. */
export const HOLD_ASK_EVERY_MS = 500;

/** How a game is waited for; tests shorten both. */
export interface HoldOptions {
  readonly waitMs?: number;
  readonly askEveryMs?: number;
}

export class ActorRegistry {
  private readonly actors = new Map<string, Promise<GameActor | null>>();
  /** Re-entrancy guard: a slow sweep (many drains) must not overlap the next tick's. */
  private sweeping = false;
  /** The games that are not loaded yet, however long that takes. Nobody is in any of them here. */
  private readonly opening = new Set<string>();
  /** The server is stopping, so no game is waited for. */
  private stopping = false;

  constructor(
    private readonly pool: Pool,
    private readonly now: () => Date,
    private readonly actorOptions: ActorOptions = {},
    /**
     * The Live Activity push emitter (PROTOCOL.md "Live Activity push"), passed to every actor it
     * hydrates. Optional: omitted (or the inert emitter) in tests and when the APNs env is absent,
     * so the whole push channel is a no-op and the session behaves identically.
     */
    private readonly pushEmitter?: ActivityPushEmitter,
    /**
     * The product analytics port, passed to every actor it hydrates. Optional: omitted in
     * tests and when POSTHOG_TOKEN is absent (the noop), so terminal transitions capture
     * nothing and the session behaves identically.
     */
    private readonly analytics?: Analytics,
    /** Idle window before an actor with zero sockets is evicted (DESIGN.md §6, §15). */
    private readonly passivateAfterMs: number = PASSIVATE_AFTER_MS_DEFAULT,
    /** This process's hold on its games. Null takes none, as the session did before it could. */
    private readonly holds: GameHolds | null = null,
    private readonly holdOptions: HoldOptions = {},
  ) {}

  /**
   * Get the actor for `gameId`, hydrating once on first use; `null` if the game is unknown. While another
   * process has the game this waits for it, and rejects with `HeldElsewhereError` if that takes too long.
   */
  getOrHydrate(gameId: string): Promise<GameActor | null> {
    const existing = this.actors.get(gameId);
    if (existing !== undefined) return existing;

    const forget = (): void => this.forget(gameId, created);
    const created: Promise<GameActor | null> = this.hydrate(gameId, forget);
    this.actors.set(gameId, created);
    // Do not cache a miss or a failure: drop it so a later create-then-connect works.
    created
      .then((actor) => {
        if (actor === null) forget();
      })
      .catch(forget);
    return created;
  }

  /** `getOrHydrate`, for somebody who can wait this long and no longer. */
  async getOrHydrateWithin(
    gameId: string,
    ms: number,
  ): Promise<GameActor | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new HeldElsewhereError(gameId)), ms);
    });
    try {
      return await Promise.race([this.getOrHydrate(gameId), late]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Wait for no game from now on, those that are waited for included: the server is stopping. */
  stopTaking(): void {
    this.stopping = true;
  }

  /** Drop this entry, and never the one that may have taken its place. */
  private forget(gameId: string, entry: Promise<GameActor | null>): void {
    if (this.actors.get(gameId) === entry) this.actors.delete(gameId);
  }

  /**
   * The already-hydrated actor for `gameId`, or `null` if none is live. Never hydrates: a kick
   * or role change on a passivated game needs no actor, since there are no live sockets and the
   * denylist plus connect-time re-verify enforce it (DESIGN.md §6). Nor does it wait for one that is
   * being loaded, or that another process has, for the same reason. Only the abandon path hydrates on demand, through
   * `getOrHydrateWithin`.
   */
  async getIfLive(gameId: string): Promise<GameActor | null> {
    const existing = this.actors.get(gameId);
    if (existing === undefined || this.opening.has(gameId)) return null;
    return existing.catch(() => null);
  }

  /**
   * The current board facts for a game, for the Live Activity welcome push (PROTOCOL.md 12a). When
   * an actor is already live it is the single source of truth, so we read its snapshot directly.
   * When no actor is live (the member backgrounded, everyone else is offline, or the actor was
   * evicted) we do a cheap SELECT-only hydration read and compute the same facts, so a fresh token
   * still gets the server's authoritative frame WITHOUT resurrecting an actor: this never caches an
   * actor and never writes anything (INV-7 SELECT-only). A game that does not exist resolves to
   * `null`, and the caller drops the welcome. The connected set is empty for a passivated game
   * (nobody holds a socket), which is the honest away-dimmed truth for the frame.
   */
  async boardFactsFor(gameId: string): Promise<BoardFacts | null> {
    const live = await this.getIfLive(gameId);
    if (live !== null) return live.boardFacts();

    const gameRow = await loadGameRow(this.pool, gameId);
    if (gameRow === null) return null;
    const state = await loadGameState(this.pool, gameId);
    const hydrated = hydrateGame(gameRow.snapshot, state, gameRow.roomName);
    const board = hydrated.boardState;
    const total = board.grid.cols * board.grid.rows - board.grid.blocks.size;
    return {
      filled: board.filledCount,
      total,
      status: board.status,
      completedAt: hydrated.completedAt,
      connectedUserIds: new Set<string>(),
      roomName: gameRow.roomName,
      firstFillAt: board.firstFillAt,
    };
  }

  /**
   * One pass of the hand sweep (DESIGN.md §8; D54): delete the hands of everybody whose account is gone,
   * then take them off the boards in memory. Gives back the actors whose boards had any. It can run at any
   * time, twice, or stop half way: what one pass misses, a hand flushed or a room read as it ran, the next
   * finds by the same facts. The rows go first, so that a room that wakes after has nothing to read.
   */
  async sweepHands(): Promise<readonly GameActor[]> {
    await eraseHands(this.pool);
    const actors = await this.liveActors();
    const writers = new Set(actors.flatMap((actor) => actor.handWriters()));
    const gone = await whoIsGone(this.pool, [...writers]);
    return actors.filter((actor) => actor.forgetHands(gone));
  }

  /** Every already-hydrated actor, for the SIGTERM drain (DESIGN.md §6). It waits for no game that is not. */
  async liveActors(): Promise<GameActor[]> {
    const settled = await Promise.all(
      [...this.actors.keys()].map((gameId) => this.getIfLive(gameId)),
    );
    return settled.filter((a): a is GameActor => a !== null);
  }

  /** Cached entries, in-flight hydrations included. Introspection for tests and ops logs. */
  liveActorCount(): number {
    return this.actors.size;
  }

  /**
   * One passivation pass (DESIGN.md §6): evict every actor that has held zero sockets for
   * the idle window. Returns the eviction count. Serialized against itself, so a tick that
   * fires while a slow sweep still drains is a no-op rather than a double-drain.
   */
  async sweep(): Promise<number> {
    if (this.sweeping) return 0;
    this.sweeping = true;
    try {
      let evicted = 0;
      for (const [gameId, entry] of [...this.actors]) {
        const actor = await this.getIfLive(gameId);
        if (actor === null) continue;
        // The entry can change while this sweep awaits (evicted elsewhere, re-hydrated):
        // only ever evict the exact entry that was inspected.
        if (this.actors.get(gameId) !== entry) continue;
        const idle = actor.idleMillis(this.now());
        if (idle === null || idle < this.passivateAfterMs) continue;
        if (await this.passivate(gameId, entry, actor)) evicted += 1;
      }
      return evicted;
    } finally {
      this.sweeping = false;
    }
  }

  /**
   * Evict one idle actor, preserving the single writer (INV-7): drain the pending tail
   * through the mailbox first (a flush fault aborts and leaves the actor for the next
   * sweep, buffer intact), then SYNCHRONOUSLY recheck that nobody came during the drain, or came,
   * typed and left, mark the actor evicted, and drop the map entry. No await separates the recheck
   * from the delete, so an attach can land before it (aborting the eviction) or after the
   * mark (refused, and the handshake re-resolves), never between.
   */
  private async passivate(
    gameId: string,
    entry: Promise<GameActor | null>,
    actor: GameActor,
  ): Promise<boolean> {
    try {
      await actor.drain();
    } catch (error) {
      console.error(`passivation drain fault for game ${gameId}:`, error);
      return false;
    }
    // Any stay still waiting (D41). It never faults, and an open one stays open: somebody may have come in.
    await actor.writeStays();
    if (actor.connectionCount > 0 || actor.pendingFlushCount > 0) return false;
    if (this.actors.get(gameId) !== entry) return false;
    actor.markEvicted();
    this.actors.delete(gameId);
    await actor.giveBack();
    return true;
  }

  /**
   * Take a game for this actor, waiting while another process has it. Says whether the database can hold it to
   * that (`Writer.holds`). A wait is logged once it is over, by whether whoever waited got in.
   */
  private async take(gameId: string, actorId: string): Promise<boolean> {
    if (this.holds === null) return false;
    const { waitMs = HOLD_WAIT_MS, askEveryMs = HOLD_ASK_EVERY_MS } =
      this.holdOptions;
    const began = Date.now();
    let hasWaited = false;
    const over = (gotIn: boolean): void => {
      if (hasWaited)
        console.log(
          `session: another process had game=${gameId} waitedMs=${Date.now() - began} gotIn=${gotIn}`,
        );
    };
    while (!this.stopping && Date.now() - began <= waitMs) {
      const take = await this.holds.take(gameId, actorId);
      if (take !== "elsewhere") {
        over(true);
        return take === "taken";
      }
      hasWaited = true;
      await new Promise((resolve) => setTimeout(resolve, askEveryMs));
    }
    over(false);
    throw new HeldElsewhereError(gameId);
  }

  private async hydrate(
    gameId: string,
    onAnotherWriter: () => void,
  ): Promise<GameActor | null> {
    this.opening.add(gameId);
    try {
      const gameRow = await loadGameRow(this.pool, gameId);
      if (gameRow === null) return null;
      const actorId = randomUUID();
      const holds = await this.take(gameId, actorId);
      try {
        return await this.load(gameRow, {
          gameId,
          actorId,
          holds,
          onAnotherWriter,
        });
      } catch (error) {
        if (holds) await giveBack(this.pool, gameId, actorId);
        throw error;
      }
    } finally {
      this.opening.delete(gameId);
    }
  }

  /**
   * Load a game that has been taken, and make its actor. Everything that is saved is read here, after the take,
   * when nobody else can add to it.
   */
  private async load(
    gameRow: NonNullable<Awaited<ReturnType<typeof loadGameRow>>>,
    {
      gameId,
      actorId,
      holds,
      onAnotherWriter,
    }: {
      readonly gameId: string;
      readonly actorId: string;
      readonly holds: boolean;
      readonly onAnotherWriter: () => void;
    },
  ): Promise<GameActor> {
    const state = await loadGameState(this.pool, gameId);
    // The reaction log's counts, so its caps hold across passivation (D34). A fresh game has none,
    // and skips the read.
    const reactions =
      state === null ? undefined : await loadReactionCounts(this.pool, gameId);
    const hands = await loadHands(this.pool, gameId, handSeqsOf(state?.board));
    return new GameActor(
      gameId,
      {
        ...hydrateGame(
          gameRow.snapshot,
          state,
          gameRow.roomName,
          reactions,
          hands,
        ),
        inviteCode: gameRow.inviteCode,
      },
      createPgPersistence(this.pool, {
        id: actorId,
        found: savedRowOf(state),
        holds,
      }),
      this.now,
      this.actorOptions,
      this.pushEmitter,
      this.analytics,
      onAnotherWriter,
    );
  }
}
