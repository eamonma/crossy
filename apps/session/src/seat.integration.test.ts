// Screen seats end to end (PROTOCOL.md §2, §9a, §12b; docs/security/screen-seat-threat-model.md,
// "What the implementation must test"). Real `ws` sockets drive the real server on an ephemeral
// port, the fake auth provider mints member tokens, and a Testcontainers Postgres holds the
// `screen_seats` rows the test inserts as the API would (the session only reads them). The session's
// clocks are injected small: the re-read, the settle and the idle grace.
//
// No silent skips (repo rule): if Docker is unreachable the suite fails with a clear message.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { WebSocket } from "ws";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { endPools, stopContainer } from "@crossy/db/testing";
import { applyMigrations } from "@crossy/db";
import { createFakeAuthProvider } from "@crossy/auth";
import type { FakeAuthProvider } from "@crossy/auth";
import {
  decodeSeatServerMessage,
  decodeServerMessage,
  type Role,
} from "@crossy/protocol";
import { createSessionServer } from "./server";
import type { SessionServer, SessionServerConfig } from "./server";
import { standingClock } from "./testing/clock";
import type { Clock } from "./testing/clock";

const POSTGRES_IMAGE = "postgres:16-alpine";
const BOOT_TIMEOUT_MS = 180_000;
const INTERNAL_BEARER = "test-internal-bearer-secret";
const REREAD_MS = 200;
const SETTLE_MS = 150;

let container: StartedPostgreSqlContainer;
let sessionPool: Pool;
let adminPool: Pool;
let auth: FakeAuthProvider;
let server: SessionServer;
/** Every server the suite starts, the shared one included, closed after it. */
const servers: SessionServer[] = [];

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
let codeCounter = 1;
function nextInviteCode(): string {
  let n = codeCounter++;
  let code = "";
  for (let i = 0; i < 8; i++) {
    code = CODE_ALPHABET[n % 32] + code;
    n = Math.floor(n / 32);
  }
  return code;
}

/** A fresh client address per test, so the per-IP seat limits never bleed between tests. */
let ipCounter = 1;
const nextIp = (): string => `198.51.100.${ipCounter++}`;

interface GameSpec {
  readonly members: readonly { userId: string; role: Role }[];
  /** Cell 0 filled, so one placeLetter at cell 1 completes the 1x2 game. */
  readonly completed?: boolean;
}

/** Seed a 1x2 game whose members joined an hour ago, with cell 0 filled. */
async function seedGame(spec: GameSpec): Promise<string> {
  const gameId = randomUUID();
  const puzzleId = randomUUID();
  const hostId = randomUUID();
  await adminPool.query(
    "insert into users (user_id, display_name) values ($1, 'Host')",
    [hostId],
  );
  await adminPool.query(
    "insert into puzzles (puzzle_id, data) values ($1, $2::jsonb)",
    [puzzleId, JSON.stringify({ kind: "test" })],
  );
  const snapshot = {
    rows: 1,
    cols: 2,
    blocks: [],
    circles: [],
    // One word, 1 Across, which a member may show on the room's screens (§9a).
    clues: {
      across: [{ number: 1, text: "Two letters", cellIndices: [0, 1] }],
      down: [],
    },
    solution: ["A", "B"],
  };
  await adminPool.query(
    `insert into games (game_id, puzzle_id, puzzle_snapshot, invite_code, created_by)
     values ($1, $2, $3::jsonb, $4, $5)`,
    [gameId, puzzleId, JSON.stringify(snapshot), nextInviteCode(), hostId],
  );
  for (const m of spec.members) {
    await adminPool.query(
      "insert into users (user_id, display_name) values ($1, $2)",
      [m.userId, `Player-${m.userId.slice(0, 4)}`],
    );
    await adminPool.query(
      `insert into memberships (game_id, user_id, role, joined_at)
       values ($1, $2, $3, now() - interval '1 hour')`,
      [gameId, m.userId, m.role],
    );
  }
  const by = spec.members[0]!.userId;
  await adminPool.query(
    `insert into game_state (game_id, status, board, last_seq, first_fill_at)
     values ($1, 'ongoing', $2::jsonb, 1, now() - interval '30 minutes')`,
    [
      gameId,
      JSON.stringify([
        { v: "A", by },
        { v: null, by: null },
      ]),
    ],
  );
  if (spec.completed === true) {
    await adminPool.query(
      `update game_state set status = 'completed', last_seq = 2,
              completed_at = now() - interval '10 minutes',
              board = $2::jsonb,
              stats = '{"solveTimeSeconds":1,"totalEvents":1,"participantCount":1,"checkCount":0}'::jsonb
        where game_id = $1`,
      [
        gameId,
        JSON.stringify([
          { v: "A", by },
          { v: "B", by },
        ]),
      ],
    );
  }
  return gameId;
}

