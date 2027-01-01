/**
 * Screen seats in the API (PROTOCOL.md section 12b; docs/security/screen-seat-threat-model.md).
 * The pairing routes, redemption under the seat cap, the seat credential and its whitelist,
 * revocation and the room's list. Each `threat model n` test is item n of the threat model's "What
 * the implementation must test", for the part the API owns; the seat's reads are pinned case by
 * case in seat-reads.test.ts against vectors/party/seat.json.
 *
 * Driven in-process through Hono's `app.request(...)`, like api.test.ts: auth is the in-memory
 * fake, and the database a throwaway Testcontainers Postgres with the committed migrations
 * applied, the app's pool running as the least-privilege `crossy_api` role. A superuser pool
 * stands in for the session (game_state) and inspects rows. The app's clock is pinned and moved by
 * hand, so lifetimes, the collection grace and rate-limit windows are tested without waiting.
 * Each test builds its own app, so rate-limit counters never leak between tests.
 *
 * No silent skips (repo rule): if Docker is unreachable the suite FAILS loudly.
 */
import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Hono } from "hono";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { endPools, stopContainer } from "@crossy/db/testing";
import { applyMigrations } from "@crossy/db";
import { createFakeAuthProvider } from "@crossy/auth";
import type { FakeAuthProvider } from "@crossy/auth";
import {
  SCREEN_CODE_PATTERN,
  SEAT_TOKEN_PATTERN,
  type ScreenPairing,
  type ScreenPollPaired,
  type ScreenSeatList,
} from "@crossy/protocol";
import { buildApp } from "../app";
import { createDb } from "../db/client";
import type { Db } from "../db/client";
import type { ApiEnv, MembershipChange, MembershipNotifier } from "../context";

const POSTGRES_IMAGE = "postgres:16-alpine";
const BOOT_TIMEOUT_MS = 180_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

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
let auth: FakeAuthProvider;
let db: Db;
let puzzleId: string;

// The app's clock, moved by hand. It starts at the wall clock so the database's own `now()`
// (memberships.joined_at) stays in step with it.
let nowMs = Date.now();
const clock = (): Date => new Date(nowMs);

let notifyCalls: { gameId: string; change: MembershipChange }[] = [];
const membershipNotifier: MembershipNotifier = {
  async membershipChanged(gameId, change) {
    notifyCalls.push({ gameId, change });
  },
  async liveActivityRegistered() {},
  async accountGone() {},
};

function makeApp(): Hono<ApiEnv> {
  return buildApp({
    db,
    authPort: auth,
    sessionWsBase: "wss://session.crossy.test",
    membershipNotifier,
    clock,
  });
}

let ipSerial = 0;
/** A client address of its own, so one test's traffic never spends another's budget. */
function freshIp(): string {
  ipSerial += 1;
  return `10.${(ipSerial >> 16) & 255}.${(ipSerial >> 8) & 255}.${ipSerial & 255}`;
}

interface CallOptions {
  readonly bearer?: string | undefined;
  readonly seat?: string | undefined;
  readonly authorization?: string | undefined;
  readonly body?: unknown;
  readonly rawBody?: string | undefined;
  readonly ip?: string | undefined;
}

async function call(
  app: Hono<ApiEnv>,
  method: string,
  path: string,
  opts: CallOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    "x-real-ip": opts.ip ?? freshIp(),
  };
  if (opts.bearer !== undefined)
    headers.authorization = `Bearer ${opts.bearer}`;
  if (opts.seat !== undefined) headers.authorization = `Seat ${opts.seat}`;
  if (opts.authorization !== undefined)
    headers.authorization = opts.authorization;
  let body: string | undefined;
  if (opts.rawBody !== undefined) body = opts.rawBody;
  else if (opts.body !== undefined) body = JSON.stringify(opts.body);
  if (body === undefined) return app.request(path, { method, headers });
  headers["content-type"] = "application/json";
  return app.request(path, { method, headers, body });
}

interface Account {
  readonly id: string;
  readonly token: string;
}

async function account(): Promise<Account> {
  const id = randomUUID();
  return { id, token: await auth.mintUpgraded({ sub: id }) };
}

/** A game hosted by a fresh account, with `extra` more members joined by its code. */
async function room(
  app: Hono<ApiEnv>,
  extra = 0,
): Promise<{
  gameId: string;
  inviteCode: string;
  host: Account;
  members: Account[];
}> {
  const host = await account();
  const res = await call(app, "POST", "/games", {
    bearer: host.token,
    body: { puzzleId },
  });
  expect(res.status).toBe(201);
  const { gameId, inviteCode } = (await res.json()) as {
    gameId: string;
    inviteCode: string;
  };
  const members: Account[] = [];
  for (let i = 0; i < extra; i += 1) {
    const m = await account();
    const joined = await call(app, "POST", `/games/${gameId}/join`, {
      bearer: m.token,
      body: { code: inviteCode },
    });
    expect(joined.status).toBe(200);
    members.push(m);
  }
  return { gameId, inviteCode, host, members };
}

async function startPairing(
  app: Hono<ApiEnv>,
  ip?: string,
): Promise<ScreenPairing> {
  const res = await call(app, "POST", "/screens", { ip });
  expect(res.status).toBe(201);
  return (await res.json()) as ScreenPairing;
}

function redeem(
  app: Hono<ApiEnv>,
  gameId: string,
  member: Account,
  code: string,
  ip?: string,
): Promise<Response> {
  return call(app, "POST", `/games/${gameId}/screens`, {
    bearer: member.token,
    body: { code },
    ip,
  });
}

function poll(
  app: Hono<ApiEnv>,
  pairingId: string,
  pollSecret: unknown,
  ip?: string,
): Promise<Response> {
  return call(app, "POST", `/screens/${pairingId}/poll`, {
    body: { pollSecret },
    ip,
  });
}

