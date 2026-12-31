// A crew's solved puzzles where they lie, on a real Postgres (migrations 0032, 0034 and 0045; PROTOCOL.md
// section 12d; DESIGN.md section 9): who may write one, what of it may be written again, and what it goes with.
// No silent skips (repo rule): with no Docker the suite fails.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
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

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16-alpine").start();
  const connectionString = container.getConnectionUri();
  await applyMigrations(connectionString);
  admin = new Pool({ connectionString });
  api = new Pool({ connectionString, options: "-c role=crossy_api" });
  await admin.query("insert into users (user_id) values ($1)", [maya]);
}, 180_000);
afterAll(async () => {
  await endPools(api, admin);
  await stopContainer(container);
}, 60_000);

async function crew(): Promise<string> {
  const crewId = randomUUID();
  await admin.query(
    "insert into crews (crew_id, created_by, created_at) values ($1, $2, now())",
    [crewId, maya],
  );
  return crewId;
}
let codes = 0;
/** A distinct invite code: eight characters of the code's own alphabet. */
const inviteCode = (): string =>
  `CREW${String((codes += 1))
    .padStart(4, "0")
    .replaceAll("0", "X")
    .replaceAll("1", "Y")}`;
async function game(): Promise<string> {
  const { rows } = await admin.query<{ game_id: string }>(
    `with p as (insert into puzzles (data) values ('{}') returning puzzle_id)
     insert into games (puzzle_id, puzzle_snapshot, invite_code, created_by)
     select puzzle_id, '{}', $1, $2 from p returning game_id`,
    [inviteCode(), maya],
  );
  return rows[0]!.game_id;
}
const lay = (
  gameId: string,
  crewId: string,
  number: number,
  x: number,
  y: number,
) =>
  api.query(
    `insert into crew_tiles (game_id, crew_id, number, x, y, people, squares, placed)
     values ($1, $2, $3, $4, $5, '[]', '[]', '[]')`,
    [gameId, crewId, number, x, y],
  );

describe("crew_tiles", () => {
  it("the migrations trip no rule of the guard but for the grants on a stone and its number", () => {
    const text = (tag: string) =>
      readFileSync(`${migrationsFolder}/${tag}.sql`, "utf8");
    expect(scanSql(text("0032_crew_tiles"))).toEqual([]);
    for (const tag of ["0034_crew_stones", "0045_crew_stones_by_day"]) {
      expect(scanSql(text(tag))).toEqual(["UPDATE"]);
      expect(scanSql(text(tag).replace(/^GRANT .*$/m, ""))).toEqual([]);
    }
  });

  it("a puzzle is laid once, one to a place, and never on the table", async () => {
    const [crewId, first] = [await crew(), await game()];
    await lay(first, crewId, 1, 0, 1);
    await expect(lay(first, crewId, 2, 1, 1)).rejects.toThrow(
      "crew_tiles_pkey",
    );
    const second = await game();
    await expect(lay(second, crewId, 2, 0, 1)).rejects.toThrow(
      "crew_tiles_crew_id_x_y_key",
    );
    await expect(lay(second, crewId, 1, 1, 1)).rejects.toThrow(
      "crew_tiles_crew_id_number_key",
    );
    await expect(lay(second, crewId, 2, 0, 0)).rejects.toThrow(
      "crew_tiles_not_the_table",
    );
    // Another crew has a floor of its own.
    await lay(second, await crew(), 1, 0, 1);
  });

  it("a puzzle laid by code from before stones has none, and is given one to itself, whole", async () => {
    const [crewId, one, two] = [await crew(), await game(), await game()];
    await lay(one, crewId, 1, 0, 1);
    await lay(two, crewId, 2, 1, 1);
    const stones = () =>
      admin.query(
        "select stone_x, stone_y from crew_tiles where crew_id = $1 order by number",
        [crewId],
      );
    expect((await stones()).rows).toEqual([
      { stone_x: null, stone_y: null },
      { stone_x: null, stone_y: null },
    ]);
    const put = (gameId: string, x: number | null, y: number | null) =>
      api.query(
        "update crew_tiles set stone_x = $2, stone_y = $3 where game_id = $1",
        [gameId, x, y],
      );
    await put(one, -7, 12);
    await expect(put(two, -7, 12)).rejects.toThrow(
      "crew_tiles_crew_id_stone_key",
    );
    await expect(put(two, 9, null)).rejects.toThrow("crew_tiles_stone");
    await put(two, 9, 8);
    expect((await stones()).rows).toEqual([
      { stone_x: -7, stone_y: 12 },
      { stone_x: 9, stone_y: 8 },
    ]);
  });

  it("two puzzles change places in two steps, since each key is checked row by row", async () => {
    const [crewId, one, two] = [await crew(), await game(), await game()];
    await lay(one, crewId, 1, 0, 1);
    await lay(two, crewId, 2, 1, 1);
    const put = (set: string) =>
      api.query(`update crew_tiles set ${set} where crew_id = $1`, [crewId]);
    await put("stone_x = number, stone_y = 0");
    await expect(put("number = 3 - number")).rejects.toThrow(
      "crew_tiles_crew_id_number_key",
    );
    await put("number = -number, stone_x = null, stone_y = null");
    await put("number = 3 + number, stone_x = 3 + number, stone_y = 0");
    const { rows } = await admin.query(
      "select game_id, number, stone_x from crew_tiles where crew_id = $1 order by number",
      [crewId],
    );
    expect(rows).toEqual([
      { game_id: two, number: 1, stone_x: 1 },
      { game_id: one, number: 2, stone_x: 2 },
    ]);
  });

  it("INV-7: all the API can change of a tile is its number and its stone, and nobody else reads one", async () => {
    for (const column of ["x", "y"])
      await expect(
        api.query(`update crew_tiles set ${column} = 5`),
      ).rejects.toThrow(DENIED);
    await expect(
      api.query("update crew_tiles set people = '[]'"),
    ).rejects.toThrow(DENIED);
    for (const role of ["crossy_session", "authenticated"]) {
      const client = await admin.connect();
      try {
        await client.query(`set role ${role}`);
        await expect(client.query("select 1 from crew_tiles")).rejects.toThrow(
          DENIED,
        );
      } finally {
        await client.query("reset role");
        client.release();
      }
    }
  });

  it("goes with its game, and with its crew", async () => {
    const [crewId, one, two] = [await crew(), await game(), await game()];
    await lay(one, crewId, 1, 0, 1);
    await lay(two, crewId, 2, 1, 0);
    await admin.query("delete from games where game_id = $1", [one]);
    const left = await admin.query(
      "select number from crew_tiles where crew_id = $1",
      [crewId],
    );
    expect(left.rows).toEqual([{ number: 2 }]);
    await admin.query("delete from crews where crew_id = $1", [crewId]);
    expect(
      (await admin.query("select 1 from crew_tiles where game_id = $1", [two]))
        .rows,
    ).toEqual([]);
  });
});