interface Seat {
  readonly seatId: string;
  readonly token: string;
}

const sha256 = (s: string): string =>
  createHash("sha256").update(s, "ascii").digest("hex");

/** Insert a collected seat as the API would: the pairer's joined_at copied, the token hashed. */
async function insertSeat(
  gameId: string,
  pairedBy: string,
  options: { expiresIn?: string; revoked?: boolean } = {},
): Promise<Seat> {
  const token = randomBytes(32).toString("base64url");
  const { rows } = await adminPool.query<{ seat_id: string }>(
    `insert into screen_seats
       (game_id, paired_by, pairer_joined_at, token_hash, created_at, expires_at, revoked_at)
     select $1, $2, m.joined_at, $3, now(), now() + $4::interval,
            case when $5 then now() else null end
       from memberships m where m.game_id = $1 and m.user_id = $2
     returning seat_id`,
    [
      gameId,
      pairedBy,
      sha256(token),
      options.expiresIn ?? "12 hours",
      options.revoked === true,
    ],
  );
  return { seatId: rows[0]!.seat_id, token };
}

type Decoder = (raw: unknown) => { ok: boolean; value?: unknown };
type Msg = { type: string } & Record<string, unknown>;

/** A WebSocket client that records decoded frames and its close, a member's or a seat's. */
class Client {
  private readonly received: Msg[] = [];
  private readonly waiters: Array<() => boolean> = [];
  private closeInfo: { code: number; reason: string } | null = null;
  private readonly closeWaiters: Array<
    (info: { code: number; reason: string }) => void
  > = [];

  private constructor(
    private readonly ws: WebSocket,
    decode: Decoder,
  ) {
    ws.on("message", (data) => {
      const raw = data.toString();
      const decoded = decode(JSON.parse(raw));
      if (!decoded.ok) throw new Error(`undecodable frame: ${raw}`);
      this.received.push(decoded.value as Msg);
      for (let i = this.waiters.length - 1; i >= 0; i--) {
        if (this.waiters[i]!()) this.waiters.splice(i, 1);
      }
    });
    ws.on("close", (code, reason) => {
      this.closeInfo = { code, reason: reason.toString() };
      for (const w of this.closeWaiters) w(this.closeInfo);
    });
  }

