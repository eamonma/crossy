// The invitation to a puzzle being made, on a real Postgres (migration 0027; PROTOCOL.md section 12d;
// DESIGN.md section 9): who may write one, what outlives what, and that rows from before are left as they
// were. No silent skips (repo rule): with no Docker the suite fails.
import { randomBytes, randomUUID } from "node:crypto";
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
const maya = randomUUID();
const theo = randomUUID();
const crewId = randomUUID();
const token = (): string => randomBytes(16).toString("base64url");

/** Every migration before this one, in a folder of its own. */
function before0027(): string {
  const folder = mkdtempSync(join(tmpdir(), "crossy-0027-"));
  cpSync(migrationsFolder, folder, { recursive: true });
  const path = join(folder, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as {
    entries: { idx: number }[];
  };
  journal.entries = journal.entries.filter(({ idx }) => idx < 27);
  writeFileSync(path, JSON.stringify(journal));
  return folder;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16-alpine").start();
  const connectionString = container.getConnectionUri();
  admin = new Pool({ connectionString });
  await migrate(drizzle(admin), { migrationsFolder: before0027() });
  for (const id of [maya, theo])
    await admin.query("insert into users (user_id) values ($1)", [id]);
  await admin.query(
    "insert into crews (crew_id, created_by, created_at) values ($1, $2, now())",
    [crewId, maya],
  );
  await admin.query(
    `insert into crew_invitations (crew_id, user_id, asked_by, slot, asked_at)
     values ($1, $2, $3, 1, now())`,
    [crewId, theo, maya],
  );
  await admin.query(
    "insert into slop_rooms (token, host_id, created_at) values ($1, $2, now())",
    [token(), maya],
  );
  await applyMigrations(connectionString);
  api = new Pool({ connectionString, options: "-c role=crossy_api" });
}, 180_000);
afterAll(async () => {
  await endPools(api, admin);
  await stopContainer(container);
}, 60_000);

const addRoom = async (): Promise<string> => {
  const { rows } = await api.query<{ room_id: string }>(
    `insert into slop_rooms (token, host_id, created_at, crew_id)
     values ($1, $2, now(), $3) returning room_id`,
    [token(), maya, crewId],
  );
  return rows[0]!.room_id;
};
const ask = (roomId: string) =>
  api.query(
    `insert into crew_waits (crew_id, room_id, user_id, asked_by, asked_at)
     values ($1, $2, $3, $4, now())`,
    [crewId, roomId, theo, maya],
  );

describe("the migration", () => {
  it("leaves every question and every waiting room as it was, of no crew", async () => {
    const { rows: questions } = await admin.query(
      "select crew_id, game_id, user_id, slot from crew_invitations",
    );
    expect(questions).toEqual([
      { crew_id: crewId, game_id: null, user_id: theo, slot: 1 },
    ]);
    const { rows: rooms } = await admin.query("select crew_id from slop_rooms");
    expect(rooms).toEqual([{ crew_id: null }]);
  });

  it("trips the guard on its grant alone", () => {
    const text = readFileSync(
      `${migrationsFolder}/0027_slop_crews.sql`,
      "utf8",
    );
    const rest = text
      .split("--> statement-breakpoint")
      .filter((s) => !/^\s*(--.*\n\s*)*GRANT\b/.test(s))
      .join(";");
    expect(scanSql(text)).toEqual(["UPDATE"]);
    expect(scanSql(rest)).toEqual([]);
  });
});

describe("crew_waits", () => {
  it("asks one person once for one waiting room, beside a question that is open", async () => {
    const roomId = await addRoom();
    await ask(roomId);
    await expect(ask(roomId)).rejects.toThrow("crew_waits_room_id_user_id_key");
    await ask(await addRoom());
  });

  it("outlives its waiting room, and goes with its crew", async () => {
    await api.query("delete from crew_waits");
    const roomId = await addRoom();
    await ask(roomId);
    await api.query("delete from slop_rooms where room_id = $1", [roomId]);
    const { rows } = await admin.query("select room_id from crew_waits");
    expect(rows).toEqual([{ room_id: null }]);

    const kept = await addRoom();
    await api.query("delete from crews where crew_id = $1", [crewId]);
    expect((await admin.query("select 1 from crew_waits")).rowCount).toBe(0);
    const { rows: rooms } = await admin.query(
      "select crew_id from slop_rooms where room_id = $1",
      [kept],
    );
    expect(rooms).toEqual([{ crew_id: null }]);
  });

  it("INV-7: the API writes the marks and nothing else, and a waiting room's crew is for good", async () => {
    await api.query(
      "update crew_waits set aside_at = now(), passed_at = now(), joined_at = now(), ended_at = now()",
    );
    for (const [table, column] of [
      ["crew_waits", "room_id"],
      ["crew_waits", "user_id"],
      ["crew_waits", "asked_at"],
      ["slop_rooms", "crew_id"],
    ])
      await expect(
        api.query(`update ${table} set ${column} = ${column}`),
        `${table}.${column}`,
      ).rejects.toThrow(DENIED);
  });

  it("INV-7: nobody else reads or writes it, and it carries the RLS tripwire", async () => {
    for (const role of ["crossy_session", "crossy_slop", "authenticated"]) {
      const theirs = await admin.connect();
      try {
        await theirs.query(`set role "${role}"`);
        for (const act of ["select 1 from", "delete from"])
          await expect(
            theirs.query(`${act} crew_waits`),
            `${role}: ${act}`,
          ).rejects.toThrow(DENIED);
      } finally {
        await theirs.query("reset role");
        theirs.release();
      }
    }
    const { rows } = await admin.query(
      "select relrowsecurity from pg_class where relname = 'crew_waits'",
    );
    expect(rows).toEqual([{ relrowsecurity: true }]);
  });

  it("never goes with a person (section 8)", async () => {
    const { rows } = await admin.query<{ confdeltype: string }>(
      `select distinct confdeltype from pg_constraint
        where contype = 'f' and confrelid = 'users'::regclass and conrelid = 'crew_waits'::regclass`,
    );
    expect(rows.map((r) => r.confdeltype)).toEqual(["a"]);
  });
});
