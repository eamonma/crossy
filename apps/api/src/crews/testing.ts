// The crews suites' shared setup. For tests only: no route imports it. The app is driven in-process over
// a throwaway Postgres where its pool runs as the `crossy_api` role, so a missing grant fails a test. A
// second pool, as the owner of the database, writes what the session would and looks at rows. The clock
// is moved by hand.
//
// No silent skips (repo rule): with no Docker the suite fails.
import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { Pool } from "pg";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { createFakeAuthProvider } from "@crossy/auth";
import { applyMigrations } from "@crossy/db";
import { endPools, stopContainer } from "@crossy/db/testing";
import type { Crew, Invitations } from "@crossy/protocol";
import type { AnalyticsEvent } from "../analytics/analytics";
import { createFakeFeatureFlags } from "../analytics/fake-feature-flags";
import { buildApp } from "../app";
import type { ApiEnv, AppDeps } from "../context";
import { createDb } from "../db/client";
import type { Db } from "../db/client";
import type { Here } from "./presence";

export const BOOT_TIMEOUT_MS = 180_000;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** Letters and clues no answer may hold. INV-6 tests look for them in whole bodies. */
export const SECRETS = ["ZQX", "JKV", "secret clue"] as const;
/** A 3 by 3 with two black squares, in the shape of the wire's example. */
export const FACE = {
  title: "Second Breakfast",
  rows: 3,
  cols: 3,
  mask: ["..#", "...", "#.."],
};
const CONNECTIONS = 8;

export interface Person {
  readonly id: string;
  readonly token: string;
  readonly name: string;
}

export interface Harness {
  readonly db: Db;
  readonly admin: Pool;
  readonly clock: { now: number };
  /** What the session would say, by game. A game not set is one nobody has open. */
  readonly rooms: Map<string, Here>;
  readonly events: AnalyticsEvent[];
  makeApp(overrides?: Partial<AppDeps>): Hono<ApiEnv>;
  /** A full account with the flag on, or a guest. */
  person(name: string, as?: "guest" | "unflagged"): Promise<Person>;
  people(...names: string[]): Promise<Person[]>;
  call(
    who: Person | null,
    method: string,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<Response>;
  /** The body of a call that must answer `status`. */
  ok<T>(
    who: Person | null,
    method: string,
    path: string,
    body?: unknown,
    status?: number,
  ): Promise<T>;
  /** A puzzle in the library. */
  puzzle(): Promise<string>;
  /** A room these people have a seat in, the first its host, solved a minute after unless `on`. */
  room(people: readonly Person[], on?: "on"): Promise<string>;
  seat(gameId: string, who: Person): Promise<void>;
  /** What the session writes when a puzzle is solved, or a host closes a room. */
  solve(gameId: string, stats?: object): Promise<void>;
  close(gameId: string): Promise<void>;
  /** A crew of these people, all of them in it, made from a finished room. */
  crew(...people: Person[]): Promise<Crew & { readonly token: string }>;
  /** The same, of whom the others have only been asked. The room they were asked at comes with it. */
  asked(
    maker: Person,
    others: readonly Person[],
  ): Promise<{ crew: Crew; gameId: string; token: string }>;
  /** Start a puzzle for a crew through the route. The game, and its invite code. */
  start(
    who: Person,
    crewId: string,
    puzzleId?: string,
  ): Promise<{ gameId: string; inviteCode: string }>;
  invitations(who: Person): Promise<Invitations>;
  tokenOf(crewId: string, who: Person): Promise<string>;
  rows(sql: string, values?: unknown[]): Promise<Record<string, unknown>[]>;
  /** Later than now, for the API and for what this writes. */
  wait(ms: number): Date;
  stop(): Promise<void>;
}

let codes = 0;
/** A distinct invite code: eight characters of the code's own alphabet. */
function inviteCode(): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let n = (codes += 1);
  let code = "";
  for (let i = 0; i < 8; i += 1) {
    code = alphabet[n % 32]! + code;
    n = Math.floor(n / 32);
  }
  return code;
}

