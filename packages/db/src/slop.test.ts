/**
 * The Slop tables against real Postgres (design/slop/ARCHITECTURE.md section 5; DESIGN.md D38). Every
 * role is taken in turn and held to its part: the API writes the waiting rooms and the asks, the maker
 * writes its jobs, its calls and its heartbeat, and neither can do the other's (INV-7). The letters of
 * a puzzle being made are in `slop_jobs.work`, which the API has no grant to read (INV-6).
 *
 * No silent skips (repo rule): with no Docker the suite fails.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import type { PoolClient, QueryResult } from "pg";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { scanSql } from "../../../deploy/migration-guard.mjs";
import { applyMigrations, migrationsFolder } from "./migrator";
import { endPools, stopContainer } from "./testing";

const API_TABLES = [
  "slop_asks",
  "slop_paintings",
  "slop_people",
  "slop_rooms",
] as const;
const MAKER_TABLES = [
  "slop_calls",
  "slop_endings",
  "slop_jobs",
  "slop_maker",
] as const;
const TABLES = [...API_TABLES, ...MAKER_TABLES].sort();

let container: StartedPostgreSqlContainer;
let pool: Pool;
const mara = randomUUID();
const ivo = randomUUID();

const DENIED = /permission denied/i;

/** Run `fn` on a connection of its own whose role is `role`. */
async function as<T>(
  role: string,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query(`set role "${role}"`);
    return await fn(client);
  } finally {
    await client.query("reset role");
    client.release();
  }
}
const api = (sql: string, values: unknown[] = []): Promise<QueryResult> =>
  as("crossy_api", (c) => c.query(sql, values));
const maker = (sql: string, values: unknown[] = []): Promise<QueryResult> =>
  as("crossy_slop", (c) => c.query(sql, values));

const token = (): string => randomBytes(16).toString("base64url");

async function room(host = mara): Promise<string> {
  const { rows } = await api(
    `insert into slop_rooms (token, host_id, created_at) values ($1, $2, now()) returning room_id`,
    [token(), host],
  );
  return (rows[0] as { room_id: string }).room_id;
}

async function ask(
  roomId: string,
  {
    by = mara,
    words = "shrimp law" as string | null,
    size = 9,
    level = "easy",
  } = {},
): Promise<string> {
  const { rows } = await api(
    `insert into slop_asks (room_id, asked_by, words, size, level, asked_at)
     values ($1, $2, $3, $4, $5, now()) returning ask_id`,
    [roomId, by, words, size, level],
  );
  return (rows[0] as { ask_id: string }).ask_id;
}

/** A puzzle that landed and whose ending a maker has taken up. */
async function ending(
  roomId?: string,
): Promise<{ puzzleId: string; askId: string }> {
  const askId = await ask(roomId ?? (await room()));
  const { rows } = await api(
    "insert into puzzles (data, made_by) values ('{}', 'slop') returning puzzle_id",
  );
  const puzzleId = (rows[0] as { puzzle_id: string }).puzzle_id;
  await api(
    "update slop_asks set ended_at = now(), ended_how = 'landed', puzzle_id = $2 where ask_id = $1",
    [askId, puzzleId],
  );
  await maker(
    `insert into slop_endings (puzzle_id, ask_id, leased_until)
     select puzzle_id, ask_id, now() + interval '20 seconds' from slop_asks where ask_id = $1`,
    [askId],
  );
  return { puzzleId, askId };
}

/** What a maker does to take an ask up: one row, and whoever gets it in has the ask. */
const CLAIM = `insert into slop_jobs (ask_id, state, leased_until)
  values ($1, 'words', now() + interval '20 seconds') on conflict do nothing returning ask_id`;
/** And to take up one whose maker has gone. */
const RECLAIM = `update slop_jobs set leased_until = now() + interval '20 seconds'
  where ask_id = $1 and finished_at is null and (leased_until is null or leased_until < now())
  returning ask_id`;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16-alpine").start();
  await applyMigrations(container.getConnectionUri());
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await pool.query(
    "insert into users (user_id, display_name) values ($1, 'Mara'), ($2, 'Ivo')",
    [mara, ivo],
  );
}, 180_000);

