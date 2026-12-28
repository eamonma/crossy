/**
 * The API's reader for the `reads` group of vectors/party/seat.json (PROTOCOL.md section 12b "What
 * a seat reads over REST"): every request a seat credential can make, answered by the real app
 * over a real database built from the case's world.
 *
 * The world is the cases' one world: `g1` completed an hour before `now`, `g2` ongoing past its
 * first letter, `g3` abandoned before any letter, `g4` ongoing in the lobby, and seats for an
 * entitled pairer, a later joiner, a revoked seat, an expired one, pairers kicked before and
 * after completion, and a seat in the lobby. Each game's invite code and `first_fill_at` are the
 * world's, so a served game view's `inviteCode` is checked against the case. Symbolic ids map to fresh UUIDs; token hashes
 * are the vector's own, so the app hashes the header's token and looks it up exactly as it will
 * in production. The app's clock is pinned to the world's `now`.
 *
 * Driven in-process through Hono's `app.request(...)` against a Testcontainers Postgres with the
 * committed migrations applied, the app's pool running as the least-privilege `crossy_api` role.
 * A superuser pool builds the world, standing in for the session (game_state, cell_events) and
 * for the API's earlier writes. No silent skips: if Docker is unreachable the suite FAILS.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { endPools, stopContainer } from "@crossy/db/testing";
import { applyMigrations } from "@crossy/db";
import { createFakeAuthProvider } from "@crossy/auth";
import type {
  SeatReadRequest,
  SeatReadResult,
  SeatReadWorld,
} from "@crossy/protocol";
import { buildApp } from "../app";
import { createDb } from "../db/client";
import type { ApiEnv } from "../context";

const POSTGRES_IMAGE = "postgres:16-alpine";
const BOOT_TIMEOUT_MS = 180_000;

interface ReadsCase {
  readonly name: string;
  readonly given: SeatReadWorld;
  readonly when: { readonly request?: SeatReadRequest };
  readonly then: SeatReadResult;
}

const here = dirname(fileURLToPath(import.meta.url));
const cases = (
  JSON.parse(
    readFileSync(resolve(here, "../../../../vectors/party/seat.json"), "utf8"),
  ) as ReadsCase[]
).filter((c) => c.when.request !== undefined);

// A 2x2 all-playable grid, so the completed game has a play log and picks to choose.
const FIXTURE = {
  size: { rows: 2, cols: 2 },
  grid: ["H", "I", "O", "N"],
  clues: {
    across: ["1. friendly opener", "3. keyboard basics"],
    down: ["1. up top", "2. and beside"],
  },
};

let container: StartedPostgreSqlContainer;
let apiPool: Pool;
let adminPool: Pool;
let app: Hono<ApiEnv>;

/** Symbolic world ids (g1, u1, s1) to the UUIDs this run gave them. */
const ids = new Map<string, string>();
const idOf = (symbol: string): string => {
  let id = ids.get(symbol);
  if (id === undefined) {
    id = randomUUID();
    ids.set(symbol, id);
  }
  return id;
};

/** The one world every reads case shares (the README says so; the first test pins it). */
const world = cases[0]!.given;

/** Build the world in Postgres: users, games, their state, memberships, the denylist, seats. */
async function buildWorld(hostToken: string): Promise<void> {
  const users = new Set<string>([
    ...world.members.map((m) => m.userId),
    ...world.denylist.map((d) => d.userId),
    ...world.seats.map((s) => s.pairedBy),
  ]);
  for (const u of users) {
    await adminPool.query("insert into users (user_id) values ($1)", [idOf(u)]);
  }

  const ingest = await app.request("/puzzles", {
    method: "POST",
    headers: {
      authorization: `Bearer ${hostToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(FIXTURE),
  });
  expect(ingest.status).toBe(201);
  const { puzzleId } = (await ingest.json()) as { puzzleId: string };

  for (const [symbol, game] of Object.entries(world.games)) {
    const created = await app.request("/games", {
      method: "POST",
      headers: {
        authorization: `Bearer ${hostToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ puzzleId }),
    });
    expect(created.status).toBe(201);
    const { gameId } = (await created.json()) as { gameId: string };
    ids.set(symbol, gameId);
    // The world's invite code, so the case can name it.
    await adminPool.query(
      "update games set invite_code = $2 where game_id = $1",
      [gameId, game.inviteCode],
    );

    const status =
      game.completedAt !== null
        ? "completed"
        : game.abandonedAt !== null
          ? "abandoned"
          : "ongoing";
    await adminPool.query(
      `insert into game_state (game_id, status, first_fill_at, completed_at, abandoned_at)
         values ($1, $2, $3::timestamptz, $4::timestamptz, $5::timestamptz)`,
      [gameId, status, game.firstFillAt, game.completedAt, game.abandonedAt],
    );
    if (game.completedAt !== null) {
      // The play log: the four squares, typed before completion by the first pairer.
      const typist = idOf(world.members[0]!.userId);
      const done = Date.parse(game.completedAt);
      for (const [cell, value] of ["H", "I", "O", "N"].entries()) {
        await adminPool.query(
          `insert into cell_events (game_id, seq, cell, user_id, value, at)
             values ($1, $2, $3, $4, $5, $6::timestamptz)`,
          [
            gameId,
            cell + 1,
            cell,
            typist,
            value,
            new Date(done - (4 - cell) * 1000).toISOString(),
          ],
        );
      }
    }
  }

  for (const m of world.members) {
    await adminPool.query(
      `insert into memberships (game_id, user_id, role, joined_at)
         values ($1, $2, 'solver', $3::timestamptz)`,
      [idOf(m.gameId), idOf(m.userId), "2026-12-15T07:00:00.000Z"],
    );
  }
  for (const d of world.denylist) {
    await adminPool.query(
      `insert into game_denylist (game_id, user_id, kicked_at)
         values ($1, $2, $3::timestamptz)`,
      [idOf(d.gameId), idOf(d.userId), d.kickedAt],
    );
  }
  for (const s of world.seats) {
    await adminPool.query(
      `insert into screen_seats
         (seat_id, game_id, paired_by, pairer_joined_at, token_hash, created_at, expires_at,
          revoked_at)
       values ($1, $2, $3, $4::timestamptz, $5, $6::timestamptz, $7::timestamptz,
               $8::timestamptz)`,
      [
        idOf(s.seatId),
        idOf(s.gameId),
        idOf(s.pairedBy),
        s.pairerJoinedAt,
        s.tokenHash,
        s.createdAt,
        s.expiresAt,
        s.revokedAt,
      ],
    );
  }
}

