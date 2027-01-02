// Two processes with one game (DESIGN.md §9; INV-7), which is what a deploy is for a few seconds, and what a
// process that is stopping does with a letter that comes late (INV-5). Against a real Postgres as the
// crossy_session role. Two registries on one database are two processes; the last tests start whole servers
// with a socket on each. No silent skips: without a container runtime the suite fails.

import { randomUUID } from "node:crypto";
import { createFakeAuthProvider } from "@crossy/auth";
import type { FakeAuthProvider } from "@crossy/auth";
import { applyMigrations } from "@crossy/db";
import { endPools, stopContainer } from "@crossy/db/testing";
import type {
  ClientMessage,
  ServerMessage,
  WelcomeMessage,
} from "@crossy/protocol";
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
import type { Connection, GameActor } from "./actor";
import { ActorRegistry } from "./registry";
import { createSessionServer } from "./server";
import type { SessionServer } from "./server";
import { AnotherWriterError } from "./writer";

let container: StartedPostgreSqlContainer;
let admin: Pool;
let pool: Pool;
let auth: FakeAuthProvider;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16-alpine").start();
  const connectionString = container.getConnectionUri();
  await applyMigrations(connectionString);
  admin = new Pool({ connectionString });
  pool = new Pool({ connectionString, options: "-c role=crossy_session" });
  auth = await createFakeAuthProvider();
}, 180_000);
afterAll(async () => {
  await endPools(pool, admin);
  await stopContainer(container);
}, 60_000);
afterEach(() => vi.restoreAllMocks());

const ana = randomUUID();
const bo = randomUUID();

let rooms = 0;
/** A room of one row of five squares, with Ana and Bo in it. */
async function room(): Promise<string> {
  const [gameId, puzzleId] = [randomUUID(), randomUUID()];
  for (const id of [ana, bo])
    await admin.query(
      "insert into users (user_id, is_anonymous) values ($1, false) on conflict do nothing",
      [id],
    );
  await admin.query("insert into puzzles (puzzle_id, data) values ($1, '{}')", [
    puzzleId,
  ]);
  const inviteCode = String(10_000_000 + rooms++).replace(
    /\d/g,
    (digit) => "ABCDEFGHJK"[Number(digit)]!,
  );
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
      ana,
      inviteCode,
    ],
  );
  for (const id of [ana, bo])
    await admin.query(
      "insert into memberships (game_id, user_id, role) values ($1, $2, 'solver')",
      [gameId, id],
    );
  return gameId;
}

/** A process: what it takes it keeps in memory until it is told to save. */
const processOn = (on: Pool = pool) =>
  new ActorRegistry(on, () => new Date(), {
    flushIntervalMs: 600_000,
    flushEventThreshold: 1_000,
  });
const loaded = async (
  process: ActorRegistry,
  gameId: string,
): Promise<GameActor> => (await process.getOrHydrate(gameId))!;

interface Somebody extends Connection {
  readonly frames: ServerMessage[];
  readonly closes: number[];
}
/** Somebody in the room, who keeps what they are sent and the code their socket is closed with. */
function somebody(userId: string): Somebody {
  const frames: ServerMessage[] = [];
  const closes: number[] = [];
  return {
    userId,
    role: "solver",
    frames,
    closes,
    send: (frame) => frames.push(frame),
    close: (code) => closes.push(code),
  };
}

const letter = (cell: number, value: string) => ({
  type: "placeLetter" as const,
  commandId: randomUUID(),
  cell,
  value,
});
const check = () => ({ type: "checkPuzzle" as const, commandId: randomUUID() });