/** Mint, redeem and collect: a seat with a token, not yet used. */
async function pairTv(
  app: Hono<ApiEnv>,
  gameId: string,
  member: Account,
): Promise<{ pairing: ScreenPairing; seatId: string; token: string }> {
  const pairing = await startPairing(app);
  const redeemed = await redeem(app, gameId, member, pairing.code);
  expect(redeemed.status).toBe(201);
  const collected = await poll(app, pairing.pairingId, pairing.pollSecret);
  expect(collected.status).toBe(200);
  const paired = (await collected.json()) as ScreenPollPaired;
  return { pairing, seatId: paired.seatId, token: paired.token };
}

/** The TV's first request, the game view, which stamps first use. */
async function connectTv(
  app: Hono<ApiEnv>,
  gameId: string,
  token: string,
): Promise<void> {
  const res = await call(app, "GET", `/games/${gameId}`, { seat: token });
  expect(res.status).toBe(200);
}

/** Record the game's end as the session would, at an instant relative to the app's clock. */
async function endGame(
  gameId: string,
  how: "completed" | "abandoned",
  agoMs: number,
): Promise<string> {
  const at = new Date(nowMs - agoMs).toISOString();
  await adminPool.query(
    `insert into game_state (game_id, status, completed_at, abandoned_at)
       values ($1, $2, $3::timestamptz, $4::timestamptz)
     on conflict (game_id) do update
       set status = excluded.status, completed_at = excluded.completed_at,
           abandoned_at = excluded.abandoned_at`,
    [
      gameId,
      how,
      how === "completed" ? at : null,
      how === "abandoned" ? at : null,
    ],
  );
  return at;
}

async function seatRow(seatId: string): Promise<Record<string, unknown>> {
  const { rows } = await adminPool.query(
    "select * from screen_seats where seat_id = $1",
    [seatId],
  );
  expect(rows).toHaveLength(1);
  return rows[0] as Record<string, unknown>;
}

const sha256 = (s: string): string =>
  createHash("sha256").update(s, "utf8").digest("hex");

/** A refusal as a caller observes it: status, the cache header and the body text. */
async function observed(
  res: Response,
): Promise<{ status: number; cache: string | null; body: string }> {
  return {
    status: res.status,
    cache: res.headers.get("cache-control"),
    body: await res.text(),
  };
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
  auth = await createFakeAuthProvider();
  db = createDb(apiPool);
  const owner = await account();
  const ingest = await call(makeApp(), "POST", "/puzzles", {
    bearer: owner.token,
    body: FIXTURE,
  });
  expect(ingest.status).toBe(201);
  puzzleId = ((await ingest.json()) as { puzzleId: string }).puzzleId;
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await endPools(apiPool, adminPool);
  await stopContainer(container);
}, 60_000);

beforeEach(() => {
  nowMs = Date.now();
  notifyCalls = [];
});

describe("POST /screens: the TV asks for a code (PROTOCOL.md section 12b step 1)", () => {
  it("answers 201 with a pairing id, a six-character code, a 43-character secret and a 10-minute expiry", async () => {
    const app = makeApp();
    const res = await call(app, "POST", "/screens");
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as ScreenPairing;
    expect(Object.keys(body).sort()).toEqual(
      ["code", "expiresAt", "pairingId", "pollSecret"].sort(),
    );
    expect(body.code).toMatch(SCREEN_CODE_PATTERN);
    expect(body.pollSecret).toMatch(SEAT_TOKEN_PATTERN);
    expect(body.expiresAt).toBe(new Date(nowMs + 10 * MINUTE).toISOString());
  });

  it("threat model 2: stores the pollSecret only as its SHA-256 hex", async () => {
    const pairing = await startPairing(makeApp());
    const { rows } = await adminPool.query(
      "select * from screen_pairings where pairing_id = $1",
      [pairing.pairingId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].poll_secret_hash).toBe(sha256(pairing.pollSecret));
    expect(JSON.stringify(rows[0])).not.toContain(pairing.pollSecret);
  });

  it("answers the 11th request in 10 minutes from one address 429, and keys IPv6 by its /64", async () => {
    const app = makeApp();
    for (let i = 0; i < 10; i += 1) {
      const ip = `2001:db8:5:7::${(i + 1).toString(16)}`;
      expect((await call(app, "POST", "/screens", { ip })).status).toBe(201);
    }
    const limited = await call(app, "POST", "/screens", {
      ip: "2001:db8:5:7:ffff::1",
    });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).not.toBeNull();
    expect((await limited.json()) as { error: string }).toMatchObject({
      error: "RATE_LIMITED",
    });
    // The neighbouring /64 is its own budget.
    expect(
      (await call(app, "POST", "/screens", { ip: "2001:db8:5:8::1" })).status,
    ).toBe(201);
    nowMs += 10 * MINUTE;
    expect(
      (await call(app, "POST", "/screens", { ip: "2001:db8:5:7::1" })).status,
    ).toBe(201);
  });
});

