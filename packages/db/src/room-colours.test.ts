// The colours a room keeps, on a real Postgres (migration 0031; PROTOCOL.md section 12g; DESIGN.md D40):
// that every seat from before is left with none, and who may write and read them. No silent skips (repo
// rule): with no Docker the suite fails.
import { randomUUID } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanSql } from "../../../deploy/migration-guard.mjs";
import { applyMigrations, migrationsFolder } from "./migrator";
import { endPools, stopContainer } from "./testing";

const DENIED = /permission denied/i;
let container: StartedPostgreSqlContainer;
let admin: Pool;
let api: Pool;
let session: Pool;
const ana = randomUUID();
const bo = randomUUID();
const crewId = randomUUID();
const gameId = randomUUID();

/** Every migration before this one, in a folder of its own. */
function before0031(): string {
  const folder = mkdtempSync(join(tmpdir(), "crossy-0031-"));
  cpSync(migrationsFolder, folder, { recursive: true });
  const path = join(folder, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as {
    entries: { tag: string }[];
  };
  journal.entries = journal.entries.filter(({ tag }) => tag < "0031");
  writeFileSync(path, JSON.stringify(journal));
  return folder;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16-alpine").start();
  const connectionString = container.getConnectionUri();
  admin = new Pool({ connectionString });
  await migrate(drizzle(admin), { migrationsFolder: before0031() });
  const puzzleId = randomUUID();
  for (const id of [ana, bo])
    await admin.query("insert into users (user_id) values ($1)", [id]);
  await admin.query("insert into puzzles (puzzle_id, data) values ($1, '{}')", [
    puzzleId,
  ]);
  await admin.query(
    `insert into games (game_id, puzzle_id, puzzle_snapshot, invite_code, created_by)
     values ($1, $2, '{}', 'ABCD2345', $3)`,
    [gameId, puzzleId, ana],
  );
  await admin.query(
    "insert into memberships (game_id, user_id, role) values ($1, $2, 'host')",
    [gameId, ana],
  );
  await admin.query(
    "insert into crews (crew_id, created_by, created_at) values ($1, $2, now())",
    [crewId, ana],
  );
  await admin.query(
    `insert into crew_members (crew_id, user_id, slot, joined_at, counting_from)
     values ($1, $2, 1, now(), now()), ($1, $3, 2, now(), now())`,
    [crewId, ana, bo],
  );
  await applyMigrations(connectionString);
  api = new Pool({ connectionString, options: "-c role=crossy_api" });
  session = new Pool({ connectionString, options: "-c role=crossy_session" });
}, 180_000);
afterAll(async () => {
  await endPools(api, session, admin);
  await stopContainer(container);
}, 60_000);

describe("the colours a room keeps (D40)", () => {
  it("leaves every seat and every account from before with none", async () => {
    const { rows: seats } = await admin.query("select slot from memberships");
    expect(seats).toEqual([{ slot: null }]);
    const { rows: people } = await admin.query("select chosen_slot from users");
    expect(people).toEqual([{ chosen_slot: null }, { chosen_slot: null }]);
  });

  it("trips the guard on its grants alone", () => {
    const text = readFileSync(
      `${migrationsFolder}/0031_room_colours.sql`,
      "utf8",
    );
    const rest = text
      .split("--> statement-breakpoint")
      .filter((s) => !/^\s*(--.*\n\s*)*GRANT\b/.test(s))
      .join(";");
    expect(scanSql(text)).toEqual(["UPDATE"]);
    expect(scanSql(rest)).toEqual([]);
  });

  it("INV-7: the API writes a slot from 0 to 11, and the session only reads the room's", async () => {
    for (const [table, column] of [
      ["memberships", "slot"],
      ["users", "chosen_slot"],
    ]) {
      await api.query(`update ${table} set ${column} = 11`);
      for (const bad of [-1, 12])
        await expect(
          api.query(`update ${table} set ${column} = ${bad}`),
        ).rejects.toThrow(`${table}_${column}`);
      await expect(
        session.query(`update ${table} set ${column} = 0`),
      ).rejects.toThrow(DENIED);
    }
    const { rows } = await session.query("select slot from memberships");
    expect(rows).toEqual([{ slot: 11 }]);
    await expect(
      session.query("select chosen_slot from users"),
    ).rejects.toThrow(DENIED);
  });

  it("the API changes a chair's colour in a crew, where two people never share one", async () => {
    const change = (slot: number) =>
      api.query("update crew_members set slot = $1 where user_id = $2", [
        slot,
        ana,
      ]);
    await change(7);
    await expect(change(2)).rejects.toThrow(/duplicate key/);
    await expect(
      session.query("update crew_members set slot = 3"),
    ).rejects.toThrow(DENIED);
  });
});