interface Kept {
  /** The stored board's letters, and the `seq` it is at. */
  readonly letters: readonly (string | null)[];
  readonly lastSeq: number;
  readonly status: string;
  /** Every `seq` of the three logs, in order. */
  readonly seqs: readonly number[];
  /** What the letters' log comes to when it is played back. */
  readonly played: readonly (string | null)[];
}
/** What the database has of a game. */
async function kept(gameId: string): Promise<Kept> {
  const state = await admin.query<{
    status: string;
    last_seq: string;
    board: { cells: { v: string | null }[] };
  }>("select status, last_seq, board from game_state where game_id = $1", [
    gameId,
  ]);
  const letters = await admin.query<{ cell: number; value: string | null }>(
    "select cell, value from cell_events where game_id = $1 order by seq",
    [gameId],
  );
  const seqs = await admin.query<{ seq: number }>(
    `select seq::int from cell_events where game_id = $1
      union all select seq::int from check_events where game_id = $1
      union all select seq::int from check_vote_events where game_id = $1
      order by seq`,
    [gameId],
  );
  const played: (string | null)[] = [null, null, null, null, null];
  for (const { cell, value } of letters.rows) played[cell] = value;
  const row = state.rows[0];
  return {
    letters: row?.board.cells.map((cell) => cell.v) ?? [],
    lastSeq: Number(row?.last_seq ?? 0),
    status: row?.status ?? "none",
    seqs: seqs.rows.map((each) => each.seq),
    played,
  };
}

/** Everything up to the stored `seq` is in a log once, and the log and the board agree (INV-2, INV-5). */
function expectWhole(game: Kept): void {
  expect(game.seqs).toEqual(
    Array.from({ length: game.lastSeq }, (_, i) => i + 1),
  );
  expect(game.letters).toEqual(game.played);
}

describe("INV-7: two processes with one game never both save it", () => {
  it("refuses the second, which is further on, and its letters are in neither the log nor the board", async () => {
    const gameId = await room();
    const first = await loaded(processOn(), gameId);
    const second = await loaded(processOn(), gameId);
    await first.submit(somebody(ana), letter(0, "A"));
    await second.submit(somebody(bo), letter(1, "X"));
    await second.submit(somebody(bo), letter(2, "Y"));

    await first.drain();
    await expect(second.drain()).rejects.toBeInstanceOf(AnotherWriterError);

    const game = await kept(gameId);
    expect(game.letters).toEqual(["A", null, null, null, null]);
    expectWhole(game);
  });

  it("refuses the second, which is behind, and goes on refusing once it would have counted past the first", async () => {
    const gameId = await room();
    const first = await loaded(processOn(), gameId);
    const second = await loaded(processOn(), gameId);
    for (const cell of [0, 1, 2])
      await first.submit(somebody(ana), letter(cell, "ABC"[cell]!));
    await second.submit(somebody(bo), letter(4, "X"));

    await first.drain();
    await expect(second.drain()).rejects.toBeInstanceOf(AnotherWriterError);
    for (const cell of [0, 1, 2, 3])
      await second.submit(somebody(bo), letter(cell, "Y"));
    await second.drain();

    const game = await kept(gameId);
    expect(game.letters).toEqual(["A", "B", "C", null, null]);
    expectWhole(game);
  });

  it.each(["the letter", "the check"])(
    "refuses a letter and a check with one seq, which are in different tables, when %s is saved first",
    async (saved) => {
      const gameId = await room();
      const before = await loaded(processOn(), gameId);
      for (const cell of [0, 1, 2, 3, 4])
        await before.submit(somebody(ana), letter(cell, "Z"));
      await before.drain();

      const typing = await loaded(processOn(), gameId);
      const checking = await loaded(processOn(), gameId);
      await typing.submit(somebody(ana), letter(0, "A"));
      await checking.submit(somebody(bo), check());
      const [first, second] =
        saved === "the letter" ? [typing, checking] : [checking, typing];

      await first.drain();
      await expect(second.drain()).rejects.toBeInstanceOf(AnotherWriterError);

      const game = await kept(gameId);
      expect(game.letters[0]).toBe(saved === "the letter" ? "A" : "Z");
      expectWhole(game);
    },
  );

  it("INV-3: a finish that is refused is told to nobody", async () => {
    const gameId = await room();
    const first = await loaded(processOn(), gameId);
    const second = await loaded(processOn(), gameId);
    const there = somebody(bo);
    second.addConnection(there);
    await first.submit(somebody(ana), letter(0, "Z"));
    await first.drain();

    for (const cell of [0, 1, 2, 3])
      await second.submit(there, letter(cell, "ABCD"[cell]!));
    await expect(second.submit(there, letter(4, "E"))).rejects.toBeInstanceOf(
      AnotherWriterError,
    );

    expect(there.frames.map((frame) => frame.type)).not.toContain(
      "gameCompleted",
    );
    expect(await kept(gameId)).toMatchObject({ status: "ongoing", lastSeq: 1 });
  });

  it("INV-4: ending a game that another process has saved is refused, and works when it is asked again", async () => {
    const gameId = await room();
    const process = processOn();
    const behind = await loaded(process, gameId);
    const other = await loaded(processOn(), gameId);
    await other.submit(somebody(bo), letter(0, "A"));
    await other.drain();

    await expect(behind.abandon(ana)).rejects.toBeInstanceOf(
      AnotherWriterError,
    );
    await expect(behind.abandon(ana)).rejects.toThrow();
    await (await loaded(process, gameId)).abandon(ana);

    expect(await kept(gameId)).toMatchObject({
      status: "abandoned",
      letters: ["A", null, null, null, null],
      lastSeq: 2,
    });
  });
});