describe("threat model 1: a code alone never yields a token (PROTOCOL.md section 12b steps 2 and 3)", () => {
  it("redemption answers {seatId, expiresAt} and never a token", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const pairing = await startPairing(app);
    const res = await redeem(app, gameId, host, pairing.code);
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["expiresAt", "seatId"]);
    expect(body.expiresAt).toBe(new Date(nowMs + 12 * HOUR).toISOString());
    const row = await seatRow(body.seatId as string);
    expect(row.token_hash).toBeNull();
    expect(row.paired_by).toBe(host.id);
    expect(row.game_id).toBe(gameId);
  });

  it("every poll without the right pollSecret is the same 404, redeemed or not", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const pairing = await startPairing(app);
    await redeem(app, gameId, host, pairing.code);

    const reference = await observed(
      await poll(app, randomUUID(), pairing.pollSecret),
    );
    expect(reference.status).toBe(404);
    expect(reference.cache).toBe("no-store");
    expect(JSON.parse(reference.body)).toMatchObject({
      error: "SCREEN_PAIRING_NOT_FOUND",
    });

    const wrongs: Response[] = [
      await poll(app, pairing.pairingId, "x".repeat(43)),
      await poll(app, pairing.pairingId, pairing.pollSecret.slice(0, 42)),
      await poll(app, pairing.pairingId, `${pairing.pollSecret}x`),
      await poll(app, pairing.pairingId, ""),
      await poll(app, pairing.pairingId, 42),
      await poll(app, pairing.pairingId, null),
      await call(app, "POST", `/screens/${pairing.pairingId}/poll`, {
        body: {},
      }),
      await call(app, "POST", `/screens/${pairing.pairingId}/poll`, {
        rawBody: "not json",
      }),
      await call(app, "POST", `/screens/${pairing.pairingId}/poll`),
      await poll(app, "not-a-uuid", pairing.pollSecret),
      // The code is not the pollSecret, and never stands in for it.
      await poll(app, pairing.pairingId, pairing.code),
    ];
    for (const res of wrongs) expect(await observed(res)).toEqual(reference);

    // Nothing was minted along the way.
    const { rows } = await adminPool.query(
      "select count(*)::int as n from screen_seats where game_id = $1 and token_hash is not null",
      [gameId],
    );
    expect(rows[0].n).toBe(0);
  });

  it("polls pending before redemption, paired after, and 404 once the code expired unredeemed", async () => {
    const app = makeApp();
    const pairing = await startPairing(app);
    const pending = await poll(app, pairing.pairingId, pairing.pollSecret);
    expect(pending.status).toBe(200);
    expect(pending.headers.get("cache-control")).toBe("no-store");
    expect(await pending.json()).toEqual({
      status: "pending",
      expiresAt: pairing.expiresAt,
    });
    nowMs += 10 * MINUTE;
    expect(
      (await poll(app, pairing.pairingId, pairing.pollSecret)).status,
    ).toBe(404);
  });

  it("a poll after the seat's first use is the 404", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    await connectTv(app, gameId, tv.token);
    const res = await poll(app, tv.pairing.pairingId, tv.pairing.pollSecret);
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("a poll 2 minutes past the code's expiry is the 404, and the seat never gets a token", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const pairing = await startPairing(app);
    const redeemed = await redeem(app, gameId, host, pairing.code);
    const { seatId } = (await redeemed.json()) as { seatId: string };
    const graceEnd = Date.parse(pairing.expiresAt) + 2 * MINUTE;

    nowMs = graceEnd;
    expect(
      (await poll(app, pairing.pairingId, pairing.pollSecret)).status,
    ).toBe(404);
    expect((await seatRow(seatId)).token_hash).toBeNull();

    // One millisecond inside the grace, it still collects.
    nowMs = graceEnd - 1;
    expect(
      (await poll(app, pairing.pairingId, pairing.pollSecret)).status,
    ).toBe(200);
  });

  it("answers the paired poll with the seat, its game, a 43-character token and the seat's expiry", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const pairing = await startPairing(app);
    const redeemed = (await (
      await redeem(app, gameId, host, pairing.code)
    ).json()) as { seatId: string; expiresAt: string };
    const res = await poll(app, pairing.pairingId, pairing.pollSecret);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ScreenPollPaired;
    expect(Object.keys(body).sort()).toEqual(
      ["expiresAt", "gameId", "seatId", "status", "token"].sort(),
    );
    expect(body).toMatchObject({
      status: "paired",
      gameId,
      seatId: redeemed.seatId,
      expiresAt: redeemed.expiresAt,
    });
    expect(body.token).toMatch(SEAT_TOKEN_PATTERN);
  });
});

describe("threat model 2: the token is stored only as its hash, and each collect replaces it", () => {
  it("stores the SHA-256 hex of the token, and a re-collect before first use ends the earlier token", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    const row = await seatRow(tv.seatId);
    expect(row.token_hash).toBe(sha256(tv.token));
    expect(JSON.stringify(row)).not.toContain(tv.token);

    // The TV lost the response and polls again: a fresh token, the hash replaced.
    const again = await poll(app, tv.pairing.pairingId, tv.pairing.pollSecret);
    expect(again.status).toBe(200);
    const fresh = ((await again.json()) as ScreenPollPaired).token;
    expect(fresh).not.toBe(tv.token);
    expect((await seatRow(tv.seatId)).token_hash).toBe(sha256(fresh));

    // The replaced token names no seat; the fresh one works and closes collection.
    const stale = await call(app, "GET", `/games/${gameId}`, {
      seat: tv.token,
    });
    expect(stale.status).toBe(401);
    await connectTv(app, gameId, fresh);
    expect(
      (await poll(app, tv.pairing.pairingId, tv.pairing.pollSecret)).status,
    ).toBe(404);
  });

  it("stamps first_used_at on the first request carrying the credential, and not before", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    expect((await seatRow(tv.seatId)).first_used_at).toBeNull();
    await connectTv(app, gameId, tv.token);
    const stamped = (await seatRow(tv.seatId)).first_used_at as Date;
    expect(stamped.getTime()).toBe(nowMs);
    nowMs += MINUTE;
    await connectTv(app, gameId, tv.token);
    expect(((await seatRow(tv.seatId)).first_used_at as Date).getTime()).toBe(
      stamped.getTime(),
    );
  });
});

