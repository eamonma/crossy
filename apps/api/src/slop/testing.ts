// The Slop suites' shared setup. For tests only: no route imports it. The app is driven in-process over a
// throwaway Postgres where its pool runs as the `crossy_api` role. The maker is a fake that writes its own
// tables through a pool of its own that runs as `crossy_slop`, as the real one does, so a missing
// grant on either side fails a test. A third pool, as the owner of the database, writes what the session
// would, looks at rows, and holds a lock when a race has to be run in one order. The clock is moved by
// hand.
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
import type { Feature, SlopWait } from "@crossy/protocol";
import { compile, createDocument, derive } from "@crossy/studio";
import type { AnalyticsEvent } from "../analytics/analytics";
import { createFakeFeatureFlags } from "../analytics/fake-feature-flags";
import type { FakeFeatureFlags } from "../analytics/fake-feature-flags";
import { buildApp } from "../app";
import type { ApiEnv, AppDeps } from "../context";
import { createDb } from "../db/client";
import type { Db } from "../db/client";

export const BOOT_TIMEOUT_MS = 180_000;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const CONNECTIONS = 10;

/** The pattern of every puzzle the fake makes. */
export const MASK = [
  "....#....",
  "....#....",
  "....#....",
  "........#",
  "###...###",
  "#........",
  "....#....",
  "....#....",
  "....#....",
];
export const WORDS = "a pigeon's five year plan";
export const TITLE = "Coo d'État";

type Document = ReturnType<typeof createDocument>;

/** A finished 9 by 9 as a maker saves it: these letters, and a clue for each entry. */
export function finished(clue = "a clue", shift = 0): Document {
  const document = createDocument({
    rows: 9,
    cols: 9,
    preset: "mini",
    title: "What the document says",
    byline: "",
  });
  const letters = "ETAOINSHRDLUCMFWYPVBGKJQXZ";
  MASK.join("")
    .split("")
    .forEach((square, i) => {
      const letter = letters[(i * i + i * 5 + shift) % 26]!;
      // A letter is opaque outside the Studio, and is a string in the row a maker writes.
      document.grid.squares[i] = (
        square === "#" ? { kind: "block" } : { kind: "open", fill: letter }
      ) as Document["grid"]["squares"][number];
    });
  for (const entry of derive(document).entries)
    document.answers[entry.letters!] = {
      clues: [
        {
          id: `${entry.dir}${entry.number}`,
          parts: [{ t: `${clue} ${entry.number} ${entry.dir}` }],
          source: "suggested",
          accepted: true,
        },
      ],
    };
  return document;
}

/** Every answer of a document, in squares' letters. */
export const answersOf = (document: Document): string[] =>
  derive(document).entries.map((entry) => entry.letters!);

export interface Person {
  readonly id: string;
  readonly token: string;
  readonly name: string;
}

