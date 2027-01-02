/**
 * Schema + roles + RLS conformance against real Postgres (ROADMAP Wave 1.1f;
 * DESIGN.md §7, §9; §11).
 *
 * Applies the committed Drizzle migrations to a throwaway container and asserts the
 * data model DESIGN.md §9 specifies: the seven tables and their keys, single-writer
 * ownership enforced by least-privilege Postgres roles (INV-7), the append-only
 * immutability of `cell_events` (§9), the session service's read-coupling contract
 * (§9), and the deny-all RLS tripwire (§7). The assertions are the spec; the schema
 * is written to satisfy them (DESIGN.md §11: the spec is the failing test).
 *
 * No silent skips (repo rule): the container start is required. If the Docker daemon
 * is unreachable the suite FAILS with a clear message rather than skipping, because a
 * skipped infra test reads as a passing one.
 */
import { createHash, randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { endPools, stopContainer } from "./testing";
import { applyMigrations } from "./migrator";
import * as schema from "./schema";

// Image pinned for determinism; pre-pulled in CI/dev before the run.
const POSTGRES_IMAGE = "postgres:16-alpine";
const BOOT_TIMEOUT_MS = 180_000;

// The real tables (DESIGN.md §9), grouped by their single writer (INV-7).
const API_TABLES = [
  "users",
  "puzzles",
  "games",
  "memberships",
  "game_denylist",
  "game_picks",
  "screen_seats",
  "screen_pairings",
] as const;
const SESSION_TABLES = [
  "game_state",
  "cell_events",
  "cell_hands",
  "check_events",
  "check_vote_events",
  "reaction_events",
  "room_stays",
] as const;
const ALL_TABLES = [...API_TABLES, ...SESSION_TABLES];

let container: StartedPostgreSqlContainer;
let connectionString: string;
let pool: Pool;

// Seed identifiers, inserted once via the typed schema (which doubles as a proof that
// src/schema.ts matches the generated DDL) and reused by the role tests.
const seed = {
  userId: randomUUID(),
  puzzleId: randomUUID(),
  gameId: randomUUID(),
};

/** Run `fn` on a dedicated connection whose current role is `role`, then reset. Role
 * names are trusted in-repo constants, so string interpolation is safe here. */
async function asRole<T>(
  role: string,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query(`SET ROLE "${role}"`);
    return await fn(client);
  } finally {
    try {
      await client.query("RESET ROLE");
    } catch {
      // connection is being discarded anyway
    }
    client.release();
  }
}

beforeAll(async () => {
  try {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  } catch (cause) {
    throw new Error(
      "Testcontainers could not start Postgres. This test requires a running " +
        "Docker daemon and does not skip when it is missing (repo rule: no silent " +
        "skips). Start Docker and re-run `pnpm test`.",
      { cause },
    );
  }
  connectionString = container.getConnectionUri();
  pool = new Pool({ connectionString });

  await applyMigrations(connectionString);

  // Seed one row per API-owned table through the typed schema. A successful insert
  // proves the Drizzle model in src/schema.ts maps onto the migrated columns.
  const db = drizzle(pool, { schema });
  await db.insert(schema.users).values({
    userId: seed.userId,
    displayName: "Ada",
    avatar: "https://example.test/ada.png",
    isAnonymous: false,
  });
  await db
    .insert(schema.puzzles)
    .values({ puzzleId: seed.puzzleId, data: { grid: "mini" } });
  await db.insert(schema.games).values({
    gameId: seed.gameId,
    puzzleId: seed.puzzleId,
    puzzleSnapshot: { cells: [] },
    inviteCode: "ABCDEFGH",
    createdBy: seed.userId,
    // Optional display name written through the typed schema, proving the expand-only
    // column round-trips (0002_games_name). Nullable, so unnamed games omit it entirely.
    name: "Seed game",
  });
  await db
    .insert(schema.memberships)
    .values({ gameId: seed.gameId, userId: seed.userId, role: "host" });
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await endPools(pool);
  await stopContainer(container);
}, 60_000);

describe("data model shape (DESIGN.md §9)", () => {
  it("creates every §9 table and drops the scaffold marker in the contract phase (INV-7)", async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
    );
    const names = rows.map((r) => r.table_name);
    for (const t of ALL_TABLES) expect(names).toContain(t);
    // Expand/contract: removing _scaffold_marker is exactly the contract phase (§9).
    expect(names).not.toContain("_scaffold_marker");
  });

  it("gives each table its DESIGN.md §9 key columns (INV-7)", async () => {
    const columnsOf = async (table: string): Promise<string[]> => {
      const { rows } = await pool.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = $1",
        [table],
      );
      return rows.map((r) => r.column_name);
    };
    // §9 names cell_events(game_id, seq, cell, user_id, value, pencil, at) exactly (D33).
    expect((await columnsOf("cell_events")).sort()).toEqual(
      ["at", "cell", "game_id", "pencil", "seq", "user_id", "value"].sort(),
    );
    // §9 names check_events(game_id, seq, user_id, at) exactly (D27): the cell-less twin.
    expect((await columnsOf("check_events")).sort()).toEqual(
      ["at", "game_id", "seq", "user_id"].sort(),
    );
    // §9 names check_vote_events(game_id, seq, kind, user_id, approve, vote_seq, electorate,
    // outcome, reason, at) exactly (D32): one row per vote lifecycle event.
    expect((await columnsOf("check_vote_events")).sort()).toEqual(
      [
        "approve",
        "at",
        "electorate",
        "game_id",
        "kind",
        "outcome",
        "reason",
        "seq",
        "user_id",
        "vote_seq",
      ].sort(),
    );
    // §9 game_state carries the board, last_seq, terminal timestamps, stats, and the
    // bounded command-id ring.
    expect(await columnsOf("game_state")).toEqual(
      expect.arrayContaining([
        "game_id",
        "status",
        "board",
        "last_seq",
        "first_fill_at",
        "completed_at",
        "abandoned_at",
        "stats",
        "recent_command_ids",
      ]),
    );
    // §9 games session identity, plus the expand-only optional display name (0002_games_name).
    expect(await columnsOf("games")).toEqual(
      expect.arrayContaining([
        "game_id",
        "puzzle_id",
        "puzzle_snapshot",
        "invite_code",
        "name",
        "created_by",
        "created_at",
      ]),
    );
    // §8 users identity mirror; PII columns present (nullable for tombstoning).
    expect(await columnsOf("users")).toEqual(
      expect.arrayContaining([
        "user_id",
        "display_name",
        "avatar",
        "is_anonymous",
      ]),
    );
  });

  it("adds cell_events.pencil as boolean NOT NULL DEFAULT false, so a pre-pencil row reads as ink (D33; INV-1)", async () => {
    const { rows } = await pool.query<{
      data_type: string;
      is_nullable: string;
      column_default: string | null;
    }>(
      `select data_type, is_nullable, column_default from information_schema.columns
        where table_schema = 'public' and table_name = 'cell_events' and column_name = 'pencil'`,
    );
    expect(rows).toEqual([
      { data_type: "boolean", is_nullable: "NO", column_default: "false" },
    ]);
  });

  it("makes (game_id, seq) unique on cell_events and (game_id, user_id) unique on memberships (INV-2, INV-7)", async () => {
    // §9: cell_events UNIQUE(game_id, seq) — here the composite primary key subsumes it.
    // memberships UNIQUE(game_id, user_id) — likewise the primary key.
    const pkCols = async (table: string): Promise<string[]> => {
      const { rows } = await pool.query<{ attname: string }>(
        `select a.attname
           from pg_constraint c
           join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
          where c.contype = 'p' and c.conrelid = $1::regclass
          order by a.attname`,
        [table],
      );
      return rows.map((r) => r.attname);
    };
    expect(await pkCols("cell_events")).toEqual(["game_id", "seq"]);
    // §9: check_events UNIQUE(game_id, seq) — the composite primary key subsumes it (D27).
    expect(await pkCols("check_events")).toEqual(["game_id", "seq"]);
    // §9: check_vote_events UNIQUE(game_id, seq) — the composite primary key subsumes it (D32).
    expect(await pkCols("check_vote_events")).toEqual(["game_id", "seq"]);
    expect(await pkCols("memberships")).toEqual(["game_id", "user_id"]);
    // §9: games.invite_code is a unique lookup key.
    const { rows: uniq } = await pool.query<{ n: string }>(
      `select count(*)::text as n from pg_constraint
        where contype = 'u' and conrelid = 'games'::regclass`,
    );
    expect(Number(uniq[0]?.n)).toBeGreaterThanOrEqual(1);
  });

  it("never cascades a user_id foreign key, so the event log survives tombstoning (INV-1, §8)", async () => {
    // confdeltype: 'a' no action, 'r' restrict, 'c' cascade, 'n' set null.
    const fkDeleteType = async (
      table: string,
      column: string,
    ): Promise<string> => {
      const { rows } = await pool.query<{ confdeltype: string }>(
        `select c.confdeltype
           from pg_constraint c
           join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
          where c.contype = 'f' and c.conrelid = $1::regclass and a.attname = $2`,
        [table, column],
      );
      return rows[0]?.confdeltype ?? "";
    };
    // The load-bearing rule: cell_events.user_id is ON DELETE NO ACTION (§9), so a
    // tombstoned user's id survives as attribution and INV-1 replay holds. check_events
    // carries the same rule (D27): the server-only check attribution outlives the account.
    expect(await fkDeleteType("cell_events", "user_id")).toBe("a");
    expect(await fkDeleteType("check_events", "user_id")).toBe("a");
    // check_vote_events carries the same tombstone rule (D32): a vote's server-only attribution
    // (proposer, voter) outlives the account, so replay stays deterministic (INV-1).
    expect(await fkDeleteType("check_vote_events", "user_id")).toBe("a");
    expect(await fkDeleteType("memberships", "user_id")).toBe("a");
    expect(await fkDeleteType("games", "created_by")).toBe("a");
    // game_id belongs to the game aggregate: cascade is the composition semantics.
    expect(await fkDeleteType("cell_events", "game_id")).toBe("c");
    expect(await fkDeleteType("check_events", "game_id")).toBe("c");
    expect(await fkDeleteType("check_vote_events", "game_id")).toBe("c");
    // A puzzle referenced by a game cannot be hard-deleted; the snapshot decouples it.
    expect(await fkDeleteType("games", "puzzle_id")).toBe("r");
  });

  it("enforces the value charset and invite-code format as defense in depth (INV-1)", async () => {
    // Values are normalized to ^[A-Z0-9]{1,10}$ at the engine boundary; the CHECK is a
    // backstop. A clear is value NULL and must be allowed.
    await expect(
      pool.query(
        `insert into cell_events (game_id, seq, cell, user_id, value) values ($1, 999, 0, $2, 'toolong1234')`,
        [seed.gameId, seed.userId],
      ),
    ).rejects.toThrow(/cell_events_value_charset/);
    await expect(
      pool.query(
        `insert into games (puzzle_id, puzzle_snapshot, invite_code, created_by) values ($1, '{}'::jsonb, 'lower123', $2)`,
        [seed.puzzleId, seed.userId],
      ),
    ).rejects.toThrow(/games_invite_code_format/);
  });
});