describe("threat model 3: redemption's limits, its order and the seat cap", () => {
  it("checks in order: the game, membership, the cap, and the code last", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const stranger = await account();
    const pairing = await startPairing(app);

    const unknown = await redeem(app, randomUUID(), host, pairing.code);
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({ error: "GAME_NOT_FOUND" });
    const notUuid = await redeem(app, "nope", host, pairing.code);
    expect(notUuid.status).toBe(404);
    const outsider = await redeem(app, gameId, stranger, pairing.code);
    expect(outsider.status).toBe(403);
    expect(await outsider.json()).toMatchObject({ error: "NOT_PARTICIPANT" });

    for (const bad of ["ABCO47", "", "https://crossy.example/g/ABC347"]) {
      const res = await redeem(app, gameId, host, bad);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ error: "SCREEN_CODE_INVALID" });
    }
    // Every refusal above left the TV's code waiting.
    expect(
      await (await poll(app, pairing.pairingId, pairing.pollSecret)).json(),
    ).toMatchObject({ status: "pending" });
    // The code as a person types it, or as the in-app scanner reads the QR, redeems.
    const typed = `${pairing.code.slice(0, 3).toLowerCase()} ${pairing.code.slice(3)}`;
    expect((await redeem(app, gameId, host, typed)).status).toBe(201);
  });

  it("answers unknown, expired and spent codes with one SCREEN_CODE_INVALID", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const spent = await startPairing(app);
    expect((await redeem(app, gameId, host, spent.code)).status).toBe(201);
    const expired = await startPairing(app);

    const unknownCode = ["3479AB", "3479AC", "3479AD"].find(
      (c) => c !== expired.code && c !== spent.code,
    )!;
    const answers = [
      await redeem(app, gameId, host, unknownCode),
      await redeem(app, gameId, host, spent.code),
    ];
    nowMs += 10 * MINUTE;
    answers.push(await redeem(app, gameId, host, expired.code));
    const bodies = await Promise.all(answers.map((r) => observed(r)));
    expect(bodies[0]!.status).toBe(422);
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
  });

  it("takes a screen for a game that completed or was abandoned long ago, the seat expiring 12 hours after pairing", async () => {
    // Owner ruling: no window after a game ends. A month-old game pairs like an ongoing one.
    const app = makeApp();
    for (const how of ["completed", "abandoned"] as const) {
      const { gameId, host } = await room(app);
      await endGame(gameId, how, 30 * 24 * HOUR);
      const pairing = await startPairing(app);
      const res = await redeem(app, gameId, host, pairing.code);
      expect(res.status).toBe(201);
      expect(((await res.json()) as { expiresAt: string }).expiresAt).toBe(
        new Date(nowMs + 12 * HOUR).toISOString(),
      );
    }
  });

  it("caps a game at four seats, counting a redeemed seat not yet collected, leaving the fifth code redeemable", async () => {
    const app = makeApp();
    const { gameId, host, members } = await room(app, 1);
    await pairTv(app, gameId, host);
    await pairTv(app, gameId, host);
    await pairTv(app, gameId, members[0]!);
    const uncollected = await startPairing(app);
    expect((await redeem(app, gameId, host, uncollected.code)).status).toBe(
      201,
    );

    const fifth = await startPairing(app);
    const res = await redeem(app, gameId, members[0]!, fifth.code);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: "SCREEN_LIMIT" });
    // In a full room the cap answers whatever was typed.
    const garbage = await redeem(app, gameId, host, "not a code");
    expect(await garbage.json()).toMatchObject({ error: "SCREEN_LIMIT" });
    expect(
      await (await poll(app, fifth.pairingId, fifth.pollSecret)).json(),
    ).toMatchObject({ status: "pending" });

    // Revoking one frees a place.
    const list = (await (
      await call(app, "GET", `/games/${gameId}/screens`, { bearer: host.token })
    ).json()) as ScreenSeatList;
    await call(
      app,
      "DELETE",
      `/games/${gameId}/screens/${list.screens[0]!.seatId}`,
      {
        bearer: host.token,
      },
    );
    expect((await redeem(app, gameId, host, fifth.code)).status).toBe(201);
  });

  it("stops counting an uncollected seat once its collection grace has passed", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    await pairTv(app, gameId, host);
    await pairTv(app, gameId, host);
    await pairTv(app, gameId, host);
    const uncollected = await startPairing(app);
    expect((await redeem(app, gameId, host, uncollected.code)).status).toBe(
      201,
    );

    nowMs = Date.parse(uncollected.expiresAt) + 2 * MINUTE;
    const late = await startPairing(app);
    expect((await redeem(app, gameId, host, late.code)).status).toBe(201);
  });

  it("two redemptions racing for the fourth place, one seat of the three uncollected, yield one seat", async () => {
    const app = makeApp();
    const { gameId, host, members } = await room(app, 1);
    await pairTv(app, gameId, host);
    await pairTv(app, gameId, host);
    const uncollected = await startPairing(app);
    expect((await redeem(app, gameId, host, uncollected.code)).status).toBe(
      201,
    );

    const a = await startPairing(app);
    const b = await startPairing(app);
    const [ra, rb] = await Promise.all([
      redeem(app, gameId, host, a.code),
      redeem(app, gameId, members[0]!, b.code),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([201, 422]);
    const loser = ra.status === 422 ? ra : rb;
    expect(await loser.json()).toMatchObject({ error: "SCREEN_LIMIT" });
    const { rows } = await adminPool.query(
      "select count(*)::int as n from screen_seats where game_id = $1",
      [gameId],
    );
    expect(rows[0].n).toBe(4);
    const losing = ra.status === 422 ? a : b;
    expect(
      await (await poll(app, losing.pairingId, losing.pollSecret)).json(),
    ).toMatchObject({ status: "pending" });
  });

  it("two rooms racing for one code: one seat, and the other room is SCREEN_CODE_INVALID", async () => {
    const app = makeApp();
    const one = await room(app);
    const two = await room(app);
    const pairing = await startPairing(app);
    const [r1, r2] = await Promise.all([
      redeem(app, one.gameId, one.host, pairing.code),
      redeem(app, two.gameId, two.host, pairing.code),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 422]);
    const { rows } = await adminPool.query(
      "select count(*)::int as n from screen_seats where game_id = any($1::uuid[])",
      [[one.gameId, two.gameId]],
    );
    expect(rows[0].n).toBe(1);
  });

  it("counts every attempt against the user: the 11th in 10 minutes is 429, and the limit leaves the code redeemable", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const pairing = await startPairing(app);
    for (let i = 0; i < 10; i += 1) {
      expect((await redeem(app, gameId, host, "ABCO47")).status).toBe(422);
    }
    const limited = await redeem(app, gameId, host, pairing.code);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).not.toBeNull();
    expect(
      await (await poll(app, pairing.pairingId, pairing.pollSecret)).json(),
    ).toMatchObject({ status: "pending" });
    nowMs += 10 * MINUTE;
    // The code itself expired meanwhile, so a fresh one proves the window reopened.
    const fresh = await startPairing(app);
    expect((await redeem(app, gameId, host, fresh.code)).status).toBe(201);
  });

  it("counts every attempt against the address: the 31st in 10 minutes from one /64 is 429, whatever the account", async () => {
    const app = makeApp();
    const { gameId, members } = await room(app, 4);
    let n = 0;
    for (const m of members) {
      for (let i = 0; i < 8 && n < 30; i += 1) {
        const ip = `2001:db8:9:9::${(n + 1).toString(16)}`;
        const res = await redeem(app, gameId, m, "ABCO47", ip);
        expect(res.status).toBe(422);
        n += 1;
      }
    }
    expect(n).toBe(30);
    const pairing = await startPairing(app);
    const limited = await redeem(
      app,
      gameId,
      members[3]!,
      pairing.code,
      "2001:db8:9:9:1:2:3:4",
    );
    expect(limited.status).toBe(429);
  });
});

