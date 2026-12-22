// The Studio suites' shared setup. For tests only: no route imports it. The app is driven in-process
// through `app.request`, with the in-memory auth and flags, over a throwaway Postgres where the
// app's pool runs as the `crossy_api` role, so a missing grant fails a test. A second pool, as the
// owner of the database, looks at rows. The clock is moved by hand.
//
// No silent skips (repo rule): with no Docker the suite fails.
import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { Pool } from "pg";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { createFakeAuthProvider } from "@crossy/auth";
import type { FakeAuthProvider } from "@crossy/auth";
import { applyMigrations } from "@crossy/db";
import { endPools, stopContainer } from "@crossy/db/testing";
import { toFill } from "@crossy/protocol/studio";
import type { CluePart, StudioDocument } from "@crossy/protocol/studio";
import { createDocument, derive } from "@crossy/studio";
import { createFakeFeatureFlags } from "../analytics/fake-feature-flags";
import type { FakeFeatureFlags } from "../analytics/fake-feature-flags";
import { buildApp } from "../app";
import type { ApiEnv, AppDeps } from "../context";
import { createDb } from "../db/client";
import type { Db } from "../db/client";

export const BOOT_TIMEOUT_MS = 180_000;
const CONNECTIONS = 8;
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

export interface Maker {
  readonly id: string;
  readonly token: string;
}

export interface CallOptions {
  readonly body?: unknown;
  /** Sent as it is, in place of `body`. */
  readonly raw?: string;
  readonly headers?: Record<string, string>;
  readonly app?: Hono<ApiEnv>;
}

export interface Harness {
  readonly db: Db;
  readonly admin: Pool;
  readonly flags: FakeFeatureFlags;
  readonly auth: FakeAuthProvider;
  readonly clock: { now: number };
  makeApp(overrides?: Partial<AppDeps>): Hono<ApiEnv>;
  /** A full account, with the Studio on unless told otherwise. */
  maker(studio?: boolean): Promise<Maker>;
  call(
    maker: Maker | null,
    method: string,
    path: string,
    options?: CallOptions,
  ): Promise<Response>;
  /** Any route of the API, not the Studio's alone. */
  request(
    maker: Maker,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Response>;
  create(
    maker: Maker,
    document: StudioDocument,
    id?: string,
  ): Promise<{ id: string; res: Response }>;
  save(
    maker: Maker,
    id: string,
    revision: number,
    document: unknown,
    more?: object,
  ): Promise<Response>;
  /** A row of a table, or undefined. */
  row(
    table: string,
    column: string,
    value: string,
  ): Promise<Record<string, unknown> | undefined>;
  stop(): Promise<void>;
}

export async function startHarness(): Promise<Harness> {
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
  // Opened here and kept. On a Mac, connecting to a container now and then takes five seconds, which
  // in a test that is the first to need several at once reads as a hang.
  const opened = await Promise.all(
    Array.from({ length: CONNECTIONS }, () => api.connect()),
  );
  for (const client of opened) client.release();
  const admin = new Pool({ connectionString });
  const db = createDb(api);
  const auth = await createFakeAuthProvider();
  const flags = createFakeFeatureFlags();
  const clock = { now: Date.now() };

  const makeApp = (overrides: Partial<AppDeps> = {}): Hono<ApiEnv> =>
    buildApp({
      db,
      authPort: auth,
      sessionWsBase: "wss://session.crossy.test",
      featureFlags: flags,
      clock: () => new Date(clock.now),
      ...overrides,
    });
  // One app for a suite. Each maker is fresh, so the limits per account never carry over.
  const shared = makeApp();

  const harness: Harness = {
    db,
    admin,
    flags,
    auth,
    clock,
    makeApp,
    async maker(studio = true) {
      const id = randomUUID();
      if (studio) flags.turnOn("studio", id);
      return { id, token: await auth.mintUpgraded({ sub: id }) };
    },
    async call(maker, method, path, options = {}) {
      const body =
        options.raw ??
        (options.body === undefined ? undefined : JSON.stringify(options.body));
      return (options.app ?? shared).request(`/studio${path}`, {
        method,
        headers: {
          ...(maker !== null && { authorization: `Bearer ${maker.token}` }),
          ...(body !== undefined && { "content-type": "application/json" }),
          ...options.headers,
        },
        ...(body !== undefined && { body }),
      });
    },
    async request(maker, method, path, body) {
      return shared.request(path, {
        method,
        headers: {
          authorization: `Bearer ${maker.token}`,
          "content-type": "application/json",
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    },
    async create(maker, document, id = randomUUID()) {
      const res = await harness.call(maker, "PUT", `/puzzles/${id}`, {
        body: { document },
        headers: { "if-none-match": "*" },
      });
      return { id, res };
    },
    save(maker, id, revision, document, more = {}) {
      return harness.call(maker, "PUT", `/puzzles/${id}`, {
        body: { document, ...more },
        headers: { "if-match": `"r${revision}"` },
      });
    },
    async row(table, column, value) {
      const { rows } = await admin.query(
        `select * from ${table} where ${column} = $1`,
        [value],
      );
      return rows[0] as Record<string, unknown> | undefined;
    },
    async stop() {
      await endPools(api, admin);
      await stopContainer(container);
    },
  };
  return harness;
}

/** A 5 by 5 puzzle with these letters from its first square on. `#` is a black square. */
export function puzzle(letters = "", title = "Untitled"): StudioDocument {
  const document = createDocument({ rows: 5, cols: 5, preset: "mini", title });
  [...letters].forEach((letter, i) => {
    document.grid.squares[i] =
      letter === "#"
        ? { kind: "block" }
        : { kind: "open", fill: toFill(letter) };
  });
  return document;
}

/**
 * A 2 by 2 puzzle that can be published: these four letters, and a clue for each entry, which is
 * `Clue for 1 across` where `clues` does not give one by its letters.
 */
export function finished(
  letters: string,
  {
    title = "Small",
    byline = "Ada",
    clues = {},
  }: {
    title?: string;
    byline?: string;
    clues?: Record<string, string | CluePart[]>;
  } = {},
): StudioDocument {
  const document = createDocument({
    rows: 2,
    cols: 2,
    preset: "mini",
    title,
    byline,
  });
  [...letters].forEach((letter, i) => {
    document.grid.squares[i] = { kind: "open", fill: toFill(letter) };
  });
  for (const entry of derive(document).entries) {
    const clue =
      clues[entry.letters!] ?? `Clue for ${entry.number} ${entry.dir}`;
    document.answers[entry.letters!] = {
      clues: [
        {
          id: `${entry.dir}${entry.number}`,
          parts: typeof clue === "string" ? [{ t: clue }] : clue,
          source: "maker",
          accepted: true,
        },
      ],
    };
  }
  return document;
}
