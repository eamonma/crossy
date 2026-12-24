// The plan tables on a real Postgres (migration 0026; PROTOCOL.md section 12f; DESIGN.md section 9): what a
// row may hold, whose they are, and what the migration does to the accounts it finds. No silent skips (repo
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
const asked = randomUUID();
const never = randomUUID();

/** Every migration before this one, in a folder of its own. */
function before0026(): string {
  const folder = mkdtempSync(join(tmpdir(), "crossy-0026-"));
  cpSync(migrationsFolder, folder, { recursive: true });
  const path = join(folder, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as {
    entries: { idx: number }[];
  };
  journal.entries = journal.entries.filter(({ idx }) => idx < 26);
  writeFileSync(path, JSON.stringify(journal));
  return folder;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16-alpine").start();
  const connectionString = container.getConnectionUri();
  admin = new Pool({ connectionString });
  await migrate(drizzle(admin), { migrationsFolder: before0026() });
  for (const id of [asked, never])
    await admin.query("insert into users (user_id) values ($1)", [id]);
  const { rows } = await admin.query<{ room_id: string }>(
    `insert into slop_rooms (token, host_id, created_at)
     values ('Zk3_9-abcdefghijklmnop', $1, now()) returning room_id`,
    [asked],
  );
  for (const words of ["shrimp law", "goose hotel"])
    await admin.query(
      `insert into slop_asks (room_id, asked_by, words, size, level, asked_at, ended_at, ended_how)
       values ($1, $2, $3, 9, 'easy', now() - interval '1 hour', now(), 'failed')`,
      [rows[0]!.room_id, asked, words],
    );
  await applyMigrations(connectionString);
  api = new Pool({ connectionString, options: "-c role=crossy_api" });
}, 180_000);
afterAll(async () => {
  await endPools(api, admin);
  await stopContainer(container);
}, 60_000);

describe("the migration", () => {
  it("starts a count for whoever has asked for a puzzle, and writes nothing for anyone else", async () => {
    const { rows } = await admin.query(
      `select user_id, plan, source, card_closed, since > now() - interval '5 minutes' as fresh
         from account_plans`,
    );
    expect(rows).toEqual([
      {
        user_id: asked,
        plan: "free",
        source: "default",
        card_closed: false,
        fresh: true,
      },
    ]);
  });

  it("trips the guard on its grant alone", () => {
    const text = readFileSync(`${migrationsFolder}/0026_plans.sql`, "utf8");
    const rest = text
      .split("--> statement-breakpoint")
      .filter((s) => !/^\s*(--.*\n\s*)*GRANT\b/.test(s))
      .join(";");
    expect(scanSql(text)).toEqual(["UPDATE"]);
    expect(scanSql(rest)).toEqual([]);
  });
});

describe("the tables", () => {
  it("a row has a plan and a source there are, and an account has one", async () => {
    const add = (plan: string, source: string) =>
      api.query(
        "insert into account_plans (user_id, plan, source, since) values ($1, $2, $3, now())",
        [never, plan, source],
      );
    await expect(add("grand", "given")).rejects.toThrow("account_plans_plan");
    await expect(add("deluxe", "luck")).rejects.toThrow("account_plans_source");
    await add("deluxe", "given");
    await expect(add("free", "default")).rejects.toThrow("account_plans_pkey");
  });

  it("INV-7: the API writes both, and changes nothing of a use", async () => {
    await api.query("update account_plans set card_closed = true");
    await api.query(
      "insert into plan_uses (user_id, name, used_at) values ($1, 'slopPuzzles', now())",
      [never],
    );
    await expect(
      api.query("update plan_uses set used_at = now()"),
    ).rejects.toThrow(DENIED);
    await expect(
      api.query("update account_plans set user_id = $1", [asked]),
    ).rejects.toThrow(DENIED);
    await api.query("delete from plan_uses where user_id = $1", [never]);
    await api.query("delete from account_plans where user_id = $1", [never]);
  });

  it("INV-7: nobody else reads or writes either", async () => {
    for (const role of ["crossy_session", "crossy_slop", "authenticated"]) {
      const theirs = await admin.connect();
      try {
        await theirs.query(`set role "${role}"`);
        for (const table of ["account_plans", "plan_uses"])
          for (const act of ["select 1 from", "delete from"])
            await expect(
              theirs.query(`${act} ${table}`),
              `${role}: ${act} ${table}`,
            ).rejects.toThrow(DENIED);
      } finally {
        await theirs.query("reset role");
        theirs.release();
      }
    }
  });
});