describe("threat model 4: a seat credential reaches six routes and no other", () => {
  const WHITELIST = new Set([
    "GET /games/:id",
    "GET /games/:id/pictures/:hash",
    "GET /games/:id/ending",
    "GET /games/:id/picks",
    "GET /games/:id/keystrokes",
    "DELETE /screens/self",
  ]);

  it("is refused 401 on every route the router holds outside the six (enumerated, not listed)", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    await connectTv(app, gameId, tv.token);

    const routes = new Map<string, { method: string; path: string }>();
    for (const r of app.routes) {
      if (r.method === "ALL") continue;
      routes.set(`${r.method} ${r.path}`, { method: r.method, path: r.path });
    }
    for (const key of WHITELIST) expect(routes.has(key)).toBe(true);
    expect(routes.size).toBeGreaterThan(WHITELIST.size + 10);

    for (const [key, r] of routes) {
      if (WHITELIST.has(key)) continue;
      const path = r.path
        .replace(":id", gameId)
        .replace(/:[A-Za-z]+/g, randomUUID())
        .replace("*", "x");
      const body = r.method === "POST" || r.method === "PATCH" ? {} : undefined;
      const res = await call(app, r.method, path, { seat: tv.token, body });
      expect({ route: key, status: res.status }).toEqual({
        route: key,
        status: 401,
      });
      expect(await res.json()).toMatchObject({ error: "UNAUTHORIZED" });
    }
    // The seat still reads its own game: nothing above was mistaken for it.
    await connectTv(app, gameId, tv.token);
  });

  it("refuses a malformed or unknown token, any scheme spelling, and never asks the identity provider", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    const verify = vi.spyOn(auth, "verify");
    try {
      for (const authorization of [
        "Seat",
        "Seat ",
        `Seat  ${tv.token}`,
        // No trailing-space case: HTTP strips a header value's trailing whitespace before the
        // app sees it (fetch Headers normalization), so `Seat <token> ` arrives well formed.
        `Seat ${tv.token.slice(0, 42)}`,
        `Seat ${"y".repeat(43)}`,
        `seat ${"y".repeat(43)}`,
        `SEAT ${tv.token.slice(1)}=`,
      ]) {
        const res = await call(app, "GET", `/games/${gameId}`, {
          authorization,
        });
        expect({ authorization, status: res.status }).toEqual({
          authorization,
          status: 401,
        });
      }
      expect(verify).not.toHaveBeenCalled();
    } finally {
      verify.mockRestore();
    }
    // The scheme is ASCII case-insensitive, so a lowercase `seat` header with a live token reads.
    const lower = await call(app, "GET", `/games/${gameId}`, {
      authorization: `seat ${tv.token}`,
    });
    expect(lower.status).toBe(200);
  });

  it("DELETE /screens/self: 204 for a live, revoked or expired seat, 401 only for a token that names none", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const live = await pairTv(app, gameId, host);
    const revoked = await pairTv(app, gameId, host);
    const expired = await pairTv(app, gameId, host);
    await call(app, "DELETE", `/games/${gameId}/screens/${revoked.seatId}`, {
      bearer: host.token,
    });
    notifyCalls = [];

    const self = await call(app, "DELETE", "/screens/self", {
      seat: live.token,
    });
    expect(self.status).toBe(204);
    expect((await seatRow(live.seatId)).revoked_at).not.toBeNull();
    expect(notifyCalls).toEqual([{ gameId, change: { change: "screen" } }]);

    notifyCalls = [];
    const again = await call(app, "DELETE", "/screens/self", {
      seat: revoked.token,
    });
    expect(again.status).toBe(204);
    // Nothing changed, so nothing is signalled.
    expect(notifyCalls).toEqual([]);

    nowMs += 12 * HOUR;
    const late = await call(app, "DELETE", "/screens/self", {
      seat: expired.token,
    });
    expect(late.status).toBe(204);
    expect((await seatRow(expired.seatId)).revoked_at).not.toBeNull();

    const nobody = await call(app, "DELETE", "/screens/self", {
      seat: "z".repeat(43),
    });
    expect(nobody.status).toBe(401);
    const bare = await call(app, "DELETE", "/screens/self", {
      bearer: host.token,
    });
    expect(bare.status).toBe(401);
    const none = await call(app, "DELETE", "/screens/self");
    expect(none.status).toBe(401);
  });
});