  static connect(
    srv: SessionServer,
    gameId: string,
    decode: Decoder,
    ip: string,
  ): Promise<Client> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${srv.url}/games/${gameId}/ws`, {
        headers: { "x-real-ip": ip },
      });
      ws.once("open", () => resolve(new Client(ws, decode)));
      ws.once("error", reject);
    });
  }

  send(value: unknown): void {
    this.ws.send(JSON.stringify(value));
  }

  ofType(type: string): Msg[] {
    return this.received.filter((m) => m.type === type);
  }

  get frames(): readonly Msg[] {
    return this.received;
  }

  waitForCount(type: string, n: number): Promise<Msg[]> {
    return new Promise((resolve) => {
      const test = (): boolean => {
        const found = this.ofType(type);
        if (found.length < n) return false;
        resolve(found);
        return true;
      };
      if (!test()) this.waiters.push(test);
    });
  }

  async waitFor(type: string): Promise<Msg> {
    return (await this.waitForCount(type, 1))[0]!;
  }

  /** Resolve once the server has taken in everything sent before: it answers a ping in order. */
  handled(): Promise<void> {
    return new Promise((resolve) => {
      this.ws.once("pong", () => resolve());
      this.ws.ping();
    });
  }

  waitForClose(): Promise<{ code: number; reason: string }> {
    if (this.closeInfo !== null) return Promise.resolve(this.closeInfo);
    return new Promise((resolve) => this.closeWaiters.push(resolve));
  }

  get closed(): boolean {
    return this.closeInfo !== null;
  }

  close(): void {
    this.ws.close();
  }
}

/** A member connected and welcomed. */
async function memberJoins(
  gameId: string,
  userId: string,
  srv: SessionServer = server,
): Promise<Client> {
  const client = await Client.connect(
    srv,
    gameId,
    decodeServerMessage,
    nextIp(),
  );
  client.send({
    type: "hello",
    protocolVersion: 1,
    token: await auth.mint({ sub: userId }),
  });
  await client.waitFor("welcome");
  return client;
}

/** A seat's socket after its hello, welcomed or not. */
async function seatHello(
  gameId: string,
  token: unknown,
  options: { srv?: SessionServer; ip?: string } = {},
): Promise<Client> {
  const client = await Client.connect(
    options.srv ?? server,
    gameId,
    decodeSeatServerMessage,
    options.ip ?? nextIp(),
  );
  client.send({ type: "hello", protocolVersion: 1, seat: token });
  return client;
}

/** Resolve once the seat is welcomed, or fail with whatever closed it. */
async function seatJoins(
  gameId: string,
  token: string,
  options: { srv?: SessionServer; ip?: string } = {},
): Promise<{ client: Client; welcome: Msg }> {
  const client = await seatHello(gameId, token, options);
  const welcome = await Promise.race([
    client.waitFor("welcome"),
    client.waitForClose().then((c) => {
      throw new Error(`seat closed ${c.code} ${c.reason}`);
    }),
  ]);
  return { client, welcome };
}

/** A round trip on this socket: everything it sent before has been handled. */
async function barrier(client: Client): Promise<void> {
  const before = client.ofType("sync").length;
  client.send({ type: "requestSync" });
  await client.waitForCount("sync", before + 1);
}

/** Close a socket and wait until the server knows: what it does later is counted from there. `who` is
 * the seat or the person, as the server's own line says it. */
async function leaves(
  clock: Clock,
  client: Client,
  who: string,
): Promise<void> {
  const info = vi.spyOn(console, "info");
  client.close();
  await clock.until(() =>
    info.mock.calls.some(([line]) =>
      new RegExp(`socket closed .*${who}`).test(String(line)),
    ),
  );
  info.mockRestore();
}

const HTTP_BASE = (): string => server.url.replace(/^ws:/, "http:");

async function hint(gameId: string): Promise<Response> {
  return fetch(`${HTTP_BASE()}/internal/games/${gameId}/membership-changed`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${INTERNAL_BEARER}`,
    },
    body: JSON.stringify({ change: "screen" }),
  });
}

async function startServer(
  overrides: Partial<SessionServerConfig> = {},
): Promise<SessionServer> {
  const srv = await createSessionServer({
    authPort: auth,
    pool: sessionPool,
    internalBearer: INTERNAL_BEARER,
    seatRereadIntervalMs: REREAD_MS,
    ...overrides,
    actorOptions: {
      flushIntervalMs: 600_000,
      screensSettleMs: SETTLE_MS,
      ...overrides.actorOptions,
    },
  });
  servers.push(srv);
  return srv;
}

beforeAll(async () => {
  try {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  } catch (cause) {
    throw new Error(
      "Testcontainers could not start Postgres. This suite requires a running Docker " +
        "daemon and does not skip when it is missing (repo rule: no silent skips).",
      { cause },
    );
  }
  const connectionString = container.getConnectionUri();
  await applyMigrations(connectionString);
  adminPool = new Pool({ connectionString });
  sessionPool = new Pool({
    connectionString,
    options: "-c role=crossy_session",
  });
  sessionPool.on("error", () => {});
  auth = await createFakeAuthProvider();
  server = await startServer();
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  for (const srv of servers) await srv.close();
  await endPools(sessionPool, adminPool);
  await stopContainer(container);
}, 60_000);