export interface Harness {
  readonly db: Db;
  readonly admin: Pool;
  readonly clock: { now: number };
  readonly events: AnalyticsEvent[];
  readonly flags: FakeFeatureFlags;
  readonly deps: AppDeps;
  makeApp(overrides?: Partial<AppDeps>): Hono<ApiEnv>;
  /** A full account with these features, both of Slop's unless told otherwise, or a guest. */
  person(name: string, as?: "guest" | readonly Feature[]): Promise<Person>;
  call(
    who: Person | null,
    method: string,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<Response>;
  /** The body of a call that must answer well, or with `status`. */
  ok<T>(
    who: Person | null,
    method: string,
    path: string,
    body?: unknown,
    status?: number,
  ): Promise<T>;
  /** Open a waiting room with an ask in it. */
  ask(who: Person, more?: object): Promise<SlopWait>;
  look(who: Person, roomId: string): Promise<SlopWait>;
  join(who: Person, wait: SlopWait): Promise<Response>;
  /** The maker, as itself. */
  readonly maker: {
    /** It says that it is running, now or then. */
    beat(at?: number): Promise<void>;
    /** Take an ask up, or save a step of it. Columns by name. */
    save(askId: string, columns: Record<string, unknown>): Promise<void>;
    /** Read and passed, with a title, and the pattern settled. */
    settled(askId: string, more?: Record<string, unknown>): Promise<void>;
    finish(askId: string, document?: unknown): Promise<void>;
    fail(
      askId: string,
      why: "refused" | "noCrossword" | "unfinished",
      more?: Record<string, unknown>,
    ): Promise<void>;
    /** Take up the ending of a puzzle that is a game, or finish it with a show. */
    stage(askId: string, show: object | null): Promise<void>;
    /** Write down a call to the model, at its price, now or then. Null is one from before prices. */
    call(
      askId: string,
      usd: number | null,
      more?: {
        readonly at?: number;
        readonly tokens?: readonly [read: number, written: number];
      },
    ): Promise<void>;
  };
  /** What the session writes when a puzzle is solved, or a host closes a room. */
  solve(gameId: string): Promise<void>;
  close(gameId: string): Promise<void>;
  /**
   * Start each of these while the waiting room, or its crew, is locked, the next once the one before is
   * waiting for the lock, and then let go. They go through in that order.
   */
  inOrder<T extends readonly unknown[]>(
    id: string,
    acts: { readonly [K in keyof T]: () => Promise<T[K]> },
    of?: "room" | "crew",
  ): Promise<T>;
  rows<R = Record<string, unknown>>(
    sql: string,
    values?: unknown[],
  ): Promise<R[]>;
  /** Later than now, for the API and for the maker. */
  wait(ms: number): void;
  stop(): Promise<void>;
}

/** `more` is what a suite injects beside the usual, once there is a database to inject it over. */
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
  const poolAs = (role: string, max: number): Pool => {
    const pool = new Pool({
      connectionString,
      options: `-c role=${role}`,
      max,
      idleTimeoutMillis: 0,
    });
    pool.on("error", () => undefined);
    return pool;
  };
  const api = poolAs("crossy_api", CONNECTIONS);
  const slop = poolAs("crossy_slop", 2);
  // Opened here and kept: connecting to a container on a Mac now and then takes seconds.
  const opened = await Promise.all(
    Array.from({ length: CONNECTIONS }, () => api.connect()),
  );
  for (const client of opened) client.release();
  const admin = new Pool({ connectionString });
  const db = createDb(api);
  const auth = await createFakeAuthProvider();
  const flags = createFakeFeatureFlags();
  const clock = { now: Date.now() };
  const events: AnalyticsEvent[] = [];

  const deps: AppDeps = {
    db,
    authPort: auth,
    sessionWsBase: "wss://session.crossy.test",
    featureFlags: flags,
    analytics: {
      capture: (event) => void events.push(event),
      shutdown: () => Promise.resolve(),
    },
    clock: () => new Date(clock.now),
    ...more({ db, clock }),
  };
  const makeApp = (overrides: Partial<AppDeps> = {}): Hono<ApiEnv> =>
    buildApp({ ...deps, ...overrides });
  const app = makeApp();

  const save = async (
    askId: string,
    columns: Record<string, unknown>,
  ): Promise<void> => {
    const row: Record<string, unknown> = { state: "words", ...columns };
    const names = Object.keys(row);
    const values = names.map((name) =>
      typeof row[name] === "object" && row[name] !== null
        ? JSON.stringify(row[name])
        : row[name],
    );
    await slop.query(
      `insert into slop_jobs (ask_id, ${names.join(", ")})
       values ($1, ${names.map((_, i) => `$${i + 2}`).join(", ")})
       on conflict (ask_id) do update
         set ${names.map((name) => `${name} = excluded.${name}`).join(", ")}`,
      [askId, ...values],
    );
  };
  const nowText = (): string => new Date(clock.now).toISOString();