describe("threat model 5: the seat's reads (beyond the vectors)", () => {
  it("the game view: the member's view but for who may print, with the invite code in the lobby only (INV-6)", async () => {
    const app = makeApp();
    const { gameId, host, inviteCode } = await room(app);
    const tv = await pairTv(app, gameId, host);
    const seatCode = async (id: string, token: string): Promise<unknown> =>
      (
        (await (
          await call(app, "GET", `/games/${id}`, { seat: token })
        ).json()) as Record<string, unknown>
      ).inviteCode;

    // The lobby, before the session has written any game_state row: the member's view, code
    // included. A screen prints nothing, and is not told where the puzzle came from.
    const asSeat = await call(app, "GET", `/games/${gameId}`, {
      seat: tv.token,
    });
    const asHost = await call(app, "GET", `/games/${gameId}`, {
      bearer: host.token,
    });
    const seatView = (await asSeat.json()) as Record<string, unknown>;
    const hostView = (await asHost.json()) as Record<string, unknown>;
    expect(hostView.puzzleFrom).not.toBeNull();
    expect(seatView).toEqual({ ...hostView, puzzleFrom: null });
    expect(seatView.inviteCode).toBe(inviteCode);
    expect(JSON.stringify(seatView)).not.toContain('"solution"');

    // Still the lobby with a row and no first letter (a clear of an empty square flushes one).
    await adminPool.query(
      `insert into game_state (game_id, status, last_seq) values ($1, 'ongoing', 1)`,
      [gameId],
    );
    expect(await seatCode(gameId, tv.token)).toBe(inviteCode);

    // The first letter lands: the view is still served, without the code.
    await adminPool.query(
      "update game_state set first_fill_at = $2::timestamptz where game_id = $1",
      [gameId, new Date(nowMs - MINUTE).toISOString()],
    );
    const played = await call(app, "GET", `/games/${gameId}`, {
      seat: tv.token,
    });
    expect(played.status).toBe(200);
    const playedView = (await played.json()) as Record<string, unknown>;
    expect(playedView.inviteCode).toBeNull();
    expect(playedView.puzzle).toEqual(seatView.puzzle);
    // A member still reads the code.
    expect(
      (
        (await (
          await call(app, "GET", `/games/${gameId}`, { bearer: host.token })
        ).json()) as Record<string, unknown>
      ).inviteCode,
    ).toBe(inviteCode);

    await endGame(gameId, "completed", MINUTE);
    expect(await seatCode(gameId, tv.token)).toBeNull();

    // Abandoned before any letter: the lobby is an ongoing game's alone.
    const gone = await room(app);
    const tv2 = await pairTv(app, gone.gameId, gone.host);
    await endGame(gone.gameId, "abandoned", MINUTE);
    expect(await seatCode(gone.gameId, tv2.token)).toBeNull();
  });

  it("a seat's picks read may be the game's first, and stores the picks exactly as a member's would", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    // The database stamped the memberships with its own clock: complete after them.
    nowMs = Date.now() + MINUTE;
    await adminPool.query(
      `insert into cell_events (game_id, seq, cell, user_id, value, at)
         select $1, n + 1, n, $2, (array['H','I','O','N'])[n + 1],
                $3::timestamptz - (4 - n) * interval '1 second'
           from generate_series(0, 3) n`,
      [gameId, host.id, new Date(nowMs).toISOString()],
    );
    await endGame(gameId, "completed", 0);
    const before = await adminPool.query(
      "select count(*)::int as n from game_picks where game_id = $1",
      [gameId],
    );
    expect(before.rows[0].n).toBe(0);
    const res = await call(app, "GET", `/games/${gameId}/picks`, {
      seat: tv.token,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
    const after = await adminPool.query(
      "select count(*)::int as n from game_picks where game_id = $1",
      [gameId],
    );
    expect(after.rows[0].n).toBe(1);
    const member = await call(app, "GET", `/games/${gameId}/picks`, {
      bearer: host.token,
    });
    expect(await member.json()).toEqual(await res.json());
  });

  it("the play log follows the pairer: copied joined_at, kicked at completion's instant, a deleted account", async () => {
    const app = makeApp();
    const { gameId, host, members } = await room(app, 2);
    const [kickedAtEnd, deleted] = members as [Account, Account];
    const byHost = await pairTv(app, gameId, host);
    const byKicked = await pairTv(app, gameId, kickedAtEnd);
    const byDeleted = await pairTv(app, gameId, deleted);
    // The database stamped the memberships with its own clock: complete after them, so every
    // pairer here joined before completion and only the kick or the deletion decides.
    nowMs = Date.now() + MINUTE;
    await adminPool.query(
      `insert into cell_events (game_id, seq, cell, user_id, value, at)
         values ($1, 1, 0, $2, 'H', $3::timestamptz - interval '1 second')`,
      [gameId, host.id, new Date(nowMs).toISOString()],
    );
    const completedAt = await endGame(gameId, "completed", 0);
    // Kicked at the completion's very instant: not a member at completion.
    await adminPool.query(
      "delete from memberships where game_id = $1 and user_id = $2",
      [gameId, kickedAtEnd.id],
    );
    await adminPool.query(
      "insert into game_denylist (game_id, user_id, kicked_at) values ($1, $2, $3::timestamptz)",
      [gameId, kickedAtEnd.id, completedAt],
    );
    // A deleted account keeps neither a membership nor a denylist row (DESIGN.md section 8).
    await adminPool.query(
      "delete from memberships where game_id = $1 and user_id = $2",
      [gameId, deleted.id],
    );

    const read = (token: string) =>
      call(app, "GET", `/games/${gameId}/keystrokes`, { seat: token });
    expect((await read(byHost.token)).status).toBe(200);
    for (const tv of [byKicked, byDeleted]) {
      const res = await read(tv.token);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: "NOT_PARTICIPANT" });
      // The seat still works as the room's TV.
      expect(
        (await call(app, "GET", `/games/${gameId}`, { seat: tv.token })).status,
      ).toBe(200);
    }
    // The copy is the pairer's joined_at as stored, to the microsecond.
    const { rows } = await adminPool.query(
      `select s.pairer_joined_at = m.joined_at as same
         from screen_seats s join memberships m
           on m.game_id = s.game_id and m.user_id = s.paired_by
        where s.seat_id = $1`,
      [byHost.seatId],
    );
    expect(rows[0].same).toBe(true);
  });

  it("expiry: 12 hours after pairing, that instant included, and a game's end moves nothing", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    const paired = nowMs;
    nowMs = paired + 12 * HOUR - 1;
    expect(
      (await call(app, "GET", `/games/${gameId}`, { seat: tv.token })).status,
    ).toBe(200);
    nowMs = paired + 12 * HOUR;
    const expired = await call(app, "GET", `/games/${gameId}`, {
      seat: tv.token,
    });
    expect(expired.status).toBe(401);
    expect(await expired.json()).toMatchObject({ error: "UNAUTHORIZED" });

    // A seat of a game that completes or is abandoned right after pairing lives its 12 hours.
    for (const how of ["completed", "abandoned"] as const) {
      nowMs = paired;
      const other = await room(app);
      const tv2 = await pairTv(app, other.gameId, other.host);
      await endGame(other.gameId, how, 0);
      const read = async (): Promise<number> =>
        (await call(app, "GET", `/games/${other.gameId}`, { seat: tv2.token }))
          .status;
      nowMs = paired + 2 * HOUR;
      expect(await read()).toBe(200);
      nowMs = paired + 12 * HOUR - 1;
      expect(await read()).toBe(200);
      nowMs = paired + 12 * HOUR;
      expect(await read()).toBe(401);
    }
  });

  it("answers a seat's 121st request in a minute 429", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    for (let i = 0; i < 120; i += 1) {
      expect(
        (await call(app, "GET", `/games/${gameId}`, { seat: tv.token })).status,
      ).toBe(200);
    }
    const limited = await call(app, "GET", `/games/${gameId}`, {
      seat: tv.token,
    });
    expect(limited.status).toBe(429);
    nowMs += MINUTE;
    expect(
      (await call(app, "GET", `/games/${gameId}`, { seat: tv.token })).status,
    ).toBe(200);
  });
});