describe("seat handshake (PROTOCOL.md §2, §12b)", () => {
  it("§12b: admits a seat with self {kind: screen, seatId}; it is no participant and announces nothing to the members", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const host = await memberJoins(gameId, hostId);
    const tv = await insertSeat(gameId, hostId);

    const { client, welcome } = await seatJoins(gameId, tv.token);
    expect(welcome).toMatchObject({
      type: "welcome",
      protocolVersion: 1,
      self: { kind: "screen", seatId: tv.seatId },
    });
    const board = welcome.board as {
      participants: { userId: string }[];
      screens: number;
    };
    expect(board.participants.map((p) => p.userId)).toEqual([hostId]);
    // An ongoing game entitles no seat, so the count leaves it out.
    expect(board.screens).toBe(0);
    await barrier(host);
    expect(host.ofType("playerConnected")).toHaveLength(0);
    expect(host.ofType("screens")).toHaveLength(0);

    // It receives what a member receives.
    host.send({
      type: "placeLetter",
      commandId: randomUUID(),
      cell: 1,
      value: "Z",
    });
    expect(await client.waitFor("cellSet")).toMatchObject({
      cell: 1,
      value: "Z",
    });
    client.close();
    await barrier(host);
    expect(host.ofType("playerDisconnected")).toHaveLength(0);
    host.close();
  });

  it("§2: refuses in the seat order, each with its fatal error and 1008: unknown, another game's, revoked, expired", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const otherHost = randomUUID();
    const otherGame = await seedGame({
      members: [{ userId: otherHost, role: "host" }],
    });
    const cases: Array<[unknown, string]> = [
      [randomBytes(32).toString("base64url"), "UNAUTHORIZED"],
      ["too-short", "UNAUTHORIZED"],
      [12345, "UNAUTHORIZED"],
      [(await insertSeat(otherGame, otherHost)).token, "NOT_PARTICIPANT"],
      [(await insertSeat(gameId, hostId, { revoked: true })).token, "DENIED"],
      [
        (await insertSeat(gameId, hostId, { expiresIn: "-1 second" })).token,
        "UNAUTHORIZED",
      ],
    ];
    for (const [token, code] of cases) {
      const client = await seatHello(gameId, token);
      expect(await client.waitFor("error")).toMatchObject({
        code,
        fatal: true,
      });
      expect((await client.waitForClose()).code).toBe(1008);
    }
  });

  it("§2: a seat for a game that does not exist is GAME_NOT_FOUND and hydrates no actor (threat model 11)", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const tv = await insertSeat(gameId, hostId);
    const before = server.liveActorCount();
    for (const id of [randomUUID(), "not-a-uuid"]) {
      const client = await seatHello(id, tv.token);
      expect(await client.waitFor("error")).toMatchObject({
        code: "GAME_NOT_FOUND",
      });
      expect((await client.waitForClose()).code).toBe(1008);
    }
    // A revoked seat of a real game is refused without hydrating its actor either.
    const revoked = await insertSeat(gameId, hostId, { revoked: true });
    const client = await seatHello(gameId, revoked.token);
    await client.waitForClose();
    expect(server.liveActorCount()).toBe(before);
  });
});