beforeAll(async () => {
  try {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  } catch (cause) {
    throw new Error(
      "Testcontainers could not start Postgres. This suite requires a running Docker daemon " +
        "and does not skip when it is missing (repo rule: no silent skips).",
      { cause },
    );
  }
  const connectionString = container.getConnectionUri();
  await applyMigrations(connectionString);
  apiPool = new Pool({ connectionString, options: "-c role=crossy_api" });
  apiPool.on("error", () => {});
  adminPool = new Pool({ connectionString });
  const auth = await createFakeAuthProvider();
  const now = new Date(world.now);
  app = buildApp({
    db: createDb(apiPool),
    authPort: auth,
    sessionWsBase: "wss://session.crossy.test",
    clock: () => now,
  });
  await buildWorld(await auth.mintUpgraded({ sub: randomUUID() }));
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await endPools(apiPool, adminPool);
  await stopContainer(container);
}, 60_000);

// `DELETE /screens/self` revokes, and any request stamps first use: put each seat back as the
// world has it before every case, so the cases stay independent of their order.
beforeEach(async () => {
  for (const s of world.seats) {
    await adminPool.query(
      `update screen_seats set revoked_at = $2::timestamptz, first_used_at = null
        where seat_id = $1`,
      [idOf(s.seatId), s.revokedAt],
    );
  }
});

/** The request with the world's symbolic game ids swapped for this run's UUIDs. */
function concretePath(path: string): string {
  return path.replace(/\/games\/(g\d+)(?=\/|$)/, (_, g: string) => {
    return `/games/${idOf(g)}`;
  });
}

async function readAsSeat(request: SeatReadRequest): Promise<SeatReadResult> {
  const headers = {
    authorization: request.authorization,
    "content-type": "application/json",
  };
  const res = await app.request(
    concretePath(request.path),
    request.method === "POST"
      ? { method: request.method, headers, body: JSON.stringify({}) }
      : { method: request.method, headers },
  );
  if (res.status < 400) {
    // A served game view also answers with its invite code, and with whether the game is over
    // (PROTOCOL.md section 12b).
    if (request.method === "GET" && /^\/games\/[^/]+$/.test(request.path)) {
      const view = (await res.json()) as Required<SeatReadResult>;
      return {
        status: res.status,
        inviteCode: view.inviteCode,
        completedAt: view.completedAt,
        abandonedAt: view.abandonedAt,
      };
    }
    return { status: res.status };
  }
  const body = (await res.json()) as { error: string };
  return { status: res.status, error: body.error };
}

describe("vectors/party/seat.json §12b reads: what the API answers a seat credential", () => {
  it("has reads cases, all in one world", () => {
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) expect(c.given).toEqual(world);
  });

  it("a seat's view of a finished game names nobody and gives no colour (§12b)", async () => {
    const { request } = cases.find((c) =>
      c.name.endsWith("reads its game view"),
    )!.when;
    const res = await app.request(concretePath(request!.path), {
      headers: { authorization: request!.authorization },
    });
    const { completedAt, members } = (await res.json()) as {
      completedAt: string | null;
      members: object[];
    };
    expect(completedAt).not.toBeNull();
    expect(members.length).toBeGreaterThan(0);
    for (const member of members)
      expect(Object.keys(member).sort()).toEqual([
        "avatarUrl",
        "joinedAt",
        "role",
        "userId",
      ]);
  });

  for (const c of cases) {
    it(c.name, async () => {
      expect(await readAsSeat(c.when.request!)).toEqual(c.then);
    });
  }
});
