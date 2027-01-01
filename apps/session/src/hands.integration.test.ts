// Hands in their own table, and the sweep that erases those of accounts that have gone (DESIGN.md §8, §9;
// D54), against a real Postgres as the crossy_session role. The hands are made up. No silent skips:
// without Docker the suite fails.

import { randomUUID } from "node:crypto";
import { createFakeAuthProvider } from "@crossy/auth";
import type { FakeAuthProvider } from "@crossy/auth";
import { applyMigrations } from "@crossy/db";
import { endPools, stopContainer } from "@crossy/db/testing";
import type { Board, ServerMessage } from "@crossy/protocol";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { WebSocket } from "ws";
import type { Connection } from "./actor";
import { ActorRegistry } from "./registry";
import { createSessionServer } from "./server";
import type { SessionServer } from "./server";

const HAND = "AQECZms1QGZ0zWA";
const BEARER = "hands-test-bearer";

let container: StartedPostgreSqlContainer;
let admin: Pool;
let pool: Pool;
let auth: FakeAuthProvider;
let server: SessionServer;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16-alpine").start();
  const connectionString = container.getConnectionUri();
  await applyMigrations(connectionString);
  admin = new Pool({ connectionString });
  pool = new Pool({ connectionString, options: "-c role=crossy_session" });
  auth = await createFakeAuthProvider();
  server = await createSessionServer({
    authPort: auth,
    pool,
    // Nothing is written until something makes it, so a hand can wait to be.
    actorOptions: { flushIntervalMs: 600_000 },
    internalBearer: BEARER,
  });
}, 180_000);
afterAll(async () => {
  await server?.close();
  await endPools(pool, admin);
  await stopContainer(container);
}, 60_000);
afterEach(() => vi.restoreAllMocks());

let rooms = 0;
/** One of its own for each room: the letters an invite code may have, counting up. */
const inviteCode = () =>
  String(10_000_000 + rooms++).replace(
    /\d/g,
    (digit) => "ABCDEFGHJK"[Number(digit)]!,
  );

/** A room of one row of five squares, and the people in it. */
async function room(...people: readonly string[]): Promise<string> {
  const [gameId, puzzleId] = [randomUUID(), randomUUID()];
  for (const id of people)
    await admin.query(
      "insert into users (user_id, is_anonymous) values ($1, false) on conflict do nothing",
      [id],
    );
  await admin.query("insert into puzzles (puzzle_id, data) values ($1, '{}')", [
    puzzleId,
  ]);
  await admin.query(
    `insert into games (game_id, puzzle_id, puzzle_snapshot, created_by, invite_code)
     values ($1, $2, $3, $4, $5)`,
    [
      gameId,
      puzzleId,
      JSON.stringify({
        rows: 1,
        cols: 5,
        blocks: [],
        solution: ["A", "B", "C", "D", "E"],
      }),
      people[0],
      inviteCode(),
    ],
  );
  for (const id of people)
    await admin.query(
      "insert into memberships (game_id, user_id, role) values ($1, $2, 'solver')",
      [gameId, id],
    );
  return gameId;
}

const registryOn = (on: Pool = pool, flushEventThreshold = 1_000) =>
  new ActorRegistry(on, () => new Date(), {
    flushIntervalMs: 600_000,
    flushEventThreshold,
  });
const person = (userId: string): Connection => ({
  userId,
  role: "solver",
  send: () => {},
});
const letter = (cell: number, hand?: string) => ({
  type: "placeLetter" as const,
  commandId: randomUUID(),
  cell,
  value: "ABCDE"[cell]!,
  ...(hand === undefined ? {} : { hand }),
});
const log = async (gameId: string) =>
  (
    await admin.query(
      "select * from cell_events where game_id = $1 order by seq",
      [gameId],
    )
  ).rows as unknown[];
/** The `seq`s of a room's hands, in order. */
const hands = async (gameId: string) =>
  (
    await admin.query<{ seq: number }>(
      "select seq::int from cell_hands where game_id = $1 order by seq",
      [gameId],
    )
  ).rows.map((row) => row.seq);
const stored = async (gameId: string) =>
  (
    await admin.query<{ board: { cells: unknown[] } }>(
      "select board from game_state where game_id = $1",
      [gameId],
    )
  ).rows[0]!.board;
/** What deleting an account does to what the sweep reads (the API's, apps/api/src/identity/deletion.ts). */
const leave = (userId: string) =>
  admin.query("update users set deleted_at = now() where user_id = $1", [
    userId,
  ]);
/** The cells of a room as a process that did not have it in memory reads them. */
const woken = async (gameId: string) =>
  (await registryOn().getOrHydrate(gameId))!
    .snapshotBoard([])
    .cells.slice(0, 2);