describe("the seat's frame gate (PROTOCOL.md §5, §12b)", () => {
  it("§12b: mutations are ROLE_FORBIDDEN with their commandId; cursors, reactions, touches, a second hello and unknown types are dropped", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const host = await memberJoins(gameId, hostId);
    const tv = await insertSeat(gameId, hostId);
    const { client } = await seatJoins(gameId, tv.token);

    client.send({ type: "placeLetter", commandId: "c1", cell: 1, value: "B" });
    client.send({ type: "clearCell", commandId: "c2", cell: 0 });
    client.send({ type: "checkPuzzle", commandId: "c3" });
    client.send({
      type: "castCheckVote",
      commandId: "c4",
      voteSeq: 1,
      approve: true,
    });
    client.send({ type: "moveCursor", cell: 0, direction: "across" });
    client.send({ type: "react", emoji: "🔥", cell: 0 });
    client.send({
      type: "movePlayback",
      fp: "2-0a1b2c3d",
      row: 1,
      state: "playing",
      via: "press",
      nonce: "n1",
    });
    client.send({ type: "hello", protocolVersion: 1, token: "jwt" });
    client.send({ type: "shout", text: "hi" });
    await barrier(client);

    expect(
      client.ofType("error").map((e) => [e.code, e.commandId, e.fatal]),
    ).toEqual([
      ["ROLE_FORBIDDEN", "c1", false],
      ["ROLE_FORBIDDEN", "c2", false],
      ["ROLE_FORBIDDEN", "c3", false],
      ["ROLE_FORBIDDEN", "c4", false],
    ]);
    expect(client.closed).toBe(false);
    await barrier(host);
    expect(host.ofType("cursor")).toHaveLength(0);
    expect(host.ofType("reaction")).toHaveLength(0);
    expect(host.ofType("cellSet")).toHaveLength(0);
    client.close();
    host.close();
  });

  it("§9, §12b: a member's react reaches a connected seat as a reaction notice, ongoing and completed alike", async () => {
    for (const completed of [false, true]) {
      const hostId = randomUUID();
      const otherId = randomUUID();
      const gameId = await seedGame({
        members: [
          { userId: hostId, role: "host" },
          { userId: otherId, role: "spectator" },
        ],
        completed,
      });
      const host = await memberJoins(gameId, hostId);
      const other = await memberJoins(gameId, otherId);
      const tv = await insertSeat(gameId, hostId);
      const { client } = await seatJoins(gameId, tv.token);

      host.send({ type: "react", emoji: "🔥", cell: 1 });
      other.send({ type: "react", emoji: "🐐", cell: 0 });
      const relayed = await client.waitForCount("reaction", 2);
      expect(relayed).toEqual(
        expect.arrayContaining([
          { type: "reaction", userId: hostId, emoji: "🔥", cell: 1 },
          { type: "reaction", userId: otherId, emoji: "🐐", cell: 0 },
        ]),
      );
      // Never echoed to its sender (§9).
      await barrier(host);
      expect(host.ofType("reaction")).toEqual([
        { type: "reaction", userId: otherId, emoji: "🐐", cell: 0 },
      ]);
      for (const c of [client, host, other]) c.close();
    }
  });

  it("§9b, §12b: a seat's setScreenOptions is dropped; a member's reaches the seat with the room's invite code", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const host = await memberJoins(gameId, hostId);
    const tv = await insertSeat(gameId, hostId);
    const { client } = await seatJoins(gameId, tv.token);

    client.send({ type: "setScreenOptions", joinCode: true });
    await barrier(client);
    await barrier(host);
    expect(client.ofType("screenOptions")).toHaveLength(0);
    expect(host.ofType("screenOptions")).toHaveLength(0);
    expect(client.ofType("error")).toHaveLength(0);

    const { rows } = await adminPool.query<{ invite_code: string }>(
      "select invite_code from games where game_id = $1",
      [gameId],
    );
    host.send({ type: "setScreenOptions", joinCode: true });
    const [notice] = await client.waitForCount("screenOptions", 1);
    expect(notice).toEqual({
      type: "screenOptions",
      openClues: false,
      joinCode: true,
      inviteCode: rows[0]!.invite_code,
    });
    client.close();
    host.close();
  });

  it("§12b: a seat socket's second requestSync within a second is dropped; a member's is not (threat model 13)", async () => {
    const clock = standingClock();
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const host = await memberJoins(gameId, hostId);
    const tv = await insertSeat(gameId, hostId);
    const { client } = await seatJoins(gameId, tv.token);

    client.send({ type: "requestSync" });
    client.send({ type: "requestSync" });
    client.send({ type: "heartbeat" });
    await client.waitForCount("sync", 1);
    host.send({ type: "requestSync" });
    host.send({ type: "requestSync" });
    await host.waitForCount("sync", 2);
    await clock.advance(999);
    client.send({ type: "requestSync" });
    await client.handled();
    expect(client.ofType("sync")).toHaveLength(1);
    await clock.advance(1);
    await barrier(client);
    expect(client.ofType("sync")).toHaveLength(2);
    client.close();
    host.close();
  });
});

