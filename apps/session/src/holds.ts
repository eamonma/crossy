// Which process has a game (DESIGN.md §9; INV-7). Two processes of the session run for some seconds at every
// deploy, and only one may take letters for a game. So a process takes a game before it loads it, has it alone
// for as long as the game is open there, and gives it back once the last of it is saved.
//
// A process says that it is alive for LEASE_MS more, every RENEW_MS. Once its time has passed, another may take
// its games, by the database's clock. Until one does they are still its own, however late it says so again. So
// a process that was paused, or that could not reach the database, loses only a game that somebody else has
// opened meanwhile, and it learns that from its next save, which names the actor that took the game
// (`isStillHeld`).
//
// A database that does not have the two tables yet (0048) has nobody to ask: `take` then says "unguarded", and
// the rule in writer.ts about who saved last is all there is, as before.

import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";

/** How long after it last said so a process is taken to be alive: what a hard kill keeps its games shut for. */
export const LEASE_MS = 15_000;
/** How often a process says that it is alive. Two can go missing before anybody may take its games. */
export const RENEW_MS = 5_000;

/**
 * What came of taking a game: it is this process's, another process has it, or the database has no place to
 * say so.
 */
export type Take = "taken" | "elsewhere" | "unguarded";

/** A game that another process had for longer than could be waited for. Whoever asked can ask again. */
export class HeldElsewhereError extends Error {
  constructor(readonly gameId: string) {
    super(`game ${gameId} is held by another process (INV-7)`);
    this.name = "HeldElsewhereError";
  }
}

const SAY_ALIVE = `
  insert into session_processes (process_id, alive_until)
  values ($1, now() + $2 * interval '1 millisecond')
  on conflict (process_id) do update set alive_until = excluded.alive_until`;

/**
 * Take a game nobody has, one this process has for an actor it no longer runs, or one whose process is no longer
 * alive. The process's own row is made with it when it is not there, since a game cannot be held without one.
 */
const TAKE = `
  with alive as (
    insert into session_processes (process_id, alive_until)
    values ($2, now() + $4 * interval '1 millisecond')
    on conflict (process_id) do nothing)
  insert into game_holders as held (game_id, process_id, actor_id)
  values ($1, $2, $3)
  on conflict (game_id) do update
    set process_id = excluded.process_id, actor_id = excluded.actor_id
  where held.process_id = excluded.process_id
     or not exists (
       select from session_processes p
        where p.process_id = held.process_id and p.alive_until > now())`;

/** Forget the processes that were killed and did not end, with what they had. Two that start at once may both. */
const FORGET_KILLED =
  "delete from session_processes where alive_until < now() - interval '1 day'";

/** One process's hold on the games it has open. */
export class GameHolds {
  readonly processId = randomUUID();
  private timer: ReturnType<typeof setInterval> | null = null;
  /** What was last said to the database, so that `end` comes after it. */
  private saying: Promise<void> = Promise.resolve();

  constructor(private readonly pool: Pool) {}

  /** Say that this process is alive, now and every so often: one timer, whatever the number of games. */
  start(): void {
    void logged("forgetting processes that were killed", () =>
      this.pool.query(FORGET_KILLED),
    );
    this.sayAlive();
    this.timer = setInterval(() => this.sayAlive(), RENEW_MS);
    this.timer.unref?.();
  }

  private sayAlive(): void {
    this.saying = this.saying
      .then(() => this.pool.query(SAY_ALIVE, [this.processId, LEASE_MS]))
      .then(
        () => undefined,
        (error: unknown) => {
          if (!isBeforeTables(error))
            console.error("saying that this process is alive failed:", error);
        },
      );
  }

  /** Try once to take a game for this actor, which alone can then save it. */
  async take(gameId: string, actorId: string): Promise<Take> {
    try {
      const { rowCount } = await this.pool.query(TAKE, [
        gameId,
        this.processId,
        actorId,
        LEASE_MS,
      ]);
      return rowCount === 0 ? "elsewhere" : "taken";
    } catch (error) {
      if (isBeforeTables(error)) return "unguarded";
      throw error;
    }
  }

  /** The process ends: stop saying that it is alive, and leave every game it still has to whoever wants it. */
  async end(): Promise<void> {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    await this.saying;
    await logged("leaving this process's games", () =>
      this.pool.query("delete from session_processes where process_id = $1", [
        this.processId,
      ]),
    );
  }
}

/**
 * Give a game back once its last save is done, and say whether it was this actor's to give. It never rejects: a
 * game that could not be given back stays shut to other processes until this one ends, and can be opened again
 * here.
 */
export async function giveBack(
  pool: Pool,
  gameId: string,
  actorId: string,
): Promise<boolean> {
  const given = await logged(`giving back game ${gameId}`, () =>
    pool.query(
      "delete from game_holders where game_id = $1 and actor_id = $2",
      [gameId, actorId],
    ),
  );
  return given?.rowCount === 1;
}

/**
 * Whether this actor still has its game, asked inside the transaction of a save. The row is locked until the
 * save is over, so nobody takes the game half way: a take waits for the save, or the save finds it taken.
 */
export async function isStillHeld(
  client: PoolClient,
  gameId: string,
  actorId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    "select from game_holders where game_id = $1 and actor_id = $2 for share",
    [gameId, actorId],
  );
  return rowCount === 1;
}

/** Do this, and log a fault in place of it. */
async function logged<T>(
  what: string,
  act: () => Promise<T>,
): Promise<T | undefined> {
  try {
    return await act();
  } catch (error) {
    if (!isBeforeTables(error)) console.error(`${what} failed:`, error);
    return undefined;
  }
}

/** Postgres's undefined_table: this code is running before its migration. */
function isBeforeTables(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "42P01";
}