describe("single writer per table via least-privilege roles (INV-7; DESIGN.md §9)", () => {
  it("lets the api role write its five owned tables but NOT the session-owned tables (INV-7)", async () => {
    // Positive: api owns users — an insert succeeds under the api role.
    await asRole("crossy_api", (c) =>
      c.query("insert into users (user_id) values (gen_random_uuid())"),
    );
    // Negative: api may not write game_state or cell_events (session-owned).
    await expect(
      asRole("crossy_api", (c) =>
        c.query("insert into game_state (game_id) values (gen_random_uuid())"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_api", (c) =>
        c.query(
          "insert into cell_events (game_id, seq, cell, user_id) values (gen_random_uuid(), 1, 0, gen_random_uuid())",
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("lets the session role write game_state and cell_events but NOT the api-owned tables (INV-7)", async () => {
    // Positive: session owns game_state and cell_events.
    await asRole("crossy_session", async (c) => {
      await c.query(
        "insert into game_state (game_id, last_seq) values ($1, 1) on conflict (game_id) do nothing",
        [seed.gameId],
      );
      await c.query(
        "insert into cell_events (game_id, seq, cell, user_id, value) values ($1, 1, 0, $2, 'A')",
        [seed.gameId, seed.userId],
      );
    });
    // Negative: session may not write any API-owned table (INV-8 too: it never mutates
    // membership).
    for (const table of API_TABLES) {
      await expect(
        asRole("crossy_session", (c) =>
          c.query(`insert into "${table}" default values`),
        ),
      ).rejects.toThrow(/permission denied/i);
    }
  });

  it("keeps cell_events append-only: the session role cannot UPDATE or DELETE it (§9 immutability)", async () => {
    await expect(
      asRole("crossy_session", (c) =>
        c.query("update cell_events set value = 'Z'"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) => c.query("delete from cell_events")),
    ).rejects.toThrow(/permission denied/i);
  });

  it("lets the session insert and delete a hand and never change one, and the API only read it (INV-7, §9, D54)", async () => {
    const { rows } = await pool.query<{ grantee: string; may: string }>(
      `select grantee, string_agg(privilege_type, ' ' order by privilege_type) as may
         from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'cell_hands'
          and grantee in ('crossy_session', 'crossy_api', 'crossy_slop', 'authenticated', 'PUBLIC')
        group by grantee order by grantee`,
    );
    expect(rows).toEqual([
      { grantee: "authenticated", may: "SELECT" },
      { grantee: "crossy_api", may: "SELECT" },
      { grantee: "crossy_session", may: "DELETE INSERT SELECT" },
    ]);
    await expect(
      asRole("crossy_session", (c) => c.query("update cell_hands set seq = 2")),
    ).rejects.toThrow(/permission denied/i);
  });

  it("gives check_events the cell_events posture: session appends, nobody rewrites (INV-7, §9, D27)", async () => {
    // Positive: the session role appends the room-check log (the write-behind flush path).
    await asRole("crossy_session", (c) =>
      c.query(
        "insert into check_events (game_id, seq, user_id, at) values ($1, 50, $2, now())",
        [seed.gameId, seed.userId],
      ),
    );
    // Append-only at the grant layer: UPDATE and DELETE are denied even to the writer.
    await expect(
      asRole("crossy_session", (c) =>
        c.query("update check_events set seq = 51"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) => c.query("delete from check_events")),
    ).rejects.toThrow(/permission denied/i);
    // The API never writes it. What the API may read is pinned two tests down (0015).
    await expect(
      asRole("crossy_api", (c) =>
        c.query(
          "insert into check_events (game_id, seq, user_id) values ($1, 51, $2)",
          [seed.gameId, seed.userId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("gives check_vote_events the cell_events posture: session appends, nobody rewrites (INV-7, §9, D32)", async () => {
    // Positive: the session role appends the vote log (the write-behind flush path). An opened row.
    await asRole("crossy_session", (c) =>
      c.query(
        `insert into check_vote_events
           (game_id, seq, kind, user_id, vote_seq, electorate, at)
         values ($1, 60, 'opened', $2, 60, $3::jsonb, now())`,
        [seed.gameId, seed.userId, JSON.stringify([seed.userId])],
      ),
    );
    // A closed row carries a null user_id and an outcome/reason (D32): the nullable columns round-trip.
    await asRole("crossy_session", (c) =>
      c.query(
        `insert into check_vote_events
           (game_id, seq, kind, user_id, vote_seq, outcome, reason, at)
         values ($1, 61, 'closed', null, 60, 'failed', 'EXPIRED', now())`,
        [seed.gameId],
      ),
    );
    // Append-only at the grant layer: UPDATE and DELETE are denied even to the writer.
    await expect(
      asRole("crossy_session", (c) =>
        c.query("update check_vote_events set outcome = 'passed'"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) => c.query("delete from check_vote_events")),
    ).rejects.toThrow(/permission denied/i);
    // The kind CHECK pins the three-value domain (D32): an unknown kind is rejected.
    await expect(
      asRole("crossy_session", (c) =>
        c.query(
          "insert into check_vote_events (game_id, seq, kind, vote_seq) values ($1, 62, 'abstained', 60)",
          [seed.gameId],
        ),
      ),
    ).rejects.toThrow(/check_vote_events_kind/);
    // The API never writes it. What the API may read is pinned in the next test (0015).
    await expect(
      asRole("crossy_api", (c) =>
        c.query(
          "insert into check_vote_events (game_id, seq, kind, vote_seq) values ($1, 63, 'opened', 63)",
          [seed.gameId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("grants the api role SELECT on check_events and check_vote_events for the endgame's picks, but never a write (INV-7)", async () => {
    // Read expand (migration 0015; design/post-game/ENDGAME.md section 8): the endgame's picker
    // reads the room's checks and votes beside its keystrokes. The grant is read only, so the
    // session stays the single writer of both logs and both stay append-only (INV-7, §9). The
    // rows the two tests above appended as the session are what the API reads back here.
    await asRole("crossy_api", async (c) => {
      const checks = await c.query<{ seq: string; user_id: string }>(
        "select seq, user_id, at from check_events where game_id = $1 order by seq",
        [seed.gameId],
      );
      expect(checks.rows.map((r) => Number(r.seq))).toEqual([50]);
      expect(checks.rows[0]?.user_id).toBe(seed.userId);

      const votes = await c.query<{ seq: string; kind: string }>(
        "select seq, kind, user_id, approve, vote_seq, electorate, outcome, reason, at from check_vote_events where game_id = $1 order by seq",
        [seed.gameId],
      );
      expect(votes.rows.map((r) => [Number(r.seq), r.kind])).toEqual([
        [60, "opened"],
        [61, "closed"],
      ]);
    });
    // The read grant is not a write grant: the api role can INSERT, UPDATE and DELETE neither.
    for (const table of ["check_events", "check_vote_events"]) {
      await expect(
        asRole("crossy_api", (c) => c.query(`update "${table}" set seq = 99`)),
      ).rejects.toThrow(/permission denied/i);
      await expect(
        asRole("crossy_api", (c) => c.query(`delete from "${table}"`)),
      ).rejects.toThrow(/permission denied/i);
    }
    await expect(
      asRole("crossy_api", (c) =>
        c.query(
          "insert into check_events (game_id, seq, user_id) values ($1, 52, $2)",
          [seed.gameId, seed.userId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_api", (c) =>
        c.query(
          "insert into check_vote_events (game_id, seq, kind, vote_seq) values ($1, 64, 'opened', 64)",
          [seed.gameId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("grants the api role SELECT on game_state for the completion read, but never a write (INV-7)", async () => {
    // Read expand (migration 0005, DESIGN.md §9): the API reports a game's completion on the
    // signed-in home from the session-owned game_state.completed_at. The grant is read only, so
    // the session stays the single writer (INV-7 governs writes, not reads).
    await asRole("crossy_api", async (c) => {
      const { rows } = await c.query<{ n: string }>(
        "select count(*)::text as n from game_state",
      );
      expect(Number(rows[0]?.n)).toBeGreaterThanOrEqual(0);
      // The one column the home needs is readable; the read touches no other table.
      await c.query("select completed_at from game_state");
    });
    // The read grant is not a write grant: game_state stays session-owned (INV-7).
    await expect(
      asRole("crossy_api", (c) =>
        c.query("insert into game_state (game_id) values (gen_random_uuid())"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_api", (c) =>
        c.query("update game_state set completed_at = now()"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_api", (c) => c.query("delete from game_state")),
    ).rejects.toThrow(/permission denied/i);
  });

  it("grants the api role SELECT on cell_events for activity ordering, but never a write (INV-7)", async () => {
    // Read expand (migration 0008, DESIGN.md §9): the API orders the signed-in home's rooms by
    // most recent activity, MAX(cell_events.at) per game (PROTOCOL.md §12). The grant is read only,
    // so the session stays the single writer and the log stays append-only for it too (§9).
    await asRole("crossy_api", async (c) => {
      // The aggregate the list needs is readable; the read touches only the timestamp, not value.
      const { rows } = await c.query<{ last: Date | null }>(
        "select max(at) as last from cell_events",
      );
      expect(rows.length).toBe(1);
    });
    // The read grant is not a write grant: cell_events stays session-owned and append-only (INV-7,
    // §9 immutability). The api role can INSERT/UPDATE/DELETE none of it.
    await expect(
      asRole("crossy_api", (c) =>
        c.query(
          "insert into cell_events (game_id, seq, cell, user_id, value) values ($1, 2, 0, $2, 'A')",
          [seed.gameId, seed.userId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_api", (c) =>
        c.query("update cell_events set value = 'Z'"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_api", (c) => c.query("delete from cell_events")),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("session read-coupling contract (INV-7; DESIGN.md §9)", () => {
  it("grants the session role read access to games, memberships, and game_denylist (§9)", async () => {
    await asRole("crossy_session", async (c) => {
      for (const table of ["games", "memberships", "game_denylist"] as const) {
        const { rows } = await c.query<{ n: string }>(
          `select count(*)::text as n from "${table}"`,
        );
        expect(Number(rows[0]?.n)).toBeGreaterThanOrEqual(0);
      }
    });
    // It actually sees the seeded game (BYPASSRLS service role; RLS does not gate it).
    const { rows } = await asRole("crossy_session", (c) =>
      c.query<{ n: string }>("select count(*)::text as n from games"),
    );
    expect(Number(rows[0]?.n)).toBeGreaterThanOrEqual(1);
  });

  it("limits the session role to users.display_name, avatar and deleted_at, and no other column (§9, INV-6-adjacent; D54)", async () => {
    // Allowed: the participant-payload projection (user_id is the join key, not PII). avatar is
    // the resolved avatar URL the session renders (PROTOCOL.md §4), granted by 0006; it is never
    // an email, so this grant exposes no email to the session (INV-6 spirit).
    const { rows } = await asRole("crossy_session", (c) =>
      c.query<{ display_name: string | null; avatar: string | null }>(
        // deleted_at is whether the account is gone, for the hand sweep (0047).
        "select user_id, display_name, avatar, deleted_at from users",
      ),
    );
    expect(rows.length).toBeGreaterThanOrEqual(1);
    // Denied: any column outside the grant, the whole-row projection, and a write.
    for (const column of [
      "is_anonymous",
      "reaction_set",
      "chosen_slot",
      "created_at",
    ])
      await expect(
        asRole("crossy_session", (c) => c.query(`select ${column} from users`)),
      ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) =>
        c.query("update users set deleted_at = null"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) => c.query("select * from users")),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("live_activity_tokens registry: API single writer, session reader (0007; INV-7; DESIGN.md §9)", () => {
  it("gives the table its key columns and the two-value environment CHECK", async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema='public' and table_name='live_activity_tokens'",
    );
    expect(rows.map((r) => r.column_name).sort()).toEqual(
      ["apns_environment", "created_at", "game_id", "token", "user_id"].sort(),
    );
    // The CHECK is defense in depth: only 'sandbox' or 'production' (a Debug build mints sandbox,
    // so the emitter targets the matching APNs host).
    await expect(
      pool.query(
        "insert into live_activity_tokens (token, user_id, game_id, apns_environment) values ('t-bad', $1, $2, 'staging')",
        [seed.userId, seed.gameId],
      ),
    ).rejects.toThrow(/live_activity_tokens_environment/);
  });

  it("cascades on game delete but never on user delete, so a tombstoned user's registry row still keyed the id (INV-7, §8)", async () => {
    const fkDeleteType = async (column: string): Promise<string> => {
      const { rows } = await pool.query<{ confdeltype: string }>(
        `select c.confdeltype
           from pg_constraint c
           join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
          where c.contype = 'f' and c.conrelid = 'live_activity_tokens'::regclass and a.attname = $1`,
        [column],
      );
      return rows[0]?.confdeltype ?? "";
    };
    // 'c' cascade on game_id (the token belongs to the game aggregate), 'a' no action on user_id
    // (users are tombstoned, never hard-deleted, §8).
    expect(await fkDeleteType("game_id")).toBe("c");
    expect(await fkDeleteType("user_id")).toBe("a");
  });

  it("lets the api role write the registry (single writer) and the session role only read it (INV-7)", async () => {
    // API is the single writer: an insert under the api role succeeds.
    await asRole("crossy_api", (c) =>
      c.query(
        "insert into live_activity_tokens (token, user_id, game_id, apns_environment) values ('t-api', $1, $2, 'sandbox') on conflict (token) do nothing",
        [seed.userId, seed.gameId],
      ),
    );
    // Session reads the registry (the emitter's "all tokens for this game" read) but cannot write.
    const { rows } = await asRole("crossy_session", (c) =>
      c.query<{ n: string }>(
        "select count(*)::text as n from live_activity_tokens where game_id = $1",
        [seed.gameId],
      ),
    );
    expect(Number(rows[0]?.n)).toBeGreaterThanOrEqual(1);
    await expect(
      asRole("crossy_session", (c) =>
        c.query(
          "insert into live_activity_tokens (token, user_id, game_id, apns_environment) values ('t-sess', $1, $2, 'sandbox')",
          [seed.userId, seed.gameId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) =>
        c.query("delete from live_activity_tokens"),
      ),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("device_tokens: the API's alone (0024; INV-7; DESIGN.md D39)", () => {
  const token = "ab".repeat(32);
  const add = (value: string, environment = "sandbox") =>
    pool.query(
      "insert into device_tokens (token, user_id, apns_environment, registered_at) values ($1, $2, $3, now())",
      [value, seed.userId, environment],
    );

  it("takes hex for a token, one of Apple's two hosts, and a phone once", async () => {
    await expect(add("AB".repeat(32))).rejects.toThrow(/device_tokens_token/);
    await expect(add("ab")).rejects.toThrow(/device_tokens_token/);
    await expect(add(token, "staging")).rejects.toThrow(
      /device_tokens_environment/,
    );
    await add(token);
    await expect(add(token)).rejects.toThrow(/device_tokens_pkey/);
  });

  it("INV-7: lets the api role move a phone to another account and forget it", async () => {
    await asRole("crossy_api", async (c) => {
      await c.query("delete from device_tokens where token = $1", [token]);
      await c.query(
        `insert into device_tokens (token, user_id, apns_environment, registered_at)
         values ($1, $2, 'production', now()) on conflict do nothing`,
        [token, seed.userId],
      );
      const { rows } = await c.query(
        "select apns_environment from device_tokens",
      );
      expect(rows).toEqual([{ apns_environment: "production" }]);
      await c.query("delete from device_tokens where token = $1", [token]);
    });
  });

  it("INV-7: gives the session and a browser's own role nothing", async () => {
    for (const role of ["crossy_session", "authenticated"])
      for (const statement of [
        "select 1 from device_tokens",
        "delete from device_tokens",
      ])
        await expect(
          asRole(role, (c) => c.query(statement)),
          `${role}: ${statement}`,
        ).rejects.toThrow(/permission denied/i);
  });

  it("keeps a deleted account's id, as every user_id does (§8)", async () => {
    const { rows } = await pool.query<{ confdeltype: string }>(
      "select confdeltype from pg_constraint where contype = 'f' and conrelid = 'device_tokens'::regclass",
    );
    expect(rows.map((r) => r.confdeltype)).toEqual(["a"]);
  });
});

describe("android_devices: the API's alone (0028; INV-7; DESIGN.md D39)", () => {
  const id = "fJq3xT0kR2m_Zb-9aLwQeY";
  const add = (value: string) =>
    pool.query(
      "insert into android_devices (installation_id, user_id, registered_at) values ($1, $2, now())",
      [value, seed.userId],
    );

  it("takes what Firebase gives, which is not hex, and a phone once", async () => {
    for (const wrong of ["", "a".repeat(513)])
      await expect(add(wrong)).rejects.toThrow(
        /android_devices_installation_id/,
      );
    await add(id);
    await expect(add(id)).rejects.toThrow(/android_devices_pkey/);
    await add("fJq3:APA91b.x=~");
    await add("a".repeat(512));
  });

  it("INV-7: lets the api role move a phone to another account and forget it", async () => {
    await asRole("crossy_api", async (c) => {
      await c.query("delete from android_devices");
      await c.query(
        `insert into android_devices (installation_id, user_id, registered_at)
         values ($1, $2, now()) on conflict do nothing`,
        [id, seed.userId],
      );
      const { rows } = await c.query(
        "select installation_id from android_devices",
      );
      expect(rows).toEqual([{ installation_id: id }]);
      await c.query("delete from android_devices");
    });
  });

  it("INV-7: gives the session and a browser's own role nothing", async () => {
    for (const role of ["crossy_session", "authenticated"])
      for (const statement of [
        "select 1 from android_devices",
        "delete from android_devices",
      ])
        await expect(
          asRole(role, (c) => c.query(statement)),
          `${role}: ${statement}`,
        ).rejects.toThrow(/permission denied/i);
  });

  it("keeps a deleted account's id, as every user_id does (§8)", async () => {
    const { rows } = await pool.query<{ confdeltype: string }>(
      "select confdeltype from pg_constraint where contype = 'f' and conrelid = 'android_devices'::regclass",
    );
    expect(rows.map((r) => r.confdeltype)).toEqual(["a"]);
  });
});

describe("puzzle_pictures: the API's alone, and never changed (0044; INV-6; INV-7; DESIGN.md D51)", () => {
  const hash = "ab".repeat(32);

  it("keeps a picture once, under a name that is a SHA-256", async () => {
    await asRole("crossy_api", async (c) => {
      const keep = () =>
        c.query(
          "insert into puzzle_pictures (hash, bytes) values ($1, $2) on conflict do nothing",
          [hash, Buffer.from([0, 255, 7])],
        );
      expect((await keep()).rowCount).toBe(1);
      expect((await keep()).rowCount).toBe(0);
      const { rows } = await c.query<{ bytes: Buffer }>(
        "select bytes from puzzle_pictures where hash = $1",
        [hash],
      );
      expect([...rows[0]!.bytes]).toEqual([0, 255, 7]);
    });
    for (const wrong of ["", "ab", "AB".repeat(32), `${hash}0`])
      await expect(
        pool.query(
          "insert into puzzle_pictures (hash, bytes) values ($1, '\\x00')",
          [wrong],
        ),
      ).rejects.toThrow(/puzzle_pictures_hash/);
  });

  it("INV-6: nobody else reads one, since an ending's is an answer, and the API changes none", async () => {
    for (const role of ["crossy_session", "crossy_slop", "authenticated"])
      await expect(
        asRole(role, (c) => c.query("select 1 from puzzle_pictures")),
      ).rejects.toThrow(/permission denied/i);
    for (const change of [
      "update puzzle_pictures set bytes = '\\x00'",
      "delete from puzzle_pictures",
    ])
      await expect(
        asRole("crossy_api", (c) => c.query(change)),
      ).rejects.toThrow(/permission denied/i);
    const { rows } = await pool.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where oid = 'puzzle_pictures'::regclass",
    );
    expect(rows[0]?.relrowsecurity).toBe(true);
  });
});

describe("web_push_subscriptions: the API's alone (0043; INV-7; DESIGN.md D39)", () => {
  const address = "https://web.push.apple.com/QOFVb3Z0";
  const keys = ["B".repeat(87), "a".repeat(22)] as const;
  const add = (
    value: string,
    [p256dh, auth]: readonly [string, string] = keys,
  ) =>
    pool.query(
      "insert into web_push_subscriptions (address, user_id, p256dh, auth, registered_at) values ($1, $2, $3, $4, now())",
      [value, seed.userId, p256dh, auth],
    );

  it("takes an https address of 2,048 characters, two keys of one length each, and a browser once", async () => {
    for (const wrong of [
      "",
      "http://web.push.apple.com/x",
      "https://web.push.apple.com",
      "https://web.push.apple.com:8443/x",
      "https://maya@web.push.apple.com/x",
      ` ${address}`,
      address.padEnd(2049, "a"),
    ])
      await expect(add(wrong), wrong.slice(0, 40)).rejects.toThrow(
        /web_push_subscriptions_address/,
      );
    for (const wrong of ["B".repeat(86), "B".repeat(88), `${"B".repeat(86)}=`])
      await expect(add(address, [wrong, keys[1]])).rejects.toThrow(
        /web_push_subscriptions_p256dh/,
      );
    for (const wrong of ["a".repeat(21), `${"a".repeat(22)}\n`])
      await expect(add(address, [keys[0], wrong])).rejects.toThrow(
        /web_push_subscriptions_auth/,
      );
    await add(address);
    await expect(add(address)).rejects.toThrow(/web_push_subscriptions_pkey/);
    // The longest has to fit in the key's index, and letters that do not repeat do not pack.
    const long = Array.from({ length: 200 }, (_, n) =>
      createHash("sha256").update(`${n}`).digest("base64url"),
    ).join("");
    await add(`https://web.push.apple.com/${long}`.slice(0, 2048));
  });

  it("INV-7: lets the api role move a browser to another account and forget it", async () => {
    await asRole("crossy_api", async (c) => {
      await c.query("delete from web_push_subscriptions");
      await c.query(
        `insert into web_push_subscriptions (address, user_id, p256dh, auth, registered_at)
         values ($1, $2, $3, $4, now()) on conflict do nothing`,
        [address, seed.userId, ...keys],
      );
      const { rows } = await c.query(
        "select address, p256dh, auth from web_push_subscriptions",
      );
      expect(rows).toEqual([{ address, p256dh: keys[0], auth: keys[1] }]);
      await c.query("delete from web_push_subscriptions");
    });
  });

  it("INV-7: gives the session and a browser's own role nothing", async () => {
    for (const role of ["crossy_session", "authenticated"])
      for (const statement of [
        "select 1 from web_push_subscriptions",
        "delete from web_push_subscriptions",
      ])
        await expect(
          asRole(role, (c) => c.query(statement)),
          `${role}: ${statement}`,
        ).rejects.toThrow(/permission denied/i);
  });

  it("keeps a deleted account's id, as every user_id does (§8)", async () => {
    const { rows } = await pool.query<{ confdeltype: string }>(
      "select confdeltype from pg_constraint where contype = 'f' and conrelid = 'web_push_subscriptions'::regclass",
    );
    expect(rows.map((r) => r.confdeltype)).toEqual(["a"]);
  });
});

describe("android_live_rooms: the API writes, the session reads (0029; INV-7; PROTOCOL.md 12a)", () => {
  const id = "fJq3xT0kR2m_Zb-9aLwQeY";

  it("INV-7: lets the api role move a phone to another room and take it off", async () => {
    await asRole("crossy_api", async (c) => {
      for (let i = 0; i < 2; i += 1) {
        await c.query(
          "delete from android_live_rooms where installation_id = $1",
          [id],
        );
        await c.query(
          "insert into android_live_rooms (installation_id, user_id, game_id) values ($1, $2, $3)",
          [id, seed.userId, seed.gameId],
        );
      }
    });
    const { rows } = await asRole("crossy_session", (c) =>
      c.query("select installation_id, game_id from android_live_rooms"),
    );
    expect(rows).toEqual([{ installation_id: id, game_id: seed.gameId }]);
  });

  it("INV-7: gives the session no write, and a browser's own role nothing", async () => {
    for (const [role, statement] of [
      ["crossy_session", "delete from android_live_rooms"],
      ["crossy_session", "update android_live_rooms set created_at = now()"],
      ["authenticated", "select 1 from android_live_rooms"],
    ] as const)
      await expect(
        asRole(role, (c) => c.query(statement)),
        `${role}: ${statement}`,
      ).rejects.toThrow(/permission denied/i);
    await asRole("crossy_api", (c) =>
      c.query("delete from android_live_rooms"),
    );
  });

  it("goes with its game, and keeps a deleted account's id (§8)", async () => {
    const { rows } = await pool.query<{ attname: string; confdeltype: string }>(
      `select a.attname, c.confdeltype
         from pg_constraint c
         join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
        where c.contype = 'f' and c.conrelid = 'android_live_rooms'::regclass`,
    );
    expect(
      Object.fromEntries(rows.map((r) => [r.attname, r.confdeltype])),
    ).toEqual({ game_id: "c", user_id: "a" });
  });
});

describe("clue_asks and clue_ask_mutes: the API's alone (0038; INV-7; PROTOCOL.md 12h)", () => {
  const add = (askedBy: string): [string, string[]] => [
    `insert into clue_asks (game_id, user_id, asked_by, clue_number, clue_direction, asked_at)
       values ($1, $2, $3, 36, 'down', now())`,
    [seed.gameId, seed.userId, askedBy],
  ];
  const greg = randomUUID();
  beforeAll(async () => {
    await pool.query("insert into users (user_id) values ($1)", [greg]);
  });

  it("INV-7: lets the api role ask, ask again by writing the row again, and forget", async () => {
    await asRole("crossy_api", async (c) => {
      await c.query(...add(greg));
      await expect(c.query(...add(greg))).rejects.toThrow(/clue_asks_pk/);
      expect(
        (
          await c.query("delete from clue_asks where game_id = $1", [
            seed.gameId,
          ])
        ).rowCount,
      ).toBe(1);
      await c.query(
        "insert into clue_ask_mutes (game_id, user_id, muted_at) values ($1, $2, now())",
        [seed.gameId, seed.userId],
      );
      await c.query("delete from clue_ask_mutes");
    });
  });

  it("INV-7: gives nobody else either, and nobody a change in place", async () => {
    for (const table of ["clue_asks", "clue_ask_mutes"])
      for (const [role, statement] of [
        ["crossy_session", `select 1 from ${table}`],
        ["crossy_session", `delete from ${table}`],
        ["authenticated", `select 1 from ${table}`],
        ["crossy_api", `update ${table} set user_id = user_id`],
      ] as const)
        await expect(
          asRole(role, (c) => c.query(statement)),
          `${role}: ${statement}`,
        ).rejects.toThrow(/permission denied/i);
  });

  it("INV-1: takes a direction exactly as the wire writes it, and nobody asking themselves", async () => {
    await expect(pool.query(...add(seed.userId))).rejects.toThrow(
      /clue_asks_not_oneself/,
    );
    await expect(
      pool.query(
        `insert into clue_asks (game_id, user_id, asked_by, clue_number, clue_direction, asked_at)
         values ($1, $2, $3, 36, 'Down', now())`,
        [seed.gameId, seed.userId, greg],
      ),
    ).rejects.toThrow(/clue_asks_direction/);
  });

  it("INV-6: has no column for a letter or a clue's words", async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name in ('clue_asks', 'clue_ask_mutes')
        order by table_name, ordinal_position`,
    );
    expect(rows.map((r) => r.column_name)).toEqual([
      "game_id",
      "user_id",
      "muted_at",
      "game_id",
      "user_id",
      "asked_by",
      "clue_number",
      "clue_direction",
      "asked_at",
      "was_filled",
    ]);
  });

  it("0039: code from before says nothing of a filled clue, and its ask was about an open one", async () => {
    await asRole("crossy_api", async (c) => {
      await c.query(...add(greg));
      const { rows } = await c.query("select was_filled from clue_asks");
      expect(rows).toEqual([{ was_filled: false }]);
      await c.query("delete from clue_asks");
    });
  });

  it("goes with its game, and never with a deleted account's id (§8)", async () => {
    const { rows } = await pool.query<{ attname: string; confdeltype: string }>(
      `select a.attname, c.confdeltype
         from pg_constraint c
         join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
        where c.contype = 'f'
          and c.conrelid in ('clue_asks'::regclass, 'clue_ask_mutes'::regclass)
        order by c.conrelid::regclass::text, a.attname`,
    );
    expect(rows.map((r) => [r.attname, r.confdeltype])).toEqual([
      ["game_id", "c"],
      ["user_id", "a"],
      ["asked_by", "a"],
      ["game_id", "c"],
      ["user_id", "a"],
    ]);
  });
});

describe("share_tokens: API single writer, no session grant (0013; INV-7; DESIGN.md §9)", () => {
  it("gives the table its SHARE.md S2 key columns", async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema='public' and table_name='share_tokens'",
    );
    expect(rows.map((r) => r.column_name).sort()).toEqual(
      ["created_at", "created_by", "game_id", "revoked_at", "token"].sort(),
    );
  });

  it("cascades on game delete but never on user delete, so a tombstoned minter's row still keyed the id (INV-7, §8)", async () => {
    const fkDeleteType = async (column: string): Promise<string> => {
      const { rows } = await pool.query<{ confdeltype: string }>(
        `select c.confdeltype
           from pg_constraint c
           join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
          where c.contype = 'f' and c.conrelid = 'share_tokens'::regclass and a.attname = $1`,
        [column],
      );
      return rows[0]?.confdeltype ?? "";
    };
    // 'c' cascade on game_id (the token belongs to the game aggregate), 'a' no action on created_by
    // (users are tombstoned, never hard-deleted, §8).
    expect(await fkDeleteType("game_id")).toBe("c");
    expect(await fkDeleteType("created_by")).toBe("a");
  });

  it("pins ONE active token per game via the partial unique index, so the mint is idempotent (SHARE.md S2)", async () => {
    // Two active (non-revoked) tokens for one game collide; a revoked one coexists with a fresh one.
    await asRole("crossy_api", (c) =>
      c.query(
        "insert into share_tokens (token, game_id, created_by) values ('s-active-1', $1, $2)",
        [seed.gameId, seed.userId],
      ),
    );
    await expect(
      asRole("crossy_api", (c) =>
        c.query(
          "insert into share_tokens (token, game_id, created_by) values ('s-active-2', $1, $2)",
          [seed.gameId, seed.userId],
        ),
      ),
    ).rejects.toThrow(/share_tokens_active_game_key/);
    // Revoking the first frees the slot: a second active token is then allowed.
    await asRole("crossy_api", async (c) => {
      await c.query(
        "update share_tokens set revoked_at = now() where token = 's-active-1'",
      );
      await c.query(
        "insert into share_tokens (token, game_id, created_by) values ('s-active-2', $1, $2)",
        [seed.gameId, seed.userId],
      );
    });
  });

  it("lets the api role write share_tokens (single writer) and grants the session role nothing (INV-7)", async () => {
    // API is the single writer: full DML under the api role. Insert already-revoked so it never
    // collides with an active token an earlier test left on the shared seed game (the partial index
    // constrains only non-revoked rows); the grant, not activeness, is what this proves.
    await asRole("crossy_api", (c) =>
      c.query(
        "insert into share_tokens (token, game_id, created_by, revoked_at) values ('s-api', $1, $2, now()) on conflict (token) do nothing",
        [seed.gameId, seed.userId],
      ),
    );
    // The session holds no grant at all: it neither reads nor writes share links.
    await expect(
      asRole("crossy_session", (c) =>
        c.query("select count(*) from share_tokens"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) =>
        c.query(
          "insert into share_tokens (token, game_id, created_by) values ('s-sess', $1, $2)",
          [seed.gameId, seed.userId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("carries the deny-all RLS tripwire despite the authenticated SELECT grant (§7)", async () => {
    const { rows } = await pool.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where relname = 'share_tokens' and relnamespace = 'public'::regnamespace",
    );
    expect(rows[0]?.relrowsecurity).toBe(true);
    // The `authenticated` role holds a SELECT grant, yet deny-all RLS returns nothing: RLS is the
    // guard, not a missing privilege (the future PostgREST path the tripwire protects against).
    const seen = await asRole("authenticated", (c) =>
      c.query<{ n: string }>("select count(*)::text as n from share_tokens"),
    );
    expect(Number(seen.rows[0]?.n)).toBe(0);
  });
});

describe("game_picks: API single writer, no session grant (0016; INV-7; DESIGN.md §9)", () => {
  it("gives the table ENDGAME.md section 8's columns, one row per game", async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema='public' and table_name='game_picks'",
    );
    expect(rows.map((r) => r.column_name).sort()).toEqual(
      ["computed_at", "game_id", "picker_version", "picks"].sort(),
    );
    const { rows: pk } = await pool.query<{ attname: string }>(
      `select a.attname
         from pg_constraint c
         join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
        where c.contype = 'p' and c.conrelid = 'game_picks'::regclass`,
    );
    expect(pk.map((r) => r.attname)).toEqual(["game_id"]);
  });

  it("cascades with the game aggregate", async () => {
    const { rows } = await pool.query<{ confdeltype: string }>(
      `select c.confdeltype from pg_constraint c
        where c.contype = 'f' and c.conrelid = 'game_picks'::regclass`,
    );
    expect(rows.map((r) => r.confdeltype)).toEqual(["c"]);
  });

  it("lets the api role write game_picks once per game (single writer) and grants the session role nothing (INV-7)", async () => {
    const stored = JSON.stringify({ windowSeconds: 60, picks: [] });
    await asRole("crossy_api", async (c) => {
      await c.query(
        "insert into game_picks (game_id, picker_version, picks) values ($1, 1, $2) on conflict (game_id) do nothing",
        [seed.gameId, stored],
      );
      // A second first read stores nothing: the row is written once.
      await c.query(
        "insert into game_picks (game_id, picker_version, picks) values ($1, 2, $2) on conflict (game_id) do nothing",
        [seed.gameId, stored],
      );
    });
    const { rows } = await pool.query<{ picker_version: number }>(
      "select picker_version from game_picks where game_id = $1",
      [seed.gameId],
    );
    expect(rows).toEqual([{ picker_version: 1 }]);
    await expect(
      asRole("crossy_session", (c) =>
        c.query("select count(*) from game_picks"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) =>
        c.query(
          "insert into game_picks (game_id, picker_version, picks) values ($1, 1, '{}')",
          [seed.gameId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("never lets the api role rewrite a stored row: no UPDATE, and a re-pick deletes it (ENDGAME.md section 8)", async () => {
    await expect(
      asRole("crossy_api", (c) =>
        c.query("update game_picks set picker_version = 9 where game_id = $1", [
          seed.gameId,
        ]),
      ),
    ).rejects.toThrow(/permission denied/i);
    await asRole("crossy_api", (c) =>
      c.query("delete from game_picks where game_id = $1", [seed.gameId]),
    );
  });

  it("carries the deny-all RLS tripwire despite the authenticated SELECT grant (§7)", async () => {
    const { rows } = await pool.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where relname = 'game_picks' and relnamespace = 'public'::regnamespace",
    );
    expect(rows[0]?.relrowsecurity).toBe(true);
    const seen = await asRole("authenticated", (c) =>
      c.query<{ n: string }>("select count(*)::text as n from game_picks"),
    );
    expect(Number(seen.rows[0]?.n)).toBe(0);
  });
});

describe("screen_seats and screen_pairings: API single writer, session reads seats (0018; INV-7; DESIGN.md §9; PROTOCOL.md section 12b)", () => {
  const HASH_A = "a".repeat(64);
  const HASH_B = "b".repeat(64);
  const columnsOf = async (table: string): Promise<string[]> => {
    const { rows } = await pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = $1",
      [table],
    );
    return rows.map((r) => r.column_name).sort();
  };
  const fkActions = async (table: string): Promise<Record<string, string>> => {
    const { rows } = await pool.query<{ attname: string; confdeltype: string }>(
      `select a.attname, c.confdeltype
         from pg_constraint c
         join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
        where c.contype = 'f' and c.conrelid = $1::regclass`,
      [table],
    );
    return Object.fromEntries(rows.map((r) => [r.attname, r.confdeltype]));
  };
  /** Insert a seat as the API would, returning its id. */
  const insertSeat = async (tokenHash: string | null): Promise<string> => {
    const { rows } = await asRole("crossy_api", (c) =>
      c.query<{ seat_id: string }>(
        `insert into screen_seats (game_id, paired_by, pairer_joined_at, token_hash, expires_at)
           values ($1, $2, now(), $3, now() + interval '12 hours') returning seat_id`,
        [seed.gameId, seed.userId, tokenHash],
      ),
    );
    return rows[0]!.seat_id;
  };

  it("gives screen_seats PROTOCOL.md section 12b's seat, and screen_pairings the pairing", async () => {
    expect(await columnsOf("screen_seats")).toEqual(
      [
        "created_at",
        "expires_at",
        "first_used_at",
        "game_id",
        "paired_by",
        "pairer_joined_at",
        "revoked_at",
        "seat_id",
        "token_hash",
      ].sort(),
    );
    expect(await columnsOf("screen_pairings")).toEqual(
      [
        "code",
        "created_at",
        "expires_at",
        "pairing_id",
        "poll_secret_hash",
        "seat_id",
      ].sort(),
    );
  });

  it("cascades a seat with its game and a pairing with its seat, and never cascades a user (§8)", async () => {
    expect(await fkActions("screen_seats")).toEqual({
      game_id: "c",
      paired_by: "a",
    });
    expect(await fkActions("screen_pairings")).toEqual({ seat_id: "c" });
  });

  it("stores only hashes: a token hash or poll secret hash that is not lowercase SHA-256 hex is refused", async () => {
    await expect(
      insertSeat("seatOnexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"),
    ).rejects.toThrow(/screen_seats_token_hash_hex/);
    await expect(
      asRole("crossy_api", (c) =>
        c.query(
          `insert into screen_pairings (code, poll_secret_hash, expires_at)
             values ('ABC347', 'not-a-hash', now() + interval '10 minutes')`,
        ),
      ),
    ).rejects.toThrow(/screen_pairings_poll_secret_hash_hex/);
  });

  it("keeps a token hash naming one seat, and a code unique among pairings still waiting", async () => {
    await insertSeat(HASH_A);
    await expect(insertSeat(HASH_A)).rejects.toThrow(
      /screen_seats_token_hash_key/,
    );
    // Uncollected seats hold no hash and never collide.
    await insertSeat(null);
    await insertSeat(null);

    const pair = (code: string) =>
      asRole("crossy_api", (c) =>
        c.query<{ pairing_id: string }>(
          `insert into screen_pairings (code, poll_secret_hash, expires_at)
             values ($1, $2, now() + interval '10 minutes') returning pairing_id`,
          [code, HASH_B],
        ),
      );
    const first = (await pair("K4M7QZ")).rows[0]!.pairing_id;
    await expect(pair("K4M7QZ")).rejects.toThrow(
      /screen_pairings_waiting_code_key/,
    );
    // A code outside the alphabet is refused outright.
    await expect(pair("K4M7Q0")).rejects.toThrow(
      /screen_pairings_code_alphabet/,
    );
    // Once redeemed, the code no longer waits, so a new pairing may draw it.
    const seat = await insertSeat(null);
    await asRole("crossy_api", (c) =>
      c.query("update screen_pairings set seat_id = $1 where pairing_id = $2", [
        seat,
        first,
      ]),
    );
    await pair("K4M7QZ");
  });

  it("lets the api role write both tables, never delete a seat, and the session only read seats (INV-7)", async () => {
    const seat = await insertSeat(null);
    await asRole("crossy_api", (c) =>
      c.query(
        "update screen_seats set token_hash = $1, first_used_at = now(), revoked_at = now() where seat_id = $2",
        ["c".repeat(64), seat],
      ),
    );
    await expect(
      asRole("crossy_api", (c) =>
        c.query("delete from screen_seats where seat_id = $1", [seat]),
      ),
    ).rejects.toThrow(/permission denied/i);
    await asRole("crossy_api", (c) =>
      c.query(
        "delete from screen_pairings where seat_id is null and expires_at < now()",
      ),
    );

    const seen = await asRole("crossy_session", (c) =>
      c.query<{ n: string }>(
        "select count(*)::text as n from screen_seats where seat_id = $1",
        [seat],
      ),
    );
    expect(Number(seen.rows[0]?.n)).toBe(1);
    await expect(
      asRole("crossy_session", (c) =>
        c.query(
          "update screen_seats set revoked_at = null where seat_id = $1",
          [seat],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) =>
        c.query(
          `insert into screen_seats (game_id, paired_by, pairer_joined_at, expires_at)
             values ($1, $2, now(), now())`,
          [seed.gameId, seed.userId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
    // The pairing before redemption is the API's alone (DESIGN.md §9).
    await expect(
      asRole("crossy_session", (c) =>
        c.query("select count(*) from screen_pairings"),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("carries the deny-all RLS tripwire on both tables despite the authenticated SELECT grant (§7)", async () => {
    for (const table of ["screen_seats", "screen_pairings"]) {
      const { rows } = await pool.query<{ relrowsecurity: boolean }>(
        "select relrowsecurity from pg_class where relname = $1 and relnamespace = 'public'::regnamespace",
        [table],
      );
      expect(rows[0]?.relrowsecurity).toBe(true);
      const seen = await asRole("authenticated", (c) =>
        c.query<{ n: string }>(`select count(*)::text as n from "${table}"`),
      );
      expect(Number(seen.rows[0]?.n)).toBe(0);
    }
  });
});

describe("reaction_events: the replay's reaction log, session appends, API reads (0019; INV-7; D34)", () => {
  const insert = (role: string, after: number) =>
    asRole(role, (c) =>
      c.query(
        `insert into reaction_events (game_id, after_seq, at, user_id, emoji, cell, count)
           values ($1, $2, now(), $3, '🔥', 4, 3)`,
        [seed.gameId, after, seed.userId],
      ),
    );

  it("gives the table D34's columns, keyed (game_id, id) with no other index", async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'reaction_events'",
    );
    expect(rows.map((r) => r.column_name).sort()).toEqual(
      [
        "after_seq",
        "at",
        "cell",
        "count",
        "emoji",
        "game_id",
        "id",
        "user_id",
      ].sort(),
    );
    const { rows: indexes } = await pool.query<{ indexname: string }>(
      "select indexname from pg_indexes where schemaname = 'public' and tablename = 'reaction_events'",
    );
    expect(indexes.map((r) => r.indexname)).toEqual([
      "reaction_events_game_id_id_pk",
    ]);
  });

  it("lets the session append with a database identity, and nobody rewrite (INV-7, §9)", async () => {
    await insert("crossy_session", 0);
    await insert("crossy_session", 7);
    const { rows } = await asRole("crossy_session", (c) =>
      c.query<{ id: string; after_seq: string }>(
        "select id::text, after_seq::text from reaction_events where game_id = $1 order by id",
        [seed.gameId],
      ),
    );
    expect(rows.map((r) => r.after_seq)).toEqual(["0", "7"]);
    expect(Number(rows[1]!.id)).toBeGreaterThan(Number(rows[0]!.id));
    await expect(
      asRole("crossy_session", (c) =>
        c.query("update reaction_events set count = 9"),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("crossy_session", (c) => c.query("delete from reaction_events")),
    ).rejects.toThrow(/permission denied/i);
  });

  it("grants the api role SELECT for the keystrokes read, but never a write (INV-7)", async () => {
    const { rows } = await asRole("crossy_api", (c) =>
      c.query<{ n: string }>(
        "select count(*)::text as n from reaction_events where game_id = $1",
        [seed.gameId],
      ),
    );
    expect(Number(rows[0]?.n)).toBeGreaterThanOrEqual(2);
    await expect(insert("crossy_api", 9)).rejects.toThrow(/permission denied/i);
  });

  it("cascades with the game and never with the user, so a tombstoned sender keeps an id (§8)", async () => {
    const { rows } = await pool.query<{ attname: string; confdeltype: string }>(
      `select a.attname, c.confdeltype
         from pg_constraint c
         join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
        where c.contype = 'f' and c.conrelid = 'reaction_events'::regclass`,
    );
    expect(
      Object.fromEntries(rows.map((r) => [r.attname, r.confdeltype])),
    ).toEqual({
      game_id: "c",
      user_id: "a",
    });
  });

  it("refuses a record no actor would write: a zero count, a negative square, an empty emoji", async () => {
    const bad = (count: number, cell: number, emoji: string) =>
      asRole("crossy_session", (c) =>
        c.query(
          `insert into reaction_events (game_id, after_seq, at, user_id, emoji, cell, count)
             values ($1, 0, now(), $2, $3, $4, $5)`,
          [seed.gameId, seed.userId, emoji, cell, count],
        ),
      );
    await expect(bad(0, 1, "🔥")).rejects.toThrow(
      /reaction_events_count_positive/,
    );
    await expect(bad(1, -1, "🔥")).rejects.toThrow(
      /reaction_events_cell_nonneg/,
    );
    await expect(bad(1, 1, "")).rejects.toThrow(/reaction_events_emoji_shape/);
  });
});

describe("room_stays: when people were in a room, the session's alone (0035; INV-7; D41)", () => {
  const CAME = "2026-12-26T21:00:00.000Z";
  const write = (
    role: string,
    gameId: string,
    userId: string,
    came = CAME,
    seen = came,
    went: string | null = null,
  ) =>
    asRole(role, (c) =>
      c.query(
        `insert into room_stays (game_id, user_id, came_at, seen_at, went_at)
           values ($1, $2, $3, $4, $5)`,
        [gameId, userId, came, seen, went],
      ),
    );
  /** Another room with two people in it, for the tests that delete. */
  async function room(): Promise<{ gameId: string; people: string[] }> {
    const gameId = randomUUID();
    const people = [randomUUID(), randomUUID()];
    await pool.query(
      `insert into games (game_id, puzzle_id, puzzle_snapshot, invite_code, created_by)
         values ($1, $2, '{}', $3, $4)`,
      [
        gameId,
        seed.puzzleId,
        gameId
          .replace(/-/g, "")
          .slice(0, 8)
          .replace(/[01]/g, "2")
          .toUpperCase(),
        seed.userId,
      ],
    );
    for (const userId of people) {
      await pool.query("insert into users (user_id) values ($1)", [userId]);
      await pool.query(
        "insert into memberships (game_id, user_id, role) values ($1, $2, 'spectator')",
        [gameId, userId],
      );
      await write("crossy_session", gameId, userId);
    }
    return { gameId, people };
  }
  const left = async (gameId: string): Promise<string[]> =>
    (
      await pool.query<{ user_id: string }>(
        "select user_id from room_stays where game_id = $1",
        [gameId],
      )
    ).rows.map((r) => r.user_id);

  it("holds who, which room, came, last seen, went and an empty place for the offset, and nothing else", async () => {
    const { rows } = await pool.query<{ c: string; n: string }>(
      `select column_name as c, is_nullable as n from information_schema.columns
        where table_schema = 'public' and table_name = 'room_stays' order by ordinal_position`,
    );
    expect(rows.map((r) => [r.c, r.n])).toEqual([
      ["game_id", "NO"],
      ["user_id", "NO"],
      ["came_at", "NO"],
      ["seen_at", "NO"],
      ["went_at", "YES"],
      ["utc_offset_minutes", "YES"],
    ]);
  });

  it("INV-7: the session opens a stay and moves its end, and can change or delete nothing else", async () => {
    await write("crossy_session", seed.gameId, seed.userId);
    await asRole("crossy_session", (c) =>
      c.query("update room_stays set seen_at = now(), went_at = now()"),
    );
    for (const sql of [
      "update room_stays set came_at = now()",
      "update room_stays set user_id = gen_random_uuid()",
      "delete from room_stays",
    ])
      await expect(
        asRole("crossy_session", (c) => c.query(sql)),
      ).rejects.toThrow(/permission denied/i);
  });

  it("D41: the API cannot read a stay, count one or write one, so no route can send it", async () => {
    for (const sql of [
      "select came_at from room_stays",
      "select count(*) from room_stays",
      "delete from room_stays",
    ])
      await expect(asRole("crossy_api", (c) => c.query(sql))).rejects.toThrow(
        /permission denied/i,
      );
    await expect(write("crossy_api", seed.gameId, seed.userId)).rejects.toThrow(
      /permission denied/i,
    );
  });

  it("goes with its person's seat, which the API deletes with no grant here, and with its room", async () => {
    const { gameId, people } = await room();
    await asRole("crossy_api", (c) =>
      c.query("delete from memberships where user_id = $1", [people[0]]),
    );
    expect(await left(gameId)).toEqual([people[1]]);
    await pool.query("delete from games where game_id = $1", [gameId]);
    expect(await left(gameId)).toEqual([]);
  });

  it("refuses a stay of somebody with no seat, and one that ends before it began", async () => {
    await expect(
      write("crossy_session", seed.gameId, randomUUID()),
    ).rejects.toThrow(/foreign key/);
    const early = "2026-12-26T20:59:59.999Z";
    const at = "2026-12-26T21:00:00.500Z";
    await expect(
      write("crossy_session", seed.gameId, seed.userId, at, early),
    ).rejects.toThrow(/room_stays_seen_after_came/);
    await expect(
      write("crossy_session", seed.gameId, seed.userId, at, at, early),
    ).rejects.toThrow(/room_stays_went_after_came/);
  });
});

describe("who has each game: the session's processes, the session's alone (0048; INV-7)", () => {
  const TABLES = ["session_processes", "game_holders"] as const;

  it("holds ids and one time, and nothing of a person or a puzzle", async () => {
    const { rows } = await pool.query<{ t: string; c: string; n: string }>(
      `select table_name as t, column_name as c, is_nullable as n
         from information_schema.columns
        where table_schema = 'public' and table_name = any($1)
        order by table_name, ordinal_position`,
      [TABLES],
    );
    expect(rows.map((r) => [r.t, r.c, r.n])).toEqual([
      ["game_holders", "game_id", "NO"],
      ["game_holders", "process_id", "NO"],
      ["game_holders", "actor_id", "NO"],
      ["session_processes", "process_id", "NO"],
      ["session_processes", "alive_until", "NO"],
    ]);
  });

  it("the session's role has both tables whole, and no other role has any of either", async () => {
    const { rows } = await pool.query<{ grantee: string; may: string }>(
      `select distinct grantee, string_agg(privilege_type, ' ' order by privilege_type) as may
         from information_schema.role_table_grants
        where table_schema = 'public' and table_name = any($1)
          and grantee in ('crossy_session', 'crossy_api', 'crossy_slop', 'authenticated', 'PUBLIC')
        group by grantee, table_name`,
      [TABLES],
    );
    expect(rows).toEqual([
      { grantee: "crossy_session", may: "DELETE INSERT SELECT UPDATE" },
    ]);
    const { rows: secured } = await pool.query<{ relname: string }>(
      "select relname from pg_class where relrowsecurity and relname = any($1)",
      [TABLES],
    );
    expect(secured).toHaveLength(2);
  });

  it("a game's row goes with its process, and with the game, which the API deletes with no grant here", async () => {
    const held = async () =>
      (await pool.query("select from game_holders")).rows.length;
    const hold = () =>
      asRole("crossy_session", async (c) => {
        const { rows } = await c.query<{ process_id: string }>(
          "insert into session_processes values (gen_random_uuid(), now()) returning process_id",
        );
        await c.query(
          "insert into game_holders values ($1, $2, gen_random_uuid())",
          [gameId, rows[0]!.process_id],
        );
      });
    const gameId = randomUUID();
    await pool.query(
      `insert into games (game_id, puzzle_id, puzzle_snapshot, invite_code, created_by)
         values ($1, $2, '{}', 'HHHHHHHH', $3)`,
      [gameId, seed.puzzleId, seed.userId],
    );
    await hold();
    expect(await held()).toBe(1);
    await asRole("crossy_session", (c) =>
      c.query("delete from session_processes"),
    );
    expect(await held()).toBe(0);
    await hold();
    await pool.query("delete from games where game_id = $1", [gameId]);
    expect(await held()).toBe(0);
  });
});

describe("the Studio's tables: a maker's letters, the API's alone (0020; INV-S8, INV-S10; design/studio/ARCHITECTURE.md section 9)", () => {
  const TABLES = [
    "studio_puzzles",
    "studio_snapshots",
    "studio_versions",
  ] as const;
  const puzzleId = randomUUID();
  const snapshotId = randomUUID();
  const versionId = randomUUID();

  /** One puzzle with one automatic version, written as the API writes them. */
  async function seedPuzzle(): Promise<void> {
    await asRole("crossy_api", async (c) => {
      await c.query(
        `insert into studio_puzzles
           (puzzle_id, owner_id, revision, schema_version, document, document_bytes, digest, title,
            preset, rows, cols, progress, picture, checkpoint_at, created_at, updated_at)
         values ($1, $2, 1, 1, '{}', 2, $3, '', 'mini', 1, 1, '{}', '.', now(), now(), now())`,
        [puzzleId, seed.userId, "a".repeat(64)],
      );
      await c.query(
        `insert into studio_snapshots
           (snapshot_id, puzzle_id, owner_id, schema_version, document, digest, progress, created_at)
         values ($1, $2, $3, 1, '{}', $4, '{}', now())`,
        [snapshotId, puzzleId, seed.userId, "a".repeat(64)],
      );
      await c.query(
        `insert into studio_versions
           (version_id, puzzle_id, owner_id, snapshot_id, kind, revision, created_at)
         values ($1, $2, $3, $4, 'automatic', 1, now())`,
        [versionId, puzzleId, seed.userId, snapshotId],
      );
    });
  }
  const refused = async (
    role: string,
    statement: string,
    values: unknown[] = [],
  ): Promise<void> => {
    await expect(
      asRole(role, (c) => c.query(statement, values)),
      `${role}: ${statement}`,
    ).rejects.toThrow(/permission denied/i);
  };

  it("INV-S10: the session holds no privilege of any kind on them, nor does a browser's own role", async () => {
    for (const role of ["crossy_session", "authenticated"])
      for (const table of TABLES) {
        const { rows } = await pool.query<{ held: boolean }>(
          `select bool_or(has_any_column_privilege($1, $2, privilege)) as held
             from unnest(array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) as privilege`,
          [role, `public.${table}`],
        );
        expect(rows[0]?.held, `${role} on ${table}`).toBe(false);
        await refused(role, `select count(*) from ${table}`);
        await refused(role, `delete from ${table}`);
      }
  });

  it("carries the deny-all RLS tripwire on each (§7)", async () => {
    const { rows } = await pool.query<{ relname: string }>(
      "select relname from pg_class where relrowsecurity and relname = any($1) order by relname",
      [TABLES],
    );
    expect(rows.map((r) => r.relname)).toEqual([...TABLES]);
  });

  it("INV-S8: the api role adds and deletes a snapshot and never changes one, nor a puzzle's owner, nor what a version points at", async () => {
    await seedPuzzle();
    await refused("crossy_api", "update studio_snapshots set document = '[]'");
    await refused(
      "crossy_api",
      "update studio_puzzles set owner_id = gen_random_uuid()",
    );
    await refused(
      "crossy_api",
      "update studio_versions set snapshot_id = gen_random_uuid()",
    );
    await asRole("crossy_api", (c) =>
      c.query(
        "update studio_versions set kind = 'named', name = 'Before' where version_id = $1",
        [versionId],
      ),
    );
    // A snapshot a version still points at stays.
    await expect(
      asRole("crossy_api", (c) => c.query("delete from studio_snapshots")),
    ).rejects.toThrow(/studio_versions_snapshot_id/);
  });

  it("keeps one snapshot of the same content, and a name on named versions alone", async () => {
    await expect(
      pool.query(
        `insert into studio_snapshots
           (puzzle_id, owner_id, schema_version, document, digest, progress, created_at)
         values ($1, $2, 1, '{}', $3, '{}', now())`,
        [puzzleId, seed.userId, "a".repeat(64)],
      ),
    ).rejects.toThrow(/studio_snapshots_puzzle_id_digest_key/);
    for (const [kind, name] of [
      ["named", null],
      ["clash", "Mine"],
      ["edition", "Mine"],
      ["other", null],
    ])
      await expect(
        pool.query(
          `insert into studio_versions
             (puzzle_id, owner_id, snapshot_id, kind, name, revision, created_at)
           values ($1, $2, $3, $4, $5, 1, now())`,
          [puzzleId, seed.userId, snapshotId, kind, name],
        ),
        `${kind} called ${name}`,
      ).rejects.toThrow(/studio_versions_(kind|name)/);
  });

  it("keeps text a jsonb column would refuse, exactly as sent", async () => {
    const document = '{"notes":"a\\u0000b \\ud800","b":1,"a":2}';
    await asRole("crossy_api", (c) =>
      c.query("update studio_puzzles set document = $1 where puzzle_id = $2", [
        document,
        puzzleId,
      ]),
    );
    const { rows } = await pool.query<{ kept: string }>(
      "select document::text as kept from studio_puzzles where puzzle_id = $1",
      [puzzleId],
    );
    expect(rows[0]?.kept).toBe(document);
  });

  it("deletes a puzzle's snapshots and versions with it, and never a maker's puzzles with the maker (§8)", async () => {
    const { rows } = await pool.query<{ confdeltype: string }>(
      `select confdeltype from pg_constraint
        where contype = 'f' and conrelid = 'studio_puzzles'::regclass`,
    );
    expect(rows.map((r) => r.confdeltype)).toEqual(["a"]);
    await asRole("crossy_api", (c) =>
      c.query("delete from studio_puzzles where puzzle_id = $1", [puzzleId]),
    );
    for (const table of TABLES) {
      const left = await pool.query(`select 1 from ${table}`);
      expect(left.rowCount, table).toBe(0);
    }
  });
});

describe("studio_editions and puzzles.retired_at (0021; INV-7, INV-S8, INV-S10; design/studio/ARCHITECTURE.md section 9)", () => {
  const edition = {
    puzzleId: randomUUID(),
    key: randomUUID(),
  };
  const insert = `insert into studio_editions
      (owner_id, puzzle_id, number, catalog_puzzle_id, change, revision, idempotency_key, published_at)
    values ($1, $2, $3, $4, $5, 1, $6, now())`;
  const values = (number: number, key = randomUUID(), change = "first") => [
    seed.userId,
    edition.puzzleId,
    number,
    seed.puzzleId,
    change,
    key,
  ];

  it("INV-S10: gives the session and a browser's own role nothing", async () => {
    for (const role of ["crossy_session", "authenticated"]) {
      const { rows } = await pool.query<{ held: boolean }>(
        `select bool_or(has_any_column_privilege($1, 'public.studio_editions', privilege)) as held
           from unnest(array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) as privilege`,
        [role],
      );
      expect(rows[0]?.held, role).toBe(false);
    }
    const { rows } = await pool.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where oid = 'studio_editions'::regclass",
    );
    expect(rows[0]?.relrowsecurity).toBe(true);
  });

  it("INV-S8: lets the api role add an edition and withdraw it, and change nothing else", async () => {
    await asRole("crossy_api", async (c) => {
      await c.query(insert, values(1, edition.key));
      await c.query(
        "update studio_editions set withdrawn_at = now() where puzzle_id = $1",
        [edition.puzzleId],
      );
    });
    for (const column of ["number", "catalog_puzzle_id", "change", "revision"])
      await expect(
        asRole("crossy_api", (c) =>
          c.query(`update studio_editions set ${column} = ${column}`),
        ),
        column,
      ).rejects.toThrow(/permission denied/i);
  });

  it("numbers one puzzle's editions once each, spends a key once, and lets two share a puzzle", async () => {
    await expect(pool.query(insert, values(1))).rejects.toThrow(
      /studio_editions_owner_id_puzzle_id_number_pk/,
    );
    await expect(pool.query(insert, values(2, edition.key))).rejects.toThrow(
      /studio_editions_owner_id_idempotency_key_key/,
    );
    await expect(
      pool.query(insert, values(2, randomUUID(), "title")),
    ).rejects.toThrow(/studio_editions_change/);
    await pool.query(insert, values(2, randomUUID(), "none"));
  });

  it("holds the library's puzzle while an edition points at it, and lets the api role retire it", async () => {
    await expect(
      pool.query("delete from puzzles where puzzle_id = $1", [seed.puzzleId]),
    ).rejects.toThrow(/violates foreign key/);
    const { rows } = await pool.query<{ retired_at: Date | null }>(
      "select retired_at from puzzles where puzzle_id = $1",
      [seed.puzzleId],
    );
    expect(rows[0]?.retired_at).toBeNull();
    await asRole("crossy_api", async (c) => {
      for (const at of ["now()", "null"])
        await c.query(
          `update puzzles set retired_at = ${at} where puzzle_id = $1`,
          [seed.puzzleId],
        );
      await c.query("delete from studio_editions where owner_id = $1", [
        seed.userId,
      ]);
    });
  });
});

describe("the crews tables: the API's alone (0022; INV-7, INV-6; design/crews/ARCHITECTURE.md section 1)", () => {
  const TABLES = [
    "crew_invitations",
    "crew_links",
    "crew_members",
    "crew_removals",
    "crew_times",
    "crews",
  ] as const;
  const crewId = randomUUID();
  const other = randomUUID();
  const link = (character: string): string => character.repeat(22);

  /** A second person, and one crew with the seeded person in it, written as the API writes them. */
  async function seedCrew(): Promise<void> {
    await asRole("crossy_api", async (c) => {
      await c.query(
        "insert into users (user_id, display_name) values ($1, 'Theo') on conflict do nothing",
        [other],
      );
      await c.query(
        "insert into crews (crew_id, created_by, created_at) values ($1, $2, now())",
        [crewId, seed.userId],
      );
      await c.query(
        `insert into crew_members (crew_id, user_id, slot, joined_at, counting_from)
         values ($1, $2, 0, now(), now())`,
        [crewId, seed.userId],
      );
      await c.query(
        "insert into crew_links (token, crew_id, created_by, created_at) values ($1, $2, $3, now())",
        [link("a"), crewId, seed.userId],
      );
    });
  }
  /** An invitation to `other`: a question with no game. */
  const ask = (gameId: string | null, slot: number | null = 1) =>
    pool.query(
      `insert into crew_invitations (crew_id, game_id, user_id, asked_by, slot, asked_at)
       values ($1, $2, $3, $4, $5, now())`,
      [crewId, gameId, other, seed.userId, slot],
    );

  it("INV-7: gives the session and a browser's own role nothing, since a link is a secret in plain text", async () => {
    for (const role of ["crossy_session", "authenticated"])
      for (const table of TABLES) {
        const { rows } = await pool.query<{ held: boolean }>(
          `select bool_or(has_any_column_privilege($1, $2, privilege)) as held
             from unnest(array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) as privilege`,
          [role, `public.${table}`],
        );
        expect(rows[0]?.held, `${role} on ${table}`).toBe(false);
        for (const statement of ["select 1 from", "delete from"])
          await expect(
            asRole(role, (c) => c.query(`${statement} ${table}`)),
            `${role}: ${statement} ${table}`,
          ).rejects.toThrow(/permission denied/i);
      }
  });

  it("carries the deny-all RLS tripwire on each (§7)", async () => {
    const { rows } = await pool.query<{ relname: string }>(
      "select relname from pg_class where relrowsecurity and relname = any($1) order by relname",
      [TABLES],
    );
    expect(rows.map((r) => r.relname)).toEqual([...TABLES]);
  });

  it("lets the api role make a crew and lock it, and never change who made it or whose chair is whose", async () => {
    await seedCrew();
    await asRole("crossy_api", async (c) => {
      await c.query("begin");
      await c.query("select 1 from crews where crew_id = $1 for update", [
        crewId,
      ]);
      await c.query("update crews set name = 'Sunday crew'");
      await c.query("commit");
    });
    for (const [table, column] of [
      ["crews", "created_by"],
      ["crew_members", "user_id"],
      ["crew_members", "joined_at"],
      ["crew_links", "token"],
      ["crew_removals", "removed_by"],
      ["crew_invitations", "user_id"],
      ["crew_invitations", "game_id"],
    ])
      await expect(
        asRole("crossy_api", (c) =>
          c.query(`update ${table} set ${column} = ${column}`),
        ),
        `${table}.${column}`,
      ).rejects.toThrow(/permission denied/i);
  });

  it("lets the api role give an ended invitation to another crew, and no other role (0042; INV-7)", async () => {
    const columns = "crew_id, asked_by, asked_at, from_game_id".split(", ");
    await asRole("crossy_api", (c) =>
      c.query(
        `update crew_invitations set ended_at = null, ${columns.map((one) => `${one} = ${one}`).join(", ")}`,
      ),
    );
    for (const role of ["crossy_session", "authenticated"])
      for (const column of columns)
        await expect(
          asRole(role, (c) =>
            c.query(`update crew_invitations set ${column} = ${column}`),
          ),
          `${role}: ${column}`,
        ).rejects.toThrow(/permission denied/i);
  });

  it("gives no two people in a crew one colour, and has twelve of them", async () => {
    const sit = (slot: number) =>
      pool.query(
        `insert into crew_members (crew_id, user_id, slot, joined_at, counting_from)
         values ($1, $2, $3, now(), now())`,
        [crewId, other, slot],
      );
    await expect(sit(0)).rejects.toThrow(/crew_members_crew_id_slot_key/);
    await expect(sit(12)).rejects.toThrow(/crew_members_slot/);
    await expect(sit(-1)).rejects.toThrow(/crew_members_slot/);
  });

  it("keeps one live link a crew, beside the ones it replaced", async () => {
    const add = (token: string) =>
      pool.query(
        "insert into crew_links (token, crew_id, created_by, created_at) values ($1, $2, $3, now())",
        [token, crewId, seed.userId],
      );
    await expect(add(link("b"))).rejects.toThrow(/crew_links_live_crew_key/);
    await expect(add("short")).rejects.toThrow(/crew_links_token/);
    await asRole("crossy_api", (c) =>
      c.query("update crew_links set replaced_at = now() where token = $1", [
        link("a"),
      ]),
    );
    await add(link("b"));
  });

  it("asks one person once for one puzzle, and has one open question to a person", async () => {
    await ask(null);
    await expect(ask(null)).rejects.toThrow(
      /crew_invitations_open_question_key/,
    );
    await asRole("crossy_api", (c) =>
      c.query("update crew_invitations set ended_at = now()"),
    );
    await ask(null);
    await ask(seed.gameId, null);
    await expect(ask(seed.gameId, null)).rejects.toThrow(
      /crew_invitations_game_id_user_id_key/,
    );
    // A question holds a chair, so it has a colour. A puzzle holds none.
    await asRole("crossy_api", (c) =>
      c.query("update crew_invitations set ended_at = now()"),
    );
    await expect(ask(null, null)).rejects.toThrow(/crew_invitations_slot/);
    await expect(ask(null, 12)).rejects.toThrow(/crew_invitations_slot/);
  });

  it("lets the api role write when somebody was in a crew and find it, and never read the dates", async () => {
    const api = (sql: string, values: unknown[] = []) =>
      asRole("crossy_api", (c) => c.query(sql, values));
    const write = (joined: string, left: string) =>
      api(
        `insert into crew_times (crew_id, user_id, joined_at, left_at)
         values ($1, $2, $3, $4) on conflict do nothing`,
        [crewId, other, joined, left],
      );
    await write("2026-12-01T20:00:00Z", "2026-12-02T20:00:00Z");
    await write("2026-12-01T20:00:00Z", "2026-12-03T20:00:00Z");
    await write("2026-12-04T20:00:00Z", "2026-12-04T20:00:00Z");
    expect(
      (await api("select 1 from crew_times where user_id = $1", [other]))
        .rowCount,
    ).toBe(2);
    await expect(
      write("2026-12-06T20:00:00Z", "2026-12-05T20:00:00Z"),
    ).rejects.toThrow(/crew_times_left_after_joined/);
    for (const sql of [
      "select joined_at from crew_times",
      "select left_at from crew_times",
      "select * from crew_times",
      "select 1 from crew_times order by left_at",
      "update crew_times set left_at = now()",
    ])
      await expect(api(sql), sql).rejects.toThrow(/permission denied/i);
  });

  it("takes everything of a crew's with it and leaves its room, and never goes with a person (§8)", async () => {
    await pool.query(
      `insert into crew_removals (crew_id, user_id, removed_by, removed_at)
       values ($1, $2, $3, now())`,
      [crewId, other, seed.userId],
    );
    await asRole("crossy_api", async (c) => {
      await c.query(
        "update games set crew_id = $1, crew_slots = $2 where game_id = $3",
        [crewId, { [seed.userId]: 0 }, seed.gameId],
      );
      await c.query("delete from crews where crew_id = $1", [crewId]);
    });
    for (const table of TABLES) {
      const left = await pool.query(`select 1 from ${table}`);
      expect(left.rowCount, table).toBe(0);
    }
    const { rows } = await pool.query<{ crew_id: string | null }>(
      "select crew_id from games where game_id = $1",
      [seed.gameId],
    );
    expect(rows).toEqual([{ crew_id: null }]);
    await pool.query("update games set crew_slots = null");

    const { rows: kept } = await pool.query<{ confdeltype: string }>(
      `select distinct confdeltype from pg_constraint
        where contype = 'f' and confrelid = 'users'::regclass
          and conrelid::regclass::text = any($1)`,
      [TABLES],
    );
    expect(kept.map((r) => r.confdeltype)).toEqual(["a"]);
  });
});

describe("deny-all RLS tripwire (DESIGN.md §7)", () => {
  it("enables row-level security with zero policies on every table (§7)", async () => {
    const { rows } = await pool.query<{
      relname: string;
      relrowsecurity: boolean;
    }>(
      `select relname, relrowsecurity from pg_class
        where relnamespace = 'public'::regnamespace and relkind = 'r'`,
    );
    const secured = new Map(rows.map((r) => [r.relname, r.relrowsecurity]));
    for (const t of ALL_TABLES) expect(secured.get(t)).toBe(true);
    // No policies exist: deny-all is the absence of any permit rule.
    const { rows: policies } = await pool.query<{ n: string }>(
      "select count(*)::text as n from pg_policies where schemaname = 'public'",
    );
    expect(Number(policies[0]?.n)).toBe(0);
  });

  it("denies a non-service role every row despite holding a SELECT grant (§7)", async () => {
    // `authenticated` is granted SELECT on all seven tables, yet deny-all RLS returns
    // nothing — proving RLS is the guard, not a missing privilege. This is the future
    // Supabase/PostgREST path the tripwire protects against.
    for (const table of ALL_TABLES) {
      const { rows } = await asRole("authenticated", (c) =>
        c.query<{ n: string }>(`select count(*)::text as n from "${table}"`),
      );
      expect(Number(rows[0]?.n)).toBe(0);
    }
    // Contrast: the seeded rows do exist and a BYPASSRLS service role sees them.
    const { rows: seen } = await asRole("crossy_api", (c) =>
      c.query<{ n: string }>("select count(*)::text as n from users"),
    );
    expect(Number(seen[0]?.n)).toBeGreaterThanOrEqual(1);
  });
});

describe("migration pipeline (INV-7; DESIGN.md §9 fresh-clone gate)", () => {
  it("records each migration in the drizzle journal and is idempotent on re-run (INV-7)", async () => {
    const countApplied = async (): Promise<number> => {
      const { rows } = await pool.query<{ n: string }>(
        "select count(*)::text as n from drizzle.__drizzle_migrations",
      );
      return Number(rows[0]?.n ?? "0");
    };
    const afterFirst = await countApplied();
    expect(afterFirst).toBeGreaterThan(0);

    // Re-applying is a no-op: the journal is unchanged and, crucially, re-running the
    // cluster-level role creation does not error (idempotent CREATE ROLE guards).
    await applyMigrations(connectionString);
    expect(await countApplied()).toBe(afterFirst);
  });
});