describe("re-read and revocation (PROTOCOL.md §12b)", () => {
  it("§12b: a seat revoked by its row alone, with no hint, is closed DENIED at the next re-read (threat model 6)", async () => {
    const clock = standingClock();
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const tv = await insertSeat(gameId, hostId);
    const { client } = await seatJoins(gameId, tv.token);
    const second = (await seatJoins(gameId, tv.token)).client;

    await adminPool.query(
      "update screen_seats set revoked_at = now() where seat_id = $1",
      [tv.seatId],
    );
    await clock.advance(REREAD_MS);
    for (const socket of [client, second]) {
      expect(await socket.waitFor("error")).toMatchObject({
        code: "DENIED",
        fatal: true,
      });
      expect((await socket.waitForClose()).code).toBe(1008);
    }
  });

  it("§12b: the change: screen hint re-reads at once, long before the interval", async () => {
    const slow = await startServer({ seatRereadIntervalMs: 60_000 });
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const tv = await insertSeat(gameId, hostId);
    const { client } = await seatJoins(gameId, tv.token, { srv: slow });
    await adminPool.query(
      "update screen_seats set revoked_at = now() where seat_id = $1",
      [tv.seatId],
    );
    const res = await fetch(
      `${slow.url.replace(/^ws:/, "http:")}/internal/games/${gameId}/membership-changed`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${INTERNAL_BEARER}`,
        },
        body: JSON.stringify({ change: "screen" }),
      },
    );
    expect(res.status).toBe(200);
    expect(await client.waitFor("error")).toMatchObject({ code: "DENIED" });
    expect((await client.waitForClose()).code).toBe(1008);
  });

  it("§12b: the hint is a hint: on a live seat it closes nothing, and on a game with no actor it is a 200 no-op", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    expect((await hint(gameId)).status).toBe(200);
    const tv = await insertSeat(gameId, hostId);
    const { client } = await seatJoins(gameId, tv.token);
    expect((await hint(gameId)).status).toBe(200);
    await barrier(client);
    expect(client.closed).toBe(false);
    client.close();
  });

  it("§12b: a socket admitted with a token whose hash was since replaced is closed UNAUTHORIZED by the re-read (threat model 2)", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const tv = await insertSeat(gameId, hostId);
    const { client } = await seatJoins(gameId, tv.token);
    await adminPool.query(
      "update screen_seats set token_hash = $2 where seat_id = $1",
      [tv.seatId, sha256(randomBytes(32).toString("base64url"))],
    );
    expect(await client.waitFor("error")).toMatchObject({
      code: "UNAUTHORIZED",
      fatal: true,
    });
    expect((await client.waitForClose()).code).toBe(1008);
  });

  it("§12b: a seat is closed UNAUTHORIZED at its expiry by timer", async () => {
    const clock = standingClock();
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    // Nothing else is due before then: no re-read, which would close it too, and no reap.
    const srv = await startServer({
      seatRereadIntervalMs: 60 * 60_000,
      livenessTimeoutMs: 60 * 60_000,
    });
    const tv = await insertSeat(gameId, hostId, { expiresIn: "10 minutes" });
    const { client } = await seatJoins(gameId, tv.token, { srv });
    // Postgres wrote the ten minutes by its own clock, which has gone on meanwhile.
    await clock.advance(11 * 60_000);
    expect(await client.waitFor("error")).toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect((await client.waitForClose()).code).toBe(1008);
  });
});

describe("board.screens, the socket cap and pacing (PROTOCOL.md §4, §9a, §12b)", () => {
  it("§12b: an entitled seat counts at once, cues the replay a member pressed, and falls out after the settle", async () => {
    const clock = standingClock();
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
      completed: true,
    });
    const host = await memberJoins(gameId, hostId);
    host.send({
      type: "movePlayback",
      fp: "2-0a1b2c3d",
      row: 0,
      state: "playing",
      via: "press",
      nonce: "p",
    });
    await host.waitForCount("playback", 1);

    const tv = await insertSeat(gameId, hostId);
    const { client, welcome } = await seatJoins(gameId, tv.token);
    expect((welcome.board as { screens: number }).screens).toBe(1);
    expect(await host.waitFor("screens")).toEqual({
      type: "screens",
      count: 1,
    });

    // The seat paces now: the member's cue is dropped and the seat's goes to everyone.
    host.send({
      type: "movePlayback",
      fp: "2-0a1b2c3d",
      row: 1,
      state: "playing",
      via: "cue",
      since: 1,
      nonce: "member-cue",
    });
    client.send({
      type: "movePlayback",
      fp: "2-0a1b2c3d",
      row: 1,
      state: "playing",
      via: "cue",
      since: 1,
      nonce: "seat-cue",
    });
    const [, cued] = await host.waitForCount("playback", 2);
    expect(cued).toMatchObject({
      rev: 2,
      row: 1,
      nonce: "seat-cue",
      by: hostId,
    });
    await client.waitForCount("playback", 1);

    await leaves(clock, client, tv.seatId);
    await clock.advance(SETTLE_MS - 1);
    await host.handled();
    expect(host.ofType("screens")).toHaveLength(1);
    await clock.advance(1);
    expect(await host.waitForCount("screens", 2)).toEqual([
      { type: "screens", count: 1 },
      { type: "screens", count: 0 },
    ]);
    host.close();
  });

  it("§9a: a member's shown word reaches every connection, a seat included, and a later seat's welcome; a seat's word press and a word the puzzle lacks are dropped", async () => {
    const hostId = randomUUID();
    const otherId = randomUUID();
    const gameId = await seedGame({
      members: [
        { userId: hostId, role: "host" },
        { userId: otherId, role: "solver" },
      ],
      completed: true,
    });
    const host = await memberJoins(gameId, hostId);
    const other = await memberJoins(gameId, otherId);
    const tv = await insertSeat(gameId, hostId);
    const { client: seat } = await seatJoins(gameId, tv.token);
    const word = { dir: "across", num: 1 };
    const show = (nonce: string, w: unknown = word) => ({
      type: "movePlayback",
      fp: "2-0a1b2c3d",
      row: 1,
      state: "paused",
      via: "press",
      word: w,
      nonce,
    });

    host.send(show("show"));
    const shown = {
      type: "playback",
      rev: 1,
      touchRev: 1,
      fp: "2-0a1b2c3d",
      row: 1,
      state: "paused",
      by: hostId,
      word,
      via: "press",
      nonce: "show",
    };
    for (const c of [host, other, seat]) {
      expect(await c.waitForCount("playback", 1)).toEqual([shown]);
    }

    // A TV that pairs while the word is up reads it from its welcome.
    const late = await insertSeat(gameId, hostId);
    const { client: lateSeat, welcome } = await seatJoins(gameId, late.token);
    const { type, via, nonce, ...state } = shown;
    void [type, via, nonce];
    expect((welcome.board as { playback: unknown }).playback).toEqual(state);

    // A seat sends nothing but cues, and 1 Down is not one of the puzzle's words: both dropped,
    // so the Close that follows takes rev 2 and clears the word everywhere.
    seat.send(show("seat-show"));
    host.send(show("no-such-word", { dir: "down", num: 1 }));
    const { word: _w, ...close } = show("close");
    void _w;
    host.send(close);
    const closed = { ...state, rev: 2, touchRev: 2 } as Record<string, unknown>;
    delete closed.word;
    for (const c of [host, other, seat, lateSeat]) {
      const notices = await c.waitForCount("playback", c === lateSeat ? 1 : 2);
      expect(notices.at(-1)).toEqual({
        ...closed,
        type: "playback",
        via: "press",
        nonce: "close",
      });
    }
    await barrier(seat);
    expect(seat.ofType("playback")).toHaveLength(2);
    expect(
      (seat.ofType("sync").at(-1)!.board as { playback: unknown }).playback,
    ).toEqual(closed);

    for (const c of [host, other, seat, lateSeat]) c.close();
  });

  it("§12b: completion entitles a connected seat whose pairer qualifies, and board.screens rises (threat model 9)", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const host = await memberJoins(gameId, hostId);
    const tv = await insertSeat(gameId, hostId);
    const { client } = await seatJoins(gameId, tv.token);
    await barrier(host);
    expect(host.ofType("screens")).toHaveLength(0);

    host.send({
      type: "placeLetter",
      commandId: randomUUID(),
      cell: 1,
      value: "B",
    });
    await host.waitFor("gameCompleted");
    expect(await host.waitFor("screens")).toEqual({
      type: "screens",
      count: 1,
    });
    expect(await client.waitFor("screens")).toEqual({
      type: "screens",
      count: 1,
    });
    client.close();
    host.close();
  });

  it("§12b: a seat's fourth socket closes its oldest with 4001; the rest stay open (threat model 12)", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const tv = await insertSeat(gameId, hostId);
    const sockets: Client[] = [];
    for (let i = 0; i < 4; i++) {
      sockets.push((await seatJoins(gameId, tv.token)).client);
    }
    expect((await sockets[0]!.waitForClose()).code).toBe(4001);
    for (const s of sockets.slice(1)) await barrier(s);
    expect(sockets.slice(1).every((s) => !s.closed)).toBe(true);
    for (const s of sockets.slice(1)) s.close();
  });
});

describe("the session's seat handshake limits (PROTOCOL.md §12b rate limits)", () => {
  it("§12b: a seat's eleventh handshake in a minute is closed 1013 with no error frame (threat model 12)", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const tv = await insertSeat(gameId, hostId);
    for (let i = 0; i < 10; i++) {
      const { client } = await seatJoins(gameId, tv.token);
      client.close();
      await client.waitForClose();
    }
    const eleventh = await seatHello(gameId, tv.token);
    expect((await eleventh.waitForClose()).code).toBe(1013);
    expect(eleventh.frames).toHaveLength(0);
  });

  it("§12b: an address past 20 failed seat authentications is closed 1013 for every seat handshake, valid or not (threat model 12)", async () => {
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const tv = await insertSeat(gameId, hostId);
    const ip = nextIp();
    for (let i = 0; i < 20; i++) {
      const client = await seatHello(
        gameId,
        randomBytes(32).toString("base64url"),
        { ip },
      );
      expect(await client.waitFor("error")).toMatchObject({
        code: "UNAUTHORIZED",
      });
      await client.waitForClose();
    }
    const valid = await seatHello(gameId, tv.token, { ip });
    expect((await valid.waitForClose()).code).toBe(1013);
    expect(valid.frames).toHaveLength(0);
    const elsewhere = await seatJoins(gameId, tv.token);
    elsewhere.client.close();
  });
});

describe("the idle grace (PROTOCOL.md §12b passivation; threat model 10)", () => {
  const GRACE_MS = 10_000;

  it("§12b: seats hold the actor only within the grace after the last member left; then 1013 without hydrating, until a member returns", async () => {
    const clock = standingClock();
    const srv = await startServer({
      seatIdleGraceMs: GRACE_MS,
      passivateAfterMs: 50,
      passivateSweepIntervalMs: 50,
    });
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const tv = await insertSeat(gameId, hostId);
    const host = await memberJoins(gameId, hostId, srv);
    const { client } = await seatJoins(gameId, tv.token, { srv });

    await leaves(clock, host, hostId);
    // Reconnecting inside the grace never restarts it.
    await clock.advance(GRACE_MS / 2);
    const again = (await seatJoins(gameId, tv.token, { srv })).client;
    await clock.advance(GRACE_MS / 2 - 1);
    await Promise.all([client.handled(), again.handled()]);
    await clock.advance(1);
    const closes = await Promise.all([
      client.waitForClose(),
      again.waitForClose(),
    ]);
    expect(closes.map((c) => c.code)).toEqual([1013, 1013]);
    expect(again.ofType("error")).toHaveLength(0);

    // The actor passivates as usual; a seat's hello now hydrates nothing.
    await clock.until(() => srv.liveActorCount() === 0, 50);
    const refused = await seatHello(gameId, tv.token, { srv });
    expect((await refused.waitForClose()).code).toBe(1013);
    expect(refused.frames).toHaveLength(0);
    expect(srv.liveActorCount()).toBe(0);

    // A member back ends the grace: the next try is admitted.
    const back = await memberJoins(gameId, hostId, srv);
    const admitted = await seatJoins(gameId, tv.token, { srv });
    expect(admitted.welcome.type).toBe("welcome");
    admitted.client.close();
    back.close();
  });

  it("§12b: with no member since the process started, the grace counts from the first seat admitted", async () => {
    const clock = standingClock();
    const srv = await startServer({ seatIdleGraceMs: GRACE_MS });
    const hostId = randomUUID();
    const gameId = await seedGame({
      members: [{ userId: hostId, role: "host" }],
    });
    const tv = await insertSeat(gameId, hostId);
    const first = (await seatJoins(gameId, tv.token, { srv })).client;
    await clock.advance(GRACE_MS / 2);
    await leaves(clock, first, tv.seatId);
    const second = (await seatJoins(gameId, tv.token, { srv })).client;
    await clock.advance(GRACE_MS / 2 - 1);
    await second.handled();
    await clock.advance(1);
    expect((await second.waitForClose()).code).toBe(1013);
    const refused = await seatHello(gameId, tv.token, { srv });
    expect((await refused.waitForClose()).code).toBe(1013);
  });
});