/** `more` is what this suite injects beside the usual, once there is a database to inject it over. */
export async function startHarness(
  more: (h: Pick<Harness, "db" | "clock">) => Partial<AppDeps> = () => ({}),
): Promise<Harness> {
  let container: StartedPostgreSqlContainer;
  try {
    container = await new PostgreSqlContainer("postgres:16-alpine").start();
  } catch (cause) {
    throw new Error(
      "Testcontainers could not start Postgres. This suite needs a running Docker daemon and " +
        "does not skip without one.",
      { cause },
    );
  }
  const connectionString = container.getConnectionUri();
  await applyMigrations(connectionString);
  const api = new Pool({
    connectionString,
    options: "-c role=crossy_api",
    max: CONNECTIONS,
    idleTimeoutMillis: 0,
  });
  api.on("error", () => undefined);
  // Opened here and kept: connecting to a container on a Mac now and then takes seconds.
  const opened = await Promise.all(
    Array.from({ length: CONNECTIONS }, () => api.connect()),
  );
  for (const client of opened) client.release();
  const admin = new Pool({ connectionString });
  const db = createDb(api);
  const auth = await createFakeAuthProvider();
  const flags = createFakeFeatureFlags();
  // From now on, since a seat taken through a route is timed by the database.
  const clock = { now: Date.now() };
  const rooms = new Map<string, Here>();
  const events: AnalyticsEvent[] = [];

  const makeApp = (overrides: Partial<AppDeps> = {}): Hono<ApiEnv> =>
    buildApp({
      db,
      authPort: auth,
      sessionWsBase: "wss://session.crossy.test",
      featureFlags: flags,
      analytics: {
        capture: (event) => void events.push(event),
        shutdown: () => Promise.resolve(),
      },
      roomPresence: {
        here: (ids) =>
          Promise.resolve(
            new Map(
              ids.map((id) => [
                id,
                rooms.has(id) ? rooms.get(id)! : new Set<string>(),
              ]),
            ),
          ),
      },
      clock: () => new Date(clock.now),
      ...overrides,
    });
  const app = makeApp(more({ db, clock }));

  const harness: Harness = {
    db,
    admin,
    clock,
    rooms,
    events,
    makeApp,
    async person(name, as) {
      const id = randomUUID();
      if (as === undefined) flags.turnOn("crews", id);
      await admin.query(
        `insert into users (user_id, display_name, avatar, is_anonymous)
         values ($1, $2, $3, $4)`,
        [id, name, `https://pictures.test/${id}.png`, as === "guest"],
      );
      const token =
        as === "guest"
          ? await auth.mintAnonymous({ sub: id })
          : await auth.mintUpgraded({ sub: id });
      return { id, token, name };
    },
    people: (...names) => Promise.all(names.map((n) => harness.person(n))),
    async call(who, method, path, body, headers = {}) {
      return app.request(path, {
        method,
        headers: {
          ...(who !== null && { authorization: `Bearer ${who.token}` }),
          ...(body !== undefined && { "content-type": "application/json" }),
          ...headers,
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    },
    async ok<T>(
      who: Person | null,
      method: string,
      path: string,
      body?: unknown,
      status?: number,
    ): Promise<T> {
      const res = await harness.call(who, method, path, body);
      const text = await res.text();
      if (status === undefined ? !res.ok : res.status !== status)
        throw new Error(`${method} ${path} answered ${res.status}: ${text}`);
      return (text === "" ? null : JSON.parse(text)) as T;
    },
    async puzzle() {
      const puzzleId = randomUUID();
      // Squares that hold several letters, so a leaked one is easy to look for.
      const solution = ["ZQX", "JKV", null, "X", "J", "K", null, "V", "A"];
      const data = {
        rows: FACE.rows,
        cols: FACE.cols,
        blocks: [2, 6],
        circles: [],
        clues: {
          across: [{ number: 1, text: "secret clue", cellIndices: [0, 1] }],
          down: [],
        },
        solution,
      };
      await admin.query(
        "insert into puzzles (puzzle_id, data, title) values ($1, $2, $3)",
        [puzzleId, data, FACE.title],
      );
      return puzzleId;
    },
    async room(people, on) {
      const gameId = randomUUID();
      const puzzleId = await harness.puzzle();
      await admin.query(
        `insert into games (game_id, puzzle_id, puzzle_snapshot, invite_code, created_by, created_at)
         select $1, puzzle_id, data, $3, $4, $5 from puzzles where puzzle_id = $2`,
        [gameId, puzzleId, inviteCode(), people[0]!.id, new Date(clock.now)],
      );
      for (const [i, who] of people.entries()) {
        await admin.query(
          "insert into memberships (game_id, user_id, role, joined_at) values ($1, $2, $3, $4)",
          [
            gameId,
            who.id,
            i === 0 ? "host" : "solver",
            new Date(clock.now + i),
          ],
        );
      }
      if (on === undefined) {
        harness.wait(MINUTE);
        await harness.solve(gameId);
      }
      return gameId;
    },
    async seat(gameId, who) {
      await admin.query(
        "insert into memberships (game_id, user_id, role, joined_at) values ($1, $2, 'solver', $3)",
        [gameId, who.id, new Date(clock.now)],
      );
    },
    async solve(
      gameId,
      stats = { solveTimeSeconds: 90, activeSolveSeconds: 60 },
    ) {
      await admin.query(
        `insert into game_state (game_id, status, completed_at, stats, board)
         values ($1, 'completed', $2, $3, '[{"v":"ZQX"}]')
         on conflict (game_id) do update
           set status = 'completed', completed_at = excluded.completed_at, stats = excluded.stats`,
        [gameId, new Date(clock.now), stats],
      );
    },
    async close(gameId) {
      await admin.query(
        `insert into game_state (game_id, status, abandoned_at) values ($1, 'abandoned', $2)
         on conflict (game_id) do update
           set status = 'abandoned', abandoned_at = excluded.abandoned_at`,
        [gameId, new Date(clock.now)],
      );
    },
    async crew(maker, ...others) {
      const gameId = await harness.room([maker!, ...others]);
      const { crew } = await harness.ok<{ crew: Crew }>(
        maker!,
        "POST",
        "/crews",
        {
          fromGameId: gameId,
          people: others.map((p) => p.id),
        },
      );
      const token = await harness.tokenOf(crew.crewId, maker!);
      for (const other of others) {
        harness.wait(1_000);
        await harness.ok(other, "POST", "/crews/join", { token });
      }
      harness.wait(1_000);
      return { ...crew, token };
    },
    async asked(maker, others) {
      const gameId = await harness.room([maker, ...others]);
      const { crew } = await harness.ok<{ crew: Crew }>(
        maker,
        "POST",
        "/crews",
        { fromGameId: gameId, people: others.map((p) => p.id) },
      );
      // Two people who came in at one instant are told apart by id, so nobody comes in at this one.
      harness.wait(1_000);
      return { crew, gameId, token: await harness.tokenOf(crew.crewId, maker) };
    },
    async start(who, crewId, puzzleId) {
      const game = await harness.ok<{ gameId: string; inviteCode: string }>(
        who,
        "POST",
        "/games",
        { puzzleId: puzzleId ?? (await harness.puzzle()), crewId },
        201,
      );
      harness.wait(1_000);
      return game;
    },
    invitations: (who) => harness.ok(who, "GET", "/invitations"),
    async tokenOf(crewId, who) {
      const { link } = await harness.ok<{ link: string }>(
        who,
        "GET",
        `/crews/${crewId}`,
      );
      return link.slice(link.lastIndexOf("/") + 1);
    },
    async rows(sql, values = []) {
      const { rows } = await admin.query(sql, values);
      return rows as Record<string, unknown>[];
    },
    wait(ms) {
      clock.now += ms;
      return new Date(clock.now);
    },
    async stop() {
      await endPools(api, admin);
      await stopContainer(container);
    },
  };
  return harness;
}
