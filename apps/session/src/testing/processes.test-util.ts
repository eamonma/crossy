// What the tests of two processes with one game share (one-writer and one-process.integration.test.ts): a real
// Postgres, rooms, people without a socket and with one, and what the database has of a game.

import { randomUUID } from "node:crypto";
import { createFakeAuthProvider } from "@crossy/auth";
import { applyMigrations } from "@crossy/db";
import { endPools, stopContainer } from "@crossy/db/testing";
import type {
  ClientMessage,
  Role,
  ServerMessage,
  WelcomeMessage,
} from "@crossy/protocol";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { Pool } from "pg";
import { expect } from "vitest";
import { WebSocket } from "ws";
import { waitFor } from "@crossy/waits";
import type { Connection, GameActor } from "../actor";
import type { GameHolds } from "../holds";
import { ActorRegistry } from "../registry";
import type { SessionServer } from "../server";

export const BOOT_TIMEOUT_MS = 180_000;

export const ana = randomUUID();
export const bo = randomUUID();

export const loaded = async (
  process: ActorRegistry,
  gameId: string,
): Promise<GameActor> => (await process.getOrHydrate(gameId))!;

export interface Somebody extends Connection {
  readonly frames: ServerMessage[];
  readonly closes: number[];
}
/** Somebody in the room, who keeps what they are sent and the code their socket is closed with. */
export function somebody(userId: string): Somebody {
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

export const letter = (cell: number, value: string) => ({
  type: "placeLetter" as const,
  commandId: randomUUID(),
  cell,
  value,
});
export const check = () => ({
  type: "checkPuzzle" as const,
  commandId: randomUUID(),
});

export interface Kept {
  /** The stored board's letters, and the `seq` it is at. */
  readonly letters: readonly (string | null)[];
  readonly lastSeq: number;
  readonly status: string;
  /** Every `seq` of the three logs, in order. */
  readonly seqs: readonly number[];
  /** What the letters' log comes to when it is played back. */
  readonly played: readonly (string | null)[];
}
/** Everything up to the stored `seq` is in a log once, and the log and the board agree (INV-2, INV-5). */
export function expectWhole(game: Kept): void {
  expect(game.seqs).toEqual(
    Array.from({ length: game.lastSeq }, (_, i) => i + 1),
  );
  expect(game.letters).toEqual(game.played);
}

/** A socket on a server, once it is open. */
export async function socketOn(server: SessionServer, gameId: string) {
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
    /** Read nothing from now on, the server's goodbye included, as an app that is asleep. */
    sleep: () => socket.pause(),
    got: (type: ServerMessage["type"]) =>
      frames.filter((frame) => frame.type === type),
    closed: () => waitFor(() => expect(closedWith).not.toBeNull()),
    closedWith: () => closedWith,
    /** Once the server has read everything sent before, or has closed the socket. */
    heard: async () => {
      let answered = false;
      socket.once("pong", () => (answered = true));
      socket.ping();
      await waitFor(() => expect(answered || closedWith !== null).toBe(true));
    },
  };
}

export type Harness = Awaited<ReturnType<typeof startHarness>>;
/** A Postgres of its own with every migration applied, and what is done with it. `stop` it after the tests. */
export async function startHarness() {
  const container = await new PostgreSqlContainer("postgres:16-alpine").start();
  const connectionString = container.getConnectionUri();
  await applyMigrations(connectionString);
  const admin = new Pool({ connectionString });
  const pool = new Pool({
    connectionString,
    options: "-c role=crossy_session",
  });
  const auth = await createFakeAuthProvider();

  let rooms = 0;
  /** A room of one row of five squares, with Ana in it, and Bo as this. */
  async function room(bosRole: Role = "solver"): Promise<string> {
    const [gameId, puzzleId] = [randomUUID(), randomUUID()];
    for (const id of [ana, bo])
      await admin.query(
        "insert into users (user_id, is_anonymous) values ($1, false) on conflict do nothing",
        [id],
      );
    await admin.query(
      "insert into puzzles (puzzle_id, data) values ($1, '{}')",
      [puzzleId],
    );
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
    await admin.query(
      `insert into memberships (game_id, user_id, role)
       values ($1, $2, 'solver'), ($1, $3, $4)`,
      [gameId, ana, bo, bosRole],
    );
    return gameId;
  }

  /**
   * A process: what it takes it keeps in memory until it is told to save, or its room is put to sleep. With no
   * `holds` it takes no game before it loads it, as before 0048.
   */
  const processOn = ({
    on = pool,
    holds = null,
    waitMs = 5_000,
    passivateAfterMs,
  }: {
    on?: Pool;
    holds?: GameHolds | null;
    waitMs?: number;
    passivateAfterMs?: number;
  } = {}): ActorRegistry =>
    new ActorRegistry(
      on,
      () => new Date(),
      {
        flushIntervalMs: 600_000,
        flushEventThreshold: 1_000,
        stayFlushMs: 600_000,
      },
      undefined,
      undefined,
      passivateAfterMs,
      holds,
      { waitMs, askEveryMs: 20 },
    );

  /** Do something while every save of this game has to wait, its stored row being held until then. */
  async function whileHeld<T>(
    gameId: string,
    act: () => Promise<T>,
  ): Promise<T> {
    const client = await admin.connect();
    try {
      await client.query("begin");
      await client.query(
        "select from game_state where game_id = $1 for update",
        [gameId],
      );
      return await act();
    } finally {
      await client.query("rollback");
      client.release();
    }
  }

  /** Do something on a database from before the session's processes said who has a game (0048). */
  async function beforeHolders(act: () => Promise<void>): Promise<void> {
    await admin.query("alter table game_holders rename to game_holders_later");
    await admin.query(
      "alter table session_processes rename to session_processes_later",
    );
    try {
      await act();
    } finally {
      await admin.query(
        "alter table game_holders_later rename to game_holders",
      );
      await admin.query(
        "alter table session_processes_later rename to session_processes",
      );
    }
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

  const hello = async (userId: string) => ({
    type: "hello" as const,
    protocolVersion: 1,
    token: await auth.mint({ sub: userId }),
  });

  /** Somebody who has come in: their socket, and the letters of the board they were welcomed with. */
  async function comeIn(server: SessionServer, gameId: string, userId: string) {
    const socket = await socketOn(server, gameId);
    socket.send(await hello(userId));
    await waitFor(() => expect(socket.got("welcome")).toHaveLength(1));
    const { board } = socket.got("welcome")[0] as WelcomeMessage;
    return { ...socket, letters: board.cells.map((cell) => cell.v) };
  }

  return {
    admin,
    pool,
    auth,
    room,
    processOn,
    beforeHolders,
    whileHeld,
    kept,
    hello,
    comeIn,
    stop: async () => {
      await endPools(pool, admin);
      await stopContainer(container);
    },
  };
}