  const harness: Harness = {
    db,
    admin,
    clock,
    events,
    flags,
    deps,
    makeApp,
    async person(name, as = ["slop", "slopmaking"]) {
      const id = randomUUID();
      const guest = as === "guest";
      if (!guest) for (const feature of as) flags.turnOn(feature, id);
      await admin.query(
        "insert into users (user_id, display_name, avatar, is_anonymous) values ($1, $2, $3, $4)",
        [id, name, `https://pictures.test/${id}.png`, guest],
      );
      const token = guest
        ? await auth.mintAnonymous({ sub: id })
        : await auth.mintUpgraded({ sub: id });
      return { id, token, name };
    },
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
    ask: (who, more = {}) =>
      harness.ok(
        who,
        "POST",
        "/slop/rooms",
        { words: WORDS, size: 9, level: "easy", ...more },
        201,
      ),
    look: (who, roomId) => harness.ok(who, "GET", `/slop/rooms/${roomId}`),
    join: (who, wait) =>
      harness.call(who, "POST", `/slop/link/${tokenOf(wait)}/join`),
    maker: {
      async beat(at = clock.now) {
        await slop.query(
          `insert into slop_maker (beat_at) values ($1)
           on conflict (one) do update set beat_at = excluded.beat_at`,
          [new Date(at)],
        );
      },
      save,
      settled: (askId, more = {}) =>
        save(askId, {
          state: "clues",
          checked: true,
          title: TITLE,
          idea: "Goals, for a bird.",
          mask: MASK,
          ...more,
        }),
      finish: (askId, document = finished()) =>
        save(askId, {
          state: "done",
          checked: true,
          title: TITLE,
          idea: "Goals, for a bird.",
          mask: MASK,
          document,
          finished_at: nowText(),
        }),
      fail: (askId, why, more = {}) =>
        save(askId, {
          state: "failed",
          failed: why,
          finished_at: nowText(),
          ...more,
        }),
      async stage(askId, show) {
        await slop.query(
          `insert into slop_endings (puzzle_id, ask_id, show, finished_at, work)
           select puzzle_id, ask_id, $2::jsonb, $3::timestamptz, '{"ideas": ["QUOKKA"]}' from slop_asks where ask_id = $1
           on conflict (puzzle_id) do update set show = excluded.show, finished_at = excluded.finished_at`,
          [
            askId,
            show === null ? null : JSON.stringify(show),
            show === null ? null : nowText(),
          ],
        );
      },
      async call(askId, usd, { at = clock.now, tokens = [100, 10] } = {}) {
        await slop.query(
          `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd, at)
           values ($1, 'words', 'writer', $2, $3, 0, 1, 'done', $4, $5)`,
          [askId, ...tokens, usd, new Date(at)],
        );
      },
    },
    async solve(gameId) {
      await admin.query(
        `insert into game_state (game_id, status, completed_at) values ($1, 'completed', $2)
         on conflict (game_id) do update set status = 'completed', completed_at = excluded.completed_at`,
        [gameId, new Date(clock.now)],
      );
    },
    async close(gameId) {
      await admin.query(
        `insert into game_state (game_id, status, abandoned_at) values ($1, 'abandoned', $2)
         on conflict (game_id) do update set status = 'abandoned', abandoned_at = excluded.abandoned_at`,
        [gameId, new Date(clock.now)],
      );
    },
    async inOrder<T extends readonly unknown[]>(
      id: string,
      acts: { readonly [K in keyof T]: () => Promise<T[K]> },
      of: "room" | "crew" = "room",
    ): Promise<T> {
      const holder = await admin.connect();
      try {
        await holder.query("begin");
        await holder.query(
          of === "room"
            ? "select 1 from slop_rooms where room_id = $1 for update"
            : "select 1 from crews where crew_id = $1 for update",
          [id],
        );
        const going: Promise<unknown>[] = [];
        for (const act of acts) {
          going.push(act());
          for (let tries = 0; ; tries += 1) {
            const [row] = await harness.rows<{ n: number }>(
              "select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock'",
            );
            if (row!.n >= going.length) break;
            if (tries > 200) throw new Error("nothing waited for the lock");
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
        }
        await holder.query("commit");
        return (await Promise.all(going)) as unknown as T;
      } finally {
        await holder.query("rollback");
        holder.release();
      }
    },
    async rows<R>(sql: string, values: unknown[] = []): Promise<R[]> {
      return (await admin.query(sql, values)).rows as R[];
    },
    wait(ms) {
      clock.now += ms;
    },
    async stop() {
      await endPools(api, slop, admin);
      await stopContainer(container);
    },
  };
  await harness.maker.beat();
  return harness;
}

export const tokenOf = (wait: SlopWait): string =>
  wait.link.slice(wait.link.lastIndexOf("/") + 1);

export const errorOf = async (
  res: Response,
): Promise<Record<string, unknown>> => {
  const { message, ...body } = (await res.json()) as Record<string, unknown>;
  if (typeof message !== "string" || message === "")
    throw new Error("an error with no message");
  return { status: res.status, ...body };
};

/** The solution a document compiles to, for looking at a game's snapshot. */
export const solutionOf = (document: Document): unknown =>
  compile(document).puzzle.solution;