describe("threat model 12 (the API's half): an address past 20 failed seat authentications is answered 429", () => {
  it("refuses every seat request from it, valid or not, until the window passes; other addresses are untouched", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    const sprayer = "2001:db8:66:1::1";
    for (let i = 0; i < 20; i += 1) {
      const res = await call(app, "GET", `/games/${gameId}`, {
        seat: randomUUID().replace(/-/g, "").padEnd(43, "q"),
        ip: `2001:db8:66:1::${(i + 2).toString(16)}`,
      });
      expect(res.status).toBe(401);
    }
    const valid = await call(app, "GET", `/games/${gameId}`, {
      seat: tv.token,
      ip: sprayer,
    });
    expect(valid.status).toBe(429);
    expect(valid.headers.get("retry-after")).not.toBeNull();
    const self = await call(app, "DELETE", "/screens/self", {
      seat: tv.token,
      ip: sprayer,
    });
    expect(self.status).toBe(429);
    expect((await seatRow(tv.seatId)).revoked_at).toBeNull();

    // Another address reads as before; the sprayer's member traffic is not this limit's.
    expect(
      (
        await call(app, "GET", `/games/${gameId}`, {
          seat: tv.token,
          ip: "203.0.113.9",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(app, "GET", `/games/${gameId}`, {
          bearer: host.token,
          ip: sprayer,
        })
      ).status,
    ).toBe(200);

    nowMs += 10 * MINUTE;
    expect(
      (
        await call(app, "GET", `/games/${gameId}`, {
          seat: tv.token,
          ip: sprayer,
        })
      ).status,
    ).toBe(200);
  });

  it("counts a seat credential refused on a route outside the four, and an expired seat's refusal", async () => {
    const app = makeApp();
    const { gameId, host } = await room(app);
    const tv = await pairTv(app, gameId, host);
    const ip = "198.51.100.200";
    nowMs += 12 * HOUR;
    for (let i = 0; i < 10; i += 1) {
      expect(
        (
          await call(app, "GET", `/games/${gameId}/analysis`, {
            seat: tv.token,
            ip,
          })
        ).status,
      ).toBe(401);
    }
    for (let i = 0; i < 10; i += 1) {
      expect(
        (await call(app, "GET", `/games/${gameId}`, { seat: tv.token, ip }))
          .status,
      ).toBe(401);
    }
    expect(
      (await call(app, "GET", `/games/${gameId}`, { seat: tv.token, ip }))
        .status,
    ).toBe(429);
  });
});

describe("POST /screens/{pairingId}/poll limits (PROTOCOL.md section 12b rate limits)", () => {
  it("answers a pairing's 61st poll in a minute 429, with no-store", async () => {
    const app = makeApp();
    const pairing = await startPairing(app);
    for (let i = 0; i < 60; i += 1) {
      expect(
        (await poll(app, pairing.pairingId, pairing.pollSecret)).status,
      ).toBe(200);
    }
    const limited = await poll(app, pairing.pairingId, pairing.pollSecret);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("cache-control")).toBe("no-store");
    nowMs += MINUTE;
    expect(
      (await poll(app, pairing.pairingId, pairing.pollSecret)).status,
    ).toBe(200);
  });

  it("answers an address's 301st poll in a minute 429, across pairings", async () => {
    const app = makeApp();
    const ip = "2001:db8:77:1::1";
    const pairings: ScreenPairing[] = [];
    for (let i = 0; i < 6; i += 1) pairings.push(await startPairing(app));
    for (let i = 0; i < 300; i += 1) {
      const p = pairings[i % 6]!;
      expect((await poll(app, p.pairingId, p.pollSecret, ip)).status).toBe(200);
    }
    const limited = await poll(
      app,
      pairings[0]!.pairingId,
      pairings[0]!.pollSecret,
      "2001:db8:77:1::ff",
    );
    expect(limited.status).toBe(429);
  });
});