describe("hands have a table of their own (DESIGN.md §9; D54)", () => {
  it("keeps one for every handwritten write, one written over too, and none in the log or on the stored board (INV-5)", async () => {
    const ana = randomUUID();
    const gameId = await room(ana);
    const actor = (await registryOn().getOrHydrate(gameId))!;
    await actor.submit(person(ana), letter(0, HAND));
    await actor.submit(person(ana), { ...letter(1, HAND), pencil: true });
    await actor.submit(person(ana), letter(0, HAND));
    await actor.submit(person(ana), letter(2, HAND));
    await actor.submit(person(ana), letter(2));
    await actor.drain();
    expect(await hands(gameId)).toEqual([1, 2, 3, 4]);
    expect(JSON.stringify(await log(gameId))).not.toContain(HAND);
    expect((await stored(gameId)).cells.slice(0, 3)).toEqual([
      { v: "A", by: ana, handSeq: 3 },
      { v: "B", by: ana, p: true, handSeq: 2 },
      { v: "C", by: ana },
    ]);
    expect(await woken(gameId)).toEqual([
      { v: "A", by: ana, h: HAND },
      { v: "B", by: ana, p: true, h: HAND },
    ]);
    // What it woke with it saves again.
    const again = (await registryOn().getOrHydrate(gameId))!;
    await again.submit(person(ana), letter(3));
    await again.drain();
    expect((await stored(gameId)).cells[0]).toEqual({
      v: "A",
      by: ana,
      handSeq: 3,
    });
  });

  it("wakes a room whose hand is not there with the letter in print", async () => {
    const ana = randomUUID();
    const gameId = await room(ana);
    const actor = (await registryOn().getOrHydrate(gameId))!;
    await actor.submit(person(ana), letter(0, HAND));
    await actor.submit(person(ana), letter(1, HAND));
    await actor.drain();
    await admin.query("delete from cell_hands where game_id = $1 and seq = 1", [
      gameId,
    ]);
    expect(await woken(gameId)).toEqual([
      { v: "A", by: ana },
      { v: "B", by: ana, h: HAND },
    ]);
  });
});

describe("the hand sweep (DESIGN.md §8; D54)", () => {
  it("erases the hands of an account that has gone from every room, and nobody else's, and touches neither the log nor a letter (INV-1)", async () => {
    const [ana, bo] = [randomUUID(), randomUUID()];
    // Bo has yet to give a name, as an account that has gone has none.
    await admin.query(
      "insert into users (user_id, display_name) values ($1, null)",
      [bo],
    );
    const rooms = [await room(ana, bo), await room(bo, ana)];
    const registry = registryOn();
    for (const gameId of rooms) {
      const actor = (await registry.getOrHydrate(gameId))!;
      await actor.submit(person(ana), letter(0, HAND));
      await actor.submit(person(bo), letter(1, HAND));
      await actor.drain();
    }
    const asleep = registryOn();
    await asleep.sweepHands();
    expect(await Promise.all(rooms.map(hands))).toEqual([
      [1, 2],
      [1, 2],
    ]);

    const before = await Promise.all(rooms.map(log));
    await leave(ana);
    // A request of hers that was under way puts her name back, and she is no less gone.
    await admin.query(
      "update users set display_name = 'Ana' where user_id = $1",
      [ana],
    );
    // Two at once, and another.
    await Promise.all([asleep.sweepHands(), registryOn().sweepHands()]);
    expect(await asleep.sweepHands()).toEqual([]);
    for (const [n, gameId] of rooms.entries()) {
      expect(await hands(gameId)).toEqual([2]);
      expect(await log(gameId)).toEqual(before[n]);
      expect(await woken(gameId)).toEqual([
        { v: "A", by: ana },
        { v: "B", by: bo, h: HAND },
      ]);
    }
  });

  it("keeps the hands of somebody a host removed from the only room they were in, and stores what they wrote before they went", async () => {
    const ana = randomUUID();
    const gameId = await room(ana);
    const registry = registryOn();
    const actor = (await registry.getOrHydrate(gameId))!;
    await actor.submit(person(ana), letter(0, HAND));
    await actor.drain();
    await actor.submit(person(ana), letter(1, HAND));
    await admin.query("delete from memberships where user_id = $1", [ana]);
    await actor.drain();
    expect(await registry.sweepHands()).toEqual([]);
    expect(await hands(gameId)).toEqual([1, 2]);
    expect(await woken(gameId)).toEqual([
      { v: "A", by: ana, h: HAND },
      { v: "B", by: ana, h: HAND },
    ]);
  });

  it("erases those of an account that is gone and has a seat again, taken with a token that had not run out, and stores no more", async () => {
    const ana = randomUUID();
    const old = await room(ana);
    const registry = registryOn();
    const actor = (await registry.getOrHydrate(old))!;
    await actor.submit(person(ana), letter(0, HAND));
    await actor.drain();
    await leave(ana);
    const again = await room(ana);
    const other = (await registry.getOrHydrate(again))!;
    await other.submit(person(ana), letter(0, HAND));
    await other.drain();
    expect(await log(again)).toHaveLength(1);
    expect(await hands(again)).toEqual([]);
    expect(await registry.sweepHands()).toEqual([actor, other]);
    expect(await hands(old)).toEqual([]);
    expect(other.snapshotBoard([]).cells[0]).toEqual({ v: "A", by: ana });
  });

  it("takes them off a board in memory, one not written yet with them, and keeps none she writes after", async () => {
    const ana = randomUUID();
    const gameId = await room(ana);
    const registry = registryOn();
    const actor = (await registry.getOrHydrate(gameId))!;
    await actor.submit(person(ana), letter(0, HAND));
    await leave(ana);
    expect(await registry.sweepHands()).toEqual([actor]);
    expect(actor.snapshotBoard([]).cells[0]).toEqual({ v: "A", by: ana });

    // Her socket is still open. What she writes now shows until the next sweep, and is never kept.
    await actor.submit(person(ana), letter(1, HAND));
    await actor.drain();
    expect(await log(gameId)).toHaveLength(2);
    expect(await hands(gameId)).toEqual([]);
    expect(await registry.sweepHands()).toEqual([actor]);
    expect(actor.snapshotBoard([]).cells[1]).toEqual({ v: "B", by: ana });
  });
});