afterAll(async () => {
  await endPools(pool);
  await stopContainer(container);
}, 60_000);

beforeEach(async () => {
  await pool.query("delete from slop_rooms");
  await pool.query("delete from slop_calls");
  await pool.query("delete from slop_endings");
});

describe("what each role may do (INV-7)", () => {
  it("INV-7: the api role keeps the waiting rooms, and changes only what changes", async () => {
    const roomId = await room();
    const askId = await ask(roomId);
    await api(
      "insert into slop_people (room_id, user_id, joined_at, seen_at) values ($1, $2, now(), now())",
      [roomId, ivo],
    );
    await as("crossy_api", async (c) => {
      await c.query("begin");
      await c.query("select 1 from slop_rooms where room_id = $1 for update", [
        roomId,
      ]);
      await c.query(
        "update slop_people set seen_at = now(), start_ask = $1, start_cell = 4",
        [askId],
      );
      await c.query("update slop_asks set words_private = true");
      await c.query(
        "update slop_asks set words = null, ended_at = now(), ended_how = 'stopped'",
      );
      await c.query("update slop_rooms set closed_at = now()");
      await c.query("delete from slop_people where user_id = $1", [ivo]);
      await c.query("commit");
    });
    for (const [table, column] of [
      ["slop_rooms", "token"],
      ["slop_rooms", "host_id"],
      ["slop_people", "joined_at"],
      ["slop_asks", "asked_by"],
      ["slop_asks", "asked_at"],
      ["slop_asks", "size"],
      ["slop_asks", "level"],
      ["slop_paintings", "squares"],
    ])
      await expect(
        api(`update ${table} set ${column} = ${column}`),
        `${table}.${column}`,
      ).rejects.toThrow(DENIED);
    await api("delete from slop_rooms where room_id = $1", [roomId]);
  });

  it("INV-6: the api role reads a job but never the maker's work", async () => {
    const askId = await ask(await room());
    await maker(CLAIM, [askId]);
    await maker("update slop_jobs set work = $1", [{ words: ["PIGEON"] }]);
    await api(
      `select ask_id, state, leased_until, tries_by_step, checked, names_someone, title, idea, turned,
              patterns, mask, failed, finished_at, document from slop_jobs`,
    );
    for (const sql of [
      "select work from slop_jobs",
      "select * from slop_jobs",
      "select j from slop_jobs j",
      "select to_jsonb(j) from slop_jobs j",
      "select 1 from slop_jobs where work is not null",
      "select ask_id from slop_jobs order by work",
    ])
      await expect(api(sql), sql).rejects.toThrow(DENIED);
  });

  it("INV-6: the api role reads a puzzle's show, and not whether one is being made or came to nothing", async () => {
    const { puzzleId } = await ending();
    await maker(
      "update slop_endings set show = '{}', finished_at = now() where puzzle_id = $1",
      [puzzleId],
    );
    expect(
      (await api("select puzzle_id, show from slop_endings")).rows,
    ).toEqual([{ puzzle_id: puzzleId, show: {} }]);
    for (const sql of [
      "select * from slop_endings",
      "select e from slop_endings e",
      "select 1 from slop_endings where finished_at is null",
      "select work from slop_endings",
      "select leased_until from slop_endings",
      "select tries_by_step from slop_endings",
      "select ask_id from slop_endings",
      "delete from slop_endings",
      "update slop_endings set show = null",
    ])
      await expect(api(sql), sql).rejects.toThrow(DENIED);
  });

  it("INV-7: the api role writes nothing of the maker's", async () => {
    const askId = await ask(await room());
    await maker(CLAIM, [askId]);
    for (const table of MAKER_TABLES) {
      await api(`select count(*) from ${table}`);
      for (const sql of [
        `insert into ${table} default values`,
        `delete from ${table}`,
      ])
        await expect(api(sql), sql).rejects.toThrow(DENIED);
    }
    for (const sql of [
      "update slop_jobs set state = 'done'",
      "update slop_calls set ms = 1",
      "update slop_maker set beat_at = now()",
      "select ask_id from slop_jobs for update",
    ])
      await expect(api(sql), sql).rejects.toThrow(DENIED);
  });

  it("INV-7: the maker reads the asks, writes its own four tables, and has nothing else", async () => {
    const askId = await ask(await room());
    const asks = await maker(
      "select ask_id, words, size, level from slop_asks where ended_at is null",
    );
    expect(asks.rows).toEqual([
      { ask_id: askId, words: "shrimp law", size: 9, level: "easy" },
    ]);
    await maker(CLAIM, [askId]);
    await maker(
      `update slop_jobs set state = 'grid', checked = true, title = 'Shrimp Law',
         patterns = $1, work = $2, tries_by_step = '{"words": 1}'`,
      [
        JSON.stringify([{ n: 1, mask: ["..#"] }]),
        JSON.stringify({ rows: ["ZQX"] }),
      ],
    );
    await maker(
      `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended)
       values ($1, 'words', 'pinned', 900, 80, 0, 1200, 'ok')`,
      [askId],
    );
    const beat = `insert into slop_maker (beat_at) values (now())
      on conflict (one) do update set beat_at = excluded.beat_at`;
    await maker(beat);
    await maker(beat);

    const { rows } = await pool.query<{ name: string }>(
      `select relname as name from pg_class
        where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'm', 'p')`,
    );
    expect(rows.length).toBeGreaterThan(20);
    const own: readonly string[] = MAKER_TABLES;
    for (const { name } of rows) {
      if (!own.includes(name) && name !== "slop_asks")
        await expect(
          maker(`select 1 from "${name}"`),
          `select from ${name}`,
        ).rejects.toThrow(DENIED);
      if (own.includes(name)) continue;
      for (const sql of [
        `insert into "${name}" default values`,
        `delete from "${name}"`,
      ])
        await expect(maker(sql), sql).rejects.toThrow(DENIED);
    }
    await expect(
      maker("update slop_asks set ended_at = now(), ended_how = 'failed'"),
    ).rejects.toThrow(DENIED);
    // The three it must not see, by name.
    for (const table of ["users", "games", "puzzles"])
      await expect(maker(`select 1 from ${table}`), table).rejects.toThrow(
        DENIED,
      );
  });

  it("INV-7: the maker corrects what a call cost, and nothing else of it; the api role reads it", async () => {
    const askId = await ask(await room());
    await maker(
      `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd)
       values ($1, 'words', 'pinned', 0, 0, 0, 0, 'begun', 0.4)`,
      [askId],
    );
    await maker(
      `update slop_calls set tokens_in = 900, tokens_out = 80, tokens_cached = 10, ms = 1200,
              ended = 'done', usd = 0.0123456`,
    );
    const { rows } = await api("select usd::float8 as usd from slop_calls");
    expect(rows).toEqual([{ usd: 0.012346 }]);
    for (const sql of [
      "update slop_calls set at = now()",
      "update slop_calls set ask_id = gen_random_uuid()",
      "update slop_calls set model = 'other'",
      "delete from slop_calls",
    ])
      await expect(maker(sql), sql).rejects.toThrow(DENIED);
    await expect(api("update slop_calls set usd = 0")).rejects.toThrow(DENIED);
  });

  it("INV-7: the session and authenticated roles get nothing", async () => {
    for (const role of ["crossy_session", "authenticated"])
      for (const table of TABLES)
        for (const sql of [
          `select 1 from ${table}`,
          `insert into ${table} default values`,
          `delete from ${table}`,
        ])
          await expect(
            as(role, (c) => c.query(sql)),
            `${role}: ${sql}`,
          ).rejects.toThrow(DENIED);
  });

  it("carries the deny-all RLS tripwire on each, which the maker's role stands above (section 7)", async () => {
    const { rows } = await pool.query<{ relname: string }>(
      "select relname from pg_class where relrowsecurity and relname = any($1) order by relname",
      [TABLES],
    );
    expect(rows.map((r) => r.relname)).toEqual(TABLES);
    const { rows: roles } = await pool.query(
      `select rolcanlogin, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb
         from pg_roles where rolname = 'crossy_slop'`,
    );
    expect(roles).toEqual([
      {
        rolcanlogin: false,
        rolbypassrls: true,
        rolsuper: false,
        rolcreaterole: false,
        rolcreatedb: false,
      },
    ]);
  });
});