describe("revocation and the room's list (PROTOCOL.md section 12b)", () => {
  it("lists live seats only, oldest first, with who paired each and its expiry", async () => {
    const app = makeApp();
    const { gameId, host, members } = await room(app, 1);
    const first = await pairTv(app, gameId, host);
    nowMs += 1000;
    const second = await pairTv(app, gameId, members[0]!);
    nowMs += 1000;
    const revoked = await pairTv(app, gameId, host);
    await call(app, "DELETE", `/games/${gameId}/screens/${revoked.seatId}`, {
      bearer: host.token,
    });
    // Redeemed but never collected: not listed.
    const pending = await startPairing(app);
    await redeem(app, gameId, host, pending.code);

    const res = await call(app, "GET", `/games/${gameId}/screens`, {
      bearer: members[0]!.token,
    });
    expect(res.status).toBe(200);
    const { screens } = (await res.json()) as ScreenSeatList;
    expect(screens.map((s) => s.seatId)).toEqual([first.seatId, second.seatId]);
    expect(screens[0]).toEqual({
      seatId: first.seatId,
      pairedBy: host.id,
      createdAt: new Date(nowMs - 2000).toISOString(),
      expiresAt: new Date(nowMs - 2000 + 12 * HOUR).toISOString(),
    });
    expect(JSON.stringify(screens)).not.toContain(first.token);
    expect(JSON.stringify(screens)).not.toContain(sha256(first.token));

    // Completion moves no seat's expiry; each leaves the list at 12 hours after its pairing.
    const firstPaired = nowMs - 2000;
    const ended = await endGame(gameId, "completed", 0);
    nowMs = Date.parse(ended) + 2 * HOUR;
    const after = (await (
      await call(app, "GET", `/games/${gameId}/screens`, { bearer: host.token })
    ).json()) as ScreenSeatList;
    expect(after.screens.map((s) => s.expiresAt)).toEqual([
      new Date(firstPaired + 12 * HOUR).toISOString(),
      new Date(firstPaired + 1000 + 12 * HOUR).toISOString(),
    ]);
    nowMs = firstPaired + 12 * HOUR;
    const gone = (await (
      await call(app, "GET", `/games/${gameId}/screens`, { bearer: host.token })
    ).json()) as ScreenSeatList;
    expect(gone.screens.map((s) => s.seatId)).toEqual([second.seatId]);
  });

  it("is member-only: a stranger is NOT_PARTICIPANT, an unknown game GAME_NOT_FOUND", async () => {
    const app = makeApp();
    const { gameId } = await room(app);
    const stranger = await account();
    expect(
      (
        await call(app, "GET", `/games/${gameId}/screens`, {
          bearer: stranger.token,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(app, "GET", `/games/${randomUUID()}/screens`, {
          bearer: stranger.token,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(app, "DELETE", `/games/${gameId}/screens/${randomUUID()}`, {
          bearer: stranger.token,
        })
      ).status,
    ).toBe(403);
  });

  it("any member disconnects any seat: 204, revoked_at set, and the session hinted with change screen", async () => {
    const app = makeApp();
    const { gameId, host, members } = await room(app, 1);
    const tv = await pairTv(app, gameId, host);
    await connectTv(app, gameId, tv.token);
    const res = await call(
      app,
      "DELETE",
      `/games/${gameId}/screens/${tv.seatId}`,
      {
        bearer: members[0]!.token,
      },
    );
    expect(res.status).toBe(204);
    expect(((await seatRow(tv.seatId)).revoked_at as Date).getTime()).toBe(
      nowMs,
    );
    expect(notifyCalls).toEqual([{ gameId, change: { change: "screen" } }]);
    const denied = await call(app, "GET", `/games/${gameId}`, {
      seat: tv.token,
    });
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ error: "DENIED" });

    // Again, an unknown seat, a malformed id: 204 each, and no hint, since nothing changed.
    notifyCalls = [];
    for (const seatId of [tv.seatId, randomUUID(), "nope"]) {
      const again = await call(
        app,
        "DELETE",
        `/games/${gameId}/screens/${seatId}`,
        {
          bearer: host.token,
        },
      );
      expect(again.status).toBe(204);
    }
    expect(notifyCalls).toEqual([]);
  });

  it("leaves another game's seat alone, with the same 204", async () => {
    const app = makeApp();
    const mine = await room(app);
    const theirs = await room(app);
    const tv = await pairTv(app, theirs.gameId, theirs.host);
    const res = await call(
      app,
      "DELETE",
      `/games/${mine.gameId}/screens/${tv.seatId}`,
      {
        bearer: mine.host.token,
      },
    );
    expect(res.status).toBe(204);
    expect((await seatRow(tv.seatId)).revoked_at).toBeNull();
    expect(notifyCalls).toEqual([]);
  });

  it("a kick does not revoke a seat, not even one the kicked member paired", async () => {
    const app = makeApp();
    const { gameId, host, members } = await room(app, 1);
    const tv = await pairTv(app, gameId, members[0]!);
    const kick = await call(
      app,
      "DELETE",
      `/games/${gameId}/members/${members[0]!.id}`,
      {
        bearer: host.token,
      },
    );
    expect(kick.status).toBe(200);
    expect((await seatRow(tv.seatId)).revoked_at).toBeNull();
    expect(
      (await call(app, "GET", `/games/${gameId}`, { seat: tv.token })).status,
    ).toBe(200);
    // The kicked member can no longer redeem, list or disconnect.
    const pairing = await startPairing(app);
    expect((await redeem(app, gameId, members[0]!, pairing.code)).status).toBe(
      403,
    );
  });
});

describe("threat model 8: no seat token or pollSecret appears in a URL or a log line", () => {
  const spies: ReturnType<typeof vi.spyOn>[] = [];
  afterEach(() => {
    for (const s of spies.splice(0)) s.mockRestore();
  });

  it("logs neither secret through a whole pairing, its refusals and a revocation", async () => {
    const lines: string[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      spies.push(
        vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
          lines.push(
            args
              .map((a) => (a instanceof Error ? a.stack : String(a)))
              .join(" "),
          );
        }),
      );
    }
    const urls: string[] = [];
    const app = makeApp();
    const traced = (method: string, path: string, opts?: CallOptions) => {
      urls.push(path);
      return call(app, method, path, opts);
    };
    const { gameId, host } = await room(app);
    const pairing = (await (
      await traced("POST", "/screens")
    ).json()) as ScreenPairing;
    await traced("POST", `/screens/${pairing.pairingId}/poll`, {
      body: { pollSecret: "w".repeat(43) },
    });
    await traced("POST", `/games/${gameId}/screens`, {
      bearer: host.token,
      body: { code: pairing.code },
    });
    const paired = (await (
      await traced("POST", `/screens/${pairing.pairingId}/poll`, {
        body: { pollSecret: pairing.pollSecret },
      })
    ).json()) as ScreenPollPaired;
    await traced("GET", `/games/${gameId}`, { seat: paired.token });
    await traced("GET", `/games/${gameId}/keystrokes`, { seat: paired.token });
    await traced("GET", `/games/${gameId}/analysis`, { seat: paired.token });
    await traced("DELETE", "/screens/self", { seat: paired.token });
    await traced("GET", `/games/${gameId}`, { seat: paired.token });

    const secrets = [
      pairing.pollSecret,
      sha256(pairing.pollSecret),
      paired.token,
      sha256(paired.token),
    ];
    for (const secret of secrets) {
      for (const url of urls) expect(url).not.toContain(secret);
      for (const line of lines) expect(line).not.toContain(secret);
    }
  });
});