/**
 * A process whose next commit goes wrong: it lands and only its answer is lost, or it never arrives.
 * Everything after is as it should be.
 */
function processLosing(what: "the answer" | "the commit"): ActorRegistry {
  let lost = false;
  const connect = async () => {
    const client = await pool.connect();
    const query = async (text: string, values?: unknown[]) => {
      if (text !== "commit" || lost) return client.query(text, values);
      lost = true;
      await client.query(what === "the answer" ? "commit" : "rollback");
      throw new Error("Connection terminated unexpectedly");
    };
    return { query, release: () => client.release() };
  };
  return processOn({
    connect,
    query: (text: string, values?: unknown[]) => pool.query(text, values),
  } as unknown as Pool);
}

describe("INV-5: a save that is tried again", () => {
  it.each(["the answer", "the commit"] as const)(
    "passes when %s was lost, with what was typed since, and the room stays",
    async (what) => {
      const gameId = await room();
      const actor = await loaded(processLosing(what), gameId);
      const there = somebody(ana);
      actor.addConnection(there);
      await actor.submit(there, letter(0, "A"));
      await expect(actor.drain()).rejects.toThrow("Connection terminated");
      expect(there.closes).toEqual([]);

      await actor.submit(there, letter(1, "B"));
      await actor.drain();
      await actor.submit(there, letter(2, "C"));
      await actor.drain();

      const game = await kept(gameId);
      expect(game.letters).toEqual(["A", "B", "C", null, null]);
      expectWhole(game);
    },
  );

  it("is refused when another process took the same seq with the same command", async () => {
    const gameId = await room();
    const first = await loaded(processLosing("the commit"), gameId);
    const second = await loaded(processOn(), gameId);
    // Their app sent the letter to one process, lost the connection, and sent it again to the other.
    const sentTwice = letter(0, "A");
    await first.submit(somebody(ana), sentTwice);
    await expect(first.drain()).rejects.toThrow("Connection terminated");
    await second.submit(somebody(ana), sentTwice);
    await second.drain();

    await first.submit(somebody(ana), letter(1, "B"));
    await expect(first.drain()).rejects.toBeInstanceOf(AnotherWriterError);

    const game = await kept(gameId);
    expect(game.letters).toEqual(["A", null, null, null, null]);
    expectWhole(game);
  });

  it("is refused when its first try landed and another process has gone on from there", async () => {
    const gameId = await room();
    const first = await loaded(processLosing("the answer"), gameId);
    await first.submit(somebody(ana), letter(0, "A"));
    await expect(first.drain()).rejects.toThrow("Connection terminated");
    const second = await loaded(processOn(), gameId);
    await second.submit(somebody(bo), letter(1, "B"));
    await second.drain();

    await first.submit(somebody(ana), letter(1, "X"));
    await expect(first.drain()).rejects.toBeInstanceOf(AnotherWriterError);

    const game = await kept(gameId);
    expect(game.letters).toEqual(["A", "B", null, null, null]);
    expectWhole(game);
  });
});