describe("when it runs (DESIGN.md §8; D54)", () => {
  const sweep = (bearer: string | null = BEARER) =>
    fetch(`${server.url.replace(/^ws/, "http")}/internal/hands/sweep`, {
      method: "POST",
      headers: bearer === null ? {} : { authorization: `Bearer ${bearer}` },
      body: "{}",
    });
  const gone = async () => {
    const ana = randomUUID();
    const gameId = await room(ana);
    const actor = (await registryOn().getOrHydrate(gameId))!;
    await actor.submit(person(ana), letter(0, HAND));
    await actor.drain();
    await leave(ana);
    return gameId;
  };

  it("as the server starts, and every so often after", async () => {
    const before = await gone();
    const short = await createSessionServer({
      authPort: auth,
      pool,
      sweepHandsIntervalMs: 50,
    });
    try {
      await expect.poll(() => hands(before)).toEqual([]);
      const after = await gone();
      await expect.poll(() => hands(after)).toEqual([]);
    } finally {
      await short.close();
    }
  });

  it("when told that an account has gone: everyone in a room with one is sent the board without it, and nothing is logged", async () => {
    const [ana, bo] = [randomUUID(), randomUUID()];
    const gameId = await room(ana, bo);
    const enter = async (userId: string) => {
      const ws = new WebSocket(`${server.url}/games/${gameId}/ws`);
      const heard: ServerMessage[] = [];
      ws.on("message", (data) =>
        heard.push(JSON.parse(String(data)) as ServerMessage),
      );
      await new Promise((resolve) => ws.once("open", resolve));
      const token = await auth.mint({ sub: userId });
      ws.send(JSON.stringify({ type: "hello", protocolVersion: 1, token }));
      const of = (type: string) => heard.filter((m) => m.type === type);
      await expect.poll(() => of("welcome").length).toBe(1);
      return { ws, of };
    };
    const [her, him] = [await enter(ana), await enter(bo)];
    her.ws.send(JSON.stringify(letter(0, HAND)));
    await expect.poll(() => him.of("cellSet").length).toBe(1);

    await leave(ana);
    const logged = (["log", "info", "warn", "error", "debug"] as const).map(
      (level) => vi.spyOn(console, level).mockImplementation(() => {}),
    );
    expect((await sweep()).status).toBe(200);
    await expect.poll(() => him.of("sync").length).toBe(1);
    const { board } = him.of("sync")[0] as { board: Board };
    expect(board.cells[0]).toEqual({ v: "A", by: ana });
    expect(board.seq).toBe(1);
    expect(logged.flatMap((spy) => spy.mock.calls)).toEqual([]);
    her.ws.close();
    him.ws.close();
  });

  it("for nobody without the bearer", async () => {
    expect((await sweep(null)).status).toBe(401);
    expect((await sweep("another")).status).toBe(403);
  });
});
