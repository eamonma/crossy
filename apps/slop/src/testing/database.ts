// A throwaway Postgres for the maker's suites. The maker's own pool runs as `crossy_slop`, so a grant it
// lacks fails a test. The API's side of the tables is written by the database's owner: a person asks,
// stops, or deletes their account. No silent skips (repo rule): with no Docker the suite fails.
import { randomUUID } from "node:crypto";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Pool } from "pg";
import type { QueryResultRow } from "pg";
import { applyMigrations } from "@crossy/db";
import { endPools, stopContainer } from "@crossy/db/testing";
import type { Asked } from "@crossy/slop";

export const WORDS = "a quiet farm";

export interface Job {
  readonly state: string;
  readonly leased_until: Date | null;
  readonly tries_by_step: Record<string, number>;
  readonly checked: boolean;
  readonly names_someone: boolean;
  readonly title: string | null;
  readonly idea: string | null;
  readonly turned: string | null;
  readonly patterns: { n: number; mask: string[] }[];
  readonly mask: string[] | null;
  readonly failed: string | null;
  readonly finished_at: Date | null;
  readonly document: unknown;
  readonly work: Record<string, unknown> | null;
}

export interface Ending {
  readonly ask_id: string;
  readonly leased_until: Date | null;
  readonly tries_by_step: Record<string, number>;
  readonly finished_at: Date | null;
  readonly show: { readonly events: readonly { turn: number }[] } | null;
  readonly work: Record<string, unknown> | null;
}

/** What the API has a grant on, but for the finished puzzle, as one text to look for a secret in. */
export const readable = (job: Job): string =>
  JSON.stringify({ ...job, work: undefined, document: undefined });

export interface Database {
  /** How the maker connects, by itself: the role is in the address. */
  readonly url: string;
  /** The maker's own pool. */
  readonly pool: Pool;
  rows<T extends QueryResultRow>(sql: string, values?: unknown[]): Promise<T[]>;
  /** Somebody new asks, `ago` milliseconds ago. */
  ask(more?: Partial<Asked> & { readonly ago?: number }): Promise<string>;
  /** What the API does with a puzzle that is done, `ago` milliseconds ago. Its id in the asker's library. */
  land(
    askId: string,
    more?: { readonly stages?: boolean; readonly ago?: number },
  ): Promise<string>;
  ending(puzzleId: string): Promise<Ending | undefined>;
  end(askId: string, how?: "stopped" | "failed", ago?: number): Promise<void>;
  /** What deleting an account does here. */
  erase(askId: string): Promise<void>;
  job(askId: string): Promise<Job | undefined>;
  calls(
    askId: string,
  ): Promise<{ step: string; model: string; ended: string }[]>;
  /** As if this long had gone by since a lease was last renewed. */
  age(askId: string, ms: number): Promise<void>;
  clear(): Promise<void>;
  stop(): Promise<void>;
}

export async function startDatabase(): Promise<Database> {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer(
    "postgres:16-alpine",
  ).start();
  const owner = new Pool({ connectionString: container.getConnectionUri() });
  await applyMigrations(container.getConnectionUri());
  // As deploy/bind-slop-role.sql does.
  await owner.query("alter role crossy_slop with login password 'maker'");
  const address = new URL(container.getConnectionUri());
  address.username = "crossy_slop";
  address.password = "maker";
  const url = address.href;
  const pool = new Pool({ connectionString: url, max: 8 });
  pool.on("error", () => undefined);
  const rows = async <T extends QueryResultRow>(
    sql: string,
    values: unknown[] = [],
  ): Promise<T[]> => (await owner.query<T>(sql, values)).rows;

  return {
    url,
    pool,
    rows,
    async ask({ words = WORDS, size = 9, level = "easy", ago = 0 } = {}) {
      const person = randomUUID();
      await rows(
        "insert into users (user_id, display_name) values ($1, 'Mara')",
        [person],
      );
      const [row] = await rows<{ ask_id: string }>(
        `with room as (
           insert into slop_rooms (token, host_id, created_at)
           values ($1, $2, now()) returning room_id)
         insert into slop_asks (room_id, asked_by, words, size, level, asked_at)
         select room_id, $2, $3, $4, $5, clock_timestamp() - $6 * interval '1 millisecond' from room
         returning ask_id`,
        [
          randomUUID().replaceAll("-", "").slice(0, 22),
          person,
          words,
          size,
          level,
          ago,
        ],
      );
      return row!.ask_id;
    },
    async land(askId, { stages = true, ago = 0 } = {}) {
      const [puzzle] = await rows<{ puzzle_id: string }>(
        "insert into puzzles (data, made_by) values ('{}', 'slop') returning puzzle_id",
      );
      await rows(
        `update slop_asks set ended_how = 'landed', puzzle_id = $2, stages_ending = $3,
                ended_at = clock_timestamp() - $4 * interval '1 millisecond' where ask_id = $1`,
        [askId, puzzle!.puzzle_id, stages, ago],
      );
      return puzzle!.puzzle_id;
    },
    async ending(puzzleId) {
      const [ending] = await rows<Ending & QueryResultRow>(
        "select * from slop_endings where puzzle_id = $1",
        [puzzleId],
      );
      return ending;
    },
    async end(askId, how = "stopped", ago = 0) {
      await rows(
        `update slop_asks set ended_how = $2, ended_at = now() - $3 * interval '1 millisecond'
          where ask_id = $1`,
        [askId, how, ago],
      );
    },
    async erase(askId) {
      await rows(
        `update slop_asks set words = null, ended_at = coalesce(ended_at, now()),
                ended_how = coalesce(ended_how, 'stopped') where ask_id = $1`,
        [askId],
      );
    },
    async job(askId) {
      const [job] = await rows<Job & QueryResultRow>(
        "select * from slop_jobs where ask_id = $1",
        [askId],
      );
      return job;
    },
    calls: (askId) =>
      rows(
        "select step, model, ended from slop_calls where ask_id = $1 order by call_id",
        [askId],
      ),
    async age(askId, ms) {
      await rows(
        "update slop_jobs set leased_until = leased_until - $2 * interval '1 millisecond' where ask_id = $1",
        [askId, ms],
      );
      await rows(
        "update slop_endings set leased_until = leased_until - $2 * interval '1 millisecond' where ask_id = $1",
        [askId, ms],
      );
    },
    async clear() {
      await rows("delete from slop_rooms");
      await rows("delete from slop_calls");
      await rows("delete from slop_endings");
      await rows("delete from slop_maker");
    },
    async stop() {
      await endPools(pool, owner);
      await stopContainer(container);
    },
  };
}