describe("INV-5: a room that is put to sleep", () => {
  it("stays awake when somebody came, typed and left while the last of it was being written", async () => {
    const gameId = await room();
    const process = new ActorRegistry(
      pool,
      () => new Date(),
      { flushIntervalMs: 600_000, stayFlushMs: 600_000 },
      undefined,
      undefined,
      0,
    );
    const actor = await loaded(process, gameId);
    const visitor = somebody(ana);
    // A visit to be written, which putting the room to sleep waits for.
    actor.addConnection(visitor);
    actor.removeConnection(visitor);
    const client = await admin.connect();
    await client.query("begin");
    await client.query("lock table room_stays");
    const swept = process.sweep();
    await vi.waitFor(async () => {
      const waiting = await admin.query(
        "select from pg_locks where not granted and relation = 'room_stays'::regclass",
      );
      expect(waiting.rows).toHaveLength(1);
    });
    actor.addConnection(visitor);
    await actor.submit(visitor, letter(0, "A"));
    actor.removeConnection(visitor);
    await client.query("rollback");
    client.release();

    expect(await swept).toBe(0);
    expect(await process.sweep()).toBe(1);
    expect((await kept(gameId)).letters[0]).toBe("A");
  });
});

/** A socket on a server, once it is open. */
async function socketOn(server: SessionServer, gameId: string) {
  const socket = new WebSocket(`${server.url}/games/${gameId}/ws`);
  const frames: ServerMessage[] = [];
  let closedWith: number | null = null;
  socket.on("message", (data) => {
    frames.push(JSON.parse(String(data)) as ServerMessage);
  });
  socket.on("close", (code) => {
    closedWith = code;
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  return {
    send: (message: ClientMessage) => socket.send(JSON.stringify(message)),
    close: () => socket.close(),
    got: (type: ServerMessage["type"]) =>
      frames.filter((frame) => frame.type === type),
    closed: () => vi.waitFor(() => expect(closedWith).not.toBeNull()),
    closedWith: () => closedWith,
    /** Once the server has read everything sent before, or has closed the socket. */
    heard: async () => {
      let answered = false;
      socket.once("pong", () => (answered = true));
      socket.ping();
      await vi.waitFor(() =>
        expect(answered || closedWith !== null).toBe(true),
      );
    },
  };
}

const hello = async (userId: string) => ({
  type: "hello" as const,
  protocolVersion: 1,
  token: await auth.mint({ sub: userId }),
});

/** Somebody who has come in: their socket, and the letters of the board they were welcomed with. */
async function comeIn(server: SessionServer, gameId: string, userId: string) {
  const socket = await socketOn(server, gameId);
  socket.send(await hello(userId));
  await vi.waitFor(() => expect(socket.got("welcome")).toHaveLength(1));
  const { board } = socket.got("welcome")[0] as WelcomeMessage;
  return { ...socket, letters: board.cells.map((cell) => cell.v) };
}

const serverWith = (flushEventThreshold: number) =>
  createSessionServer({
    authPort: auth,
    pool,
    actorOptions: { flushIntervalMs: 600_000, flushEventThreshold },
  });

describe("INV-7: two servers on one database, with somebody on each", () => {
  it("sends whoever is on the second back for the stored board, and says so in the log", async () => {
    const errors = vi.spyOn(console, "error").mockReturnValue(undefined);
    const gameId = await room();
    const [old, next] = [await serverWith(1), await serverWith(1)];
    try {
      const onOld = await comeIn(old, gameId, ana);
      const onNext = await comeIn(next, gameId, bo);
      onOld.send(letter(0, "A"));
      await vi.waitFor(async () =>
        expect((await kept(gameId)).lastSeq).toBe(1),
      );
      onNext.send(letter(1, "X"));

      // 1001 is the close every client connects again after (PROTOCOL.md §2).
      await onNext.closed();
      expect(onNext.closedWith()).toBe(1001);
      expect(errors.mock.calls.flat().filter(isAnotherWriter)).toHaveLength(1);
      const again = await comeIn(next, gameId, bo);
      expect(again.letters).toEqual(["A", null, null, null, null]);
      again.send(letter(1, "B"));
      await vi.waitFor(async () =>
        expect((await kept(gameId)).lastSeq).toBe(2),
      );

      // The new server has the game now, so the old one is the second.
      onOld.send(letter(2, "Y"));
      await onOld.closed();
      expect(onOld.closedWith()).toBe(1001);
      expect(again.closedWith()).toBeNull();

      const game = await kept(gameId);
      expect(game.letters).toEqual(["A", "B", null, null, null]);
      expectWhole(game);
    } finally {
      await old.close();
      await next.close();
    }
  });
});
const isAnotherWriter = (logged: unknown) =>
  logged instanceof AnotherWriterError;

/** Do something while every save of this game has to wait, its stored row being held until then. */
async function whileHeld(
  gameId: string,
  act: () => Promise<void>,
): Promise<void> {
  const client = await admin.connect();
  try {
    await client.query("begin");
    await client.query("select from game_state where game_id = $1 for update", [
      gameId,
    ]);
    await act();
  } finally {
    await client.query("rollback");
    client.release();
  }
}

/** A room that has a stored row, so that it can be held. */
async function roomWithALetter(): Promise<string> {
  const gameId = await room();
  const before = await loaded(processOn(), gameId);
  await before.submit(somebody(bo), letter(0, "A"));
  await before.drain();
  return gameId;
}

describe("INV-5: a server that is stopping loses no letter it told a room about", () => {
  it("takes nothing more in a room it has saved, while it still saves another", async () => {
    const server = await serverWith(1_000);
    const [saved, held] = [await room(), await roomWithALetter()];
    // Rooms are saved in the order they were opened.
    const early = await comeIn(server, saved, ana);
    const late = await comeIn(server, held, bo);
    early.send(letter(0, "A"));
    late.send(letter(1, "B"));
    await vi.waitFor(() => {
      expect(early.got("cellSet")).toHaveLength(1);
      expect(late.got("cellSet")).toHaveLength(1);
    });

    let stopped = Promise.resolve();
    await whileHeld(held, async () => {
      stopped = server.drain();
      await vi.waitFor(async () => expect((await kept(saved)).lastSeq).toBe(1));
      early.send(letter(1, "B"));
      await early.heard();
    });
    await stopped;

    expect((await kept(saved)).lastSeq).toBe(early.got("cellSet").length);
    expect((await kept(held)).lastSeq).toBe(2);
    await early.closed();
    expect(early.closedWith()).toBe(1001);
  });

  it("lets nobody in once it has begun to stop, whose letters it would not save", async () => {
    const server = await serverWith(1_000);
    const [fresh, held] = [await room(), await roomWithALetter()];
    const late = await comeIn(server, held, bo);
    late.send(letter(1, "B"));
    await vi.waitFor(() => expect(late.got("cellSet")).toHaveLength(1));
    // Their socket is open, and their hello is still on its way.
    const arriving = await socketOn(server, fresh);

    let stopped = Promise.resolve();
    await whileHeld(held, async () => {
      stopped = server.drain();
      arriving.send(await hello(ana));
      await vi.waitFor(() =>
        expect(
          arriving.closedWith() ?? arriving.got("welcome").length,
        ).toBeTruthy(),
      );
    });
    await stopped;

    expect(arriving.got("welcome")).toEqual([]);
    expect(arriving.closedWith()).toBe(1001);
  });
});