describe("the rules the database holds (ARCHITECTURE.md section 5)", () => {
  it("one ask runs for a person, whichever waiting room it is in", async () => {
    const [first, second] = [await room(), await room()];
    const askId = await ask(first);
    await expect(ask(second)).rejects.toThrow(/slop_asks_running_person_key/);
    await api(
      "update slop_asks set ended_at = now(), ended_how = 'failed' where ask_id = $1",
      [askId],
    );
    await ask(second);
  });

  it("one ask runs in a waiting room, whoever asked", async () => {
    const roomId = await room();
    await ask(roomId);
    await expect(ask(roomId, { by: ivo })).rejects.toThrow(
      /slop_asks_running_room_key/,
    );
  });

  it("two asks at one moment: one runs", async () => {
    const [first, second] = [await room(), await room()];
    const both = await Promise.allSettled([ask(first), ask(second)]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("takes words of 3 to 140 characters, counted as people count them, two sizes and three levels", async () => {
    for (const [given, broken] of [
      [{ words: "ox" }, "slop_asks_words"],
      [{ words: "a".repeat(141) }, "slop_asks_words"],
      // Words go when their account does, and then nothing runs.
      [{ words: null }, "slop_asks_running_words"],
      [{ size: 11 }, "slop_asks_size"],
      [{ level: "fiendish" }, "slop_asks_level"],
    ] as const)
      await expect(ask(await room(), given)).rejects.toThrow(broken);
    await ask(await room(), { words: "🐦".repeat(140), size: 15 });
  });

  it("an ask that ended says how, and one that landed says where", async () => {
    const askId = await ask(await room());
    const end = (set: string) =>
      api(`update slop_asks set ${set} where ask_id = $1`, [askId]);
    await expect(end("ended_at = now()")).rejects.toThrow("slop_asks_ended");
    await expect(end("ended_how = 'stopped'")).rejects.toThrow(
      "slop_asks_ended",
    );
    await expect(end("ended_at = now(), ended_how = 'bored'")).rejects.toThrow(
      "slop_asks_ended_how",
    );
    await expect(end("ended_at = now(), ended_how = 'landed'")).rejects.toThrow(
      "slop_asks_landed",
    );
  });

  it("a waiting room's token is 22 characters of base64url, and nobody else's", async () => {
    const add = (value: string) =>
      api(
        "insert into slop_rooms (token, host_id, created_at) values ($1, $2, now())",
        [value, mara],
      );
    await expect(add("short")).rejects.toThrow("slop_rooms_token");
    await expect(add(`${"a".repeat(21)}+`)).rejects.toThrow("slop_rooms_token");
    const one = token();
    await add(one);
    await expect(add(one)).rejects.toThrow("slop_rooms_token_key");
  });

  it("a starting square comes with the ask it was picked in", async () => {
    const roomId = await room();
    await expect(
      api(
        `insert into slop_people (room_id, user_id, joined_at, seen_at, start_cell)
         values ($1, $2, now(), now(), 4)`,
        [roomId, ivo],
      ),
    ).rejects.toThrow("slop_people_start");
  });

  it("a finished job has a puzzle, a failed one a reason, and there is one heartbeat", async () => {
    const askId = await ask(await room());
    await maker(CLAIM, [askId]);
    const set = (sql: string) => maker(`update slop_jobs set ${sql}`);
    await expect(set("state = 'thinking'")).rejects.toThrow("slop_jobs_state");
    await expect(set("state = 'done', finished_at = now()")).rejects.toThrow(
      "slop_jobs_done",
    );
    await expect(set("state = 'failed', finished_at = now()")).rejects.toThrow(
      "slop_jobs_failed",
    );
    await expect(
      set("state = 'failed', failed = 'tired', finished_at = now()"),
    ).rejects.toThrow("slop_jobs_failed_why");
    await expect(set("state = 'failed', failed = 'refused'")).rejects.toThrow(
      "slop_jobs_finished",
    );
    await set("state = 'failed', failed = 'refused', finished_at = now()");
    await expect(
      maker("insert into slop_maker (one, beat_at) values (false, now())"),
    ).rejects.toThrow("slop_maker_one");
  });

  it("a puzzle has one ending, which has a show only once it is finished, and keeps it when its waiting room goes", async () => {
    const roomId = await room();
    const { puzzleId, askId } = await ending(roomId);
    await expect(
      maker("insert into slop_endings (puzzle_id, ask_id) values ($1, $2)", [
        puzzleId,
        askId,
      ]),
    ).rejects.toThrow("slop_endings_pkey");
    await expect(maker("update slop_endings set show = '{}'")).rejects.toThrow(
      "slop_endings_show",
    );
    await maker("update slop_endings set show = '{}', finished_at = now()");
    await api("delete from slop_rooms where room_id = $1", [roomId]);
    expect((await pool.query("select 1 from slop_endings")).rowCount).toBe(1);
    await pool.query("delete from puzzles where puzzle_id = $1", [puzzleId]);
    expect((await pool.query("select 1 from slop_endings")).rowCount).toBe(0);
  });

  it("an ask stages no ending until it says so", async () => {
    await ask(await room());
    const { rows } = await api("select stages_ending from slop_asks");
    expect(rows).toEqual([{ stages_ending: false }]);
    await expect(
      api("update slop_asks set stages_ending = true"),
    ).rejects.toThrow(DENIED);
  });

  it("the query in deploy/README.md says what was spent", async () => {
    const readme = readFileSync(
      fileURLToPath(new URL("../../../deploy/README.md", import.meta.url)),
      "utf8",
    );
    const query = /\*\*What it has spent\.\*\*.*?```sql\n(.*?)```/s.exec(
      readme,
    );
    for (const [usd, ended, at] of [
      ["0.25", "done", "now()"],
      ["0.40", "begun", "now() - interval '6 minutes'"],
      [null, "done", "now()"],
      ["9.00", "done", "now() - interval '40 days'"],
    ])
      await maker(
        `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd, at)
         values (gen_random_uuid(), 'words', 'pinned', 1, 1, 0, 1, $1, $2, ${at})`,
        [ended, usd],
      );
    expect((await api(query![1]!)).rows).toEqual([
      {
        last_24_hours: "0.65",
        this_month: expect.any(String),
        puzzles_24_hours: "3",
        puzzles_this_month: expect.any(String),
        calls_with_no_price: "1",
        calls_never_heard_of: "1",
      },
    ]);
  });

  it("what a call cost is a number of dollars that takes nothing off, or is not known", async () => {
    const add = (usd: string | null) =>
      maker(
        `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd)
         values (gen_random_uuid(), 'words', 'pinned', 1, 1, 0, 1, 'done', $1)`,
        [usd],
      );
    await add(null);
    await add("0");
    for (const bad of ["-0.01", "NaN"])
      await expect(add(bad), bad).rejects.toThrow("slop_calls_usd");
  });

  it("puzzles.made_by is null or slop", async () => {
    const add = (madeBy: string | null) =>
      api("insert into puzzles (data, made_by) values ('{}', $1)", [madeBy]);
    await add(null);
    await add("slop");
    await expect(add("a person")).rejects.toThrow("puzzles_made_by");
  });

  it("everything of a waiting room goes with it but the calls, and nothing goes with a person", async () => {
    const roomId = await room();
    const askId = await ask(roomId);
    await maker(CLAIM, [askId]);
    await maker(
      `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended)
       values ($1, 'words', 'pinned', 1, 1, 0, 1, 'ok')`,
      [askId],
    );
    await api("delete from slop_rooms where room_id = $1", [roomId]);
    for (const table of ["slop_asks", "slop_people", "slop_jobs"])
      expect((await pool.query(`select 1 from ${table}`)).rowCount, table).toBe(
        0,
      );
    expect((await pool.query("select 1 from slop_calls")).rowCount).toBe(1);

    const { rows } = await pool.query<{ confdeltype: string }>(
      `select distinct confdeltype from pg_constraint
        where contype = 'f' and confrelid = 'users'::regclass
          and conrelid::regclass::text = any($1)`,
      [TABLES],
    );
    expect(rows.map((r) => r.confdeltype)).toEqual(["a"]);
  });
});

describe("taking an ask up", () => {
  it("two makers after one ask: one gets it", async () => {
    for (let round = 0; round < 10; round += 1) {
      await pool.query("delete from slop_rooms");
      const askId = await ask(await room());
      const claims = await Promise.all([
        maker(CLAIM, [askId]),
        maker(CLAIM, [askId]),
      ]);
      expect(claims.map((c) => c.rowCount).sort()).toEqual([0, 1]);
    }
  });

  it("the second waits for the first to say, and gets nothing", async () => {
    const askId = await ask(await room());
    const [one, two] = [await pool.connect(), await pool.connect()];
    try {
      for (const c of [one, two]) await c.query("set role crossy_slop");
      await one.query("begin");
      expect((await one.query(CLAIM, [askId])).rowCount).toBe(1);
      const second = two.query(CLAIM, [askId]);
      await one.query("commit");
      expect((await second).rowCount).toBe(0);
    } finally {
      for (const c of [one, two]) {
        await c.query("reset role");
        c.release();
      }
    }
  });

  it("two makers after a lease that ran out: one gets it, and nobody before then", async () => {
    const askId = await ask(await room());
    await maker(CLAIM, [askId]);
    expect((await maker(RECLAIM, [askId])).rowCount).toBe(0);
    await maker(
      "update slop_jobs set leased_until = now() - interval '1 second'",
    );
    const claims = await Promise.all([
      maker(RECLAIM, [askId]),
      maker(RECLAIM, [askId]),
    ]);
    expect(claims.map((c) => c.rowCount).sort()).toEqual([0, 1]);
  });
});

describe("the migration and the login", () => {
  const deploy = (file: string): string =>
    fileURLToPath(new URL(`../../../deploy/${file}`, import.meta.url));

  it.each(["0023_slop", "0025_slop_spending", "0046_slop_endings"])(
    "%s trips the guard on its grants alone",
    (file) => {
      const text = readFileSync(`${migrationsFolder}/${file}.sql`, "utf8");
      const rest = text
        .split("--> statement-breakpoint")
        .filter((s) => !/^\s*(--.*\n\s*)*GRANT\b/.test(s))
        .join(";");
      expect(scanSql(text)).toEqual(["UPDATE"]);
      expect(scanSql(rest)).toEqual([]);
    },
  );

  it("deploy/bind-slop-role.sql gives the maker a login and touches no other role's", async () => {
    for (const role of ["crossy_api", "crossy_session"])
      await pool.query(`alter role ${role} with login password 'theirs'`);
    const others = async () =>
      (
        await pool.query(
          "select rolname, rolpassword, rolcanlogin from pg_authid where rolname <> 'crossy_slop' order by 1",
        )
      ).rows;
    const before = await others();
    await container.copyFilesToContainer([
      { source: deploy("bind-slop-role.sql"), target: "/tmp/bind.sql" },
    ]);
    const run = (...set: string[]) =>
      container.exec([
        "psql",
        "-U",
        container.getUsername(),
        "-d",
        container.getDatabase(),
        ...set,
        "-f",
        "/tmp/bind.sql",
      ]);
    // With no password named nothing happens.
    expect((await run()).exitCode).not.toBe(0);
    expect((await run("-v", "slop_password=")).exitCode).not.toBe(0);
    const done = await run("-v", "slop_password=it's a 'secret'");
    expect(done.exitCode, done.output).toBe(0);
    expect(done.output).not.toContain("secret");
    expect(await others()).toEqual(before);

    const own = new Pool({
      host: container.getHost(),
      port: container.getPort(),
      database: container.getDatabase(),
      user: "crossy_slop",
      password: "it's a 'secret'",
    });
    try {
      const { rows } = await own.query("select current_user as me");
      expect(rows).toEqual([{ me: "crossy_slop" }]);
      await own.query("select 1 from slop_asks");
      await expect(own.query("select 1 from users")).rejects.toThrow(DENIED);
    } finally {
      await endPools(own);
    }
  });
});
