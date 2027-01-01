/**
 * GET /games/{id}/keystrokes: the play log of a completed game, the one payload that carries
 * typed letters after the fact (design/post-game/ENDGAME.md sections 4, 7.1, 7.3 and 7.4;
 * PROTOCOL.md section 12).
 *
 * Driven in-process through Hono's `app.request(...)`, like api.test.ts and share/routes.test.ts:
 * auth is the in-memory fake, and the database is a throwaway Testcontainers Postgres with the
 * committed migrations applied. The app's connections run as the least-privilege `crossy_api`
 * role, so the route's reads are held to its real grants: its own `games` and `memberships`,
 * `game_state` (migration 0005) and `cell_events` (migration 0008). A superuser connection
 * stands in for the session service, the single writer of `game_state` and `cell_events`.
 *
 * The projection itself is pinned by vectors/endgame/play-log.json against `playLog`
 * (packages/endgame). This suite covers what the route adds: the two gates, the INV-6 argument
 * of section 7.4, and that the response is `playLog` over the stored rows and nothing more.
 *
 * No silent skips (repo rule): if Docker is unreachable the suite FAILS loudly.
 */
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { endPools, stopContainer } from "@crossy/db/testing";
import { applyMigrations } from "@crossy/db";
import { createFakeAuthProvider } from "@crossy/auth";
import type { FakeAuthProvider } from "@crossy/auth";
import { playLog } from "@crossy/endgame";
import type { PlayLog, Word } from "@crossy/endgame";
import type { SolveEvent } from "@crossy/engine";
import { buildApp } from "../app";
import { createDb } from "../db/client";
import type { Db } from "../db/client";
import type { ApiEnv } from "../context";
import { gameKeystrokes } from "./keystrokes";

const POSTGRES_IMAGE = "postgres:16-alpine";
const BOOT_TIMEOUT_MS = 180_000;
const SESSION_WS_BASE = "wss://session.crossy.test";

// A 2x2 all-playable grid. The stored solution is H, I, O, N at cells 0..3. Ingestion numbers
// the grid: 1-Across is cells [0, 1], 3-Across is [2, 3], 1-Down is [0, 2], 2-Down is [1, 3].
const FIXTURE = {
  size: { rows: 2, cols: 2 },
  grid: ["H", "I", "O", "N"],
  clues: {
    across: ["1. friendly opener", "3. keyboard basics"],
    down: ["1. up top", "2. and beside"],
  },
};

let container: StartedPostgreSqlContainer;
let apiPool: Pool; // every query runs as the crossy_api role
let adminPool: Pool; // superuser: stands in for the session, and inspects
let auth: FakeAuthProvider;
let db: Db;
let app: Hono<ApiEnv>;

function bearer(token: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };
}
async function post(
  path: string,
  token: string,
  body: unknown,
): Promise<Response> {
  return app.request(path, {
    method: "POST",
    headers: bearer(token),
    body: JSON.stringify(body),
  });
}
async function keystrokes(gameId: string, token: string): Promise<Response> {
  return app.request(`/games/${gameId}/keystrokes`, {
    method: "GET",
    headers: bearer(token),
  });
}

/** A signed-in full account: its user id and a token for it. */
async function account(): Promise<{ id: string; token: string }> {
  const id = randomUUID();
  return { id, token: await auth.mintUpgraded({ sub: id }) };
}

/** Ingest the fixture and create a game from it as `token`'s owner, who becomes its host. */
async function createGame(
  token: string,
): Promise<{ gameId: string; inviteCode: string }> {
  const ingest = await post("/puzzles", token, FIXTURE);
  expect(ingest.status).toBe(201);
  const { puzzleId } = (await ingest.json()) as { puzzleId: string };
  const res = await post("/games", token, { puzzleId });
  expect(res.status).toBe(201);
  return (await res.json()) as { gameId: string; inviteCode: string };
}

async function join(
  gameId: string,
  token: string,
  inviteCode: string,
): Promise<void> {
  const res = await post(`/games/${gameId}/join`, token, { code: inviteCode });
  expect(res.status).toBe(200);
}

/** Append one keystroke as the session would. `at` is an ISO instant. */
async function seedKeystroke(
  gameId: string,
  userId: string,
  seq: number,
  cell: number,
  value: string | null,
  at: string,
): Promise<void> {
  await adminPool.query(
    `insert into cell_events (game_id, seq, cell, user_id, value, at)
       values ($1, $2, $3, $4, $5, $6::timestamptz)`,
    [gameId, seq, cell, userId, value, at],
  );
}

/** Stamp the game completed at the database's current instant, as the session's flush would. */
async function seedCompleted(gameId: string): Promise<void> {
  await adminPool.query(
    `insert into game_state (game_id, status, completed_at) values ($1, 'completed', now())
       on conflict (game_id) do update set status = 'completed', completed_at = now()`,
    [gameId],
  );
}

/** Append one reaction record as the session would (D34). `at` is an ISO instant. */
async function seedReaction(
  gameId: string,
  userId: string,
  afterSeq: number,
  at: string,
  count: number,
  emoji = "🔥",
  cell = 0,
): Promise<void> {
  await adminPool.query(
    `insert into reaction_events (game_id, after_seq, at, user_id, emoji, cell, count)
       values ($1, $2, $3::timestamptz, $4, $5, $6, $7)`,
    [gameId, afterSeq, at, userId, emoji, cell, count],
  );
}

/** The game's stored completion instant, epoch milliseconds. */
async function storedCompletedAt(gameId: string): Promise<number> {
  const { rows } = await adminPool.query<{ completed_at: Date }>(
    "select completed_at from game_state where game_id = $1",
    [gameId],
  );
  return rows[0]!.completed_at.getTime();
}

/**
 * Pin a member's `joined_at` relative to the game's stored `completed_at`. The API is the
 * single writer of memberships; this fixture write only arranges a boundary no real pair of
 * requests can hit on demand.
 */
async function setJoinedRelativeToCompletion(
  gameId: string,
  userId: string,
  offset: string,
): Promise<void> {
  const { rowCount } = await adminPool.query(
    `update memberships set joined_at =
         (select completed_at from game_state where game_id = $1) + $3::interval
       where game_id = $1 and user_id = $2`,
    [gameId, userId, offset],
  );
  expect(rowCount).toBe(1);
}

/** Whether the stored `joined_at` is at or before the stored `completed_at`. */
async function joinedAtOrBeforeCompletion(
  gameId: string,
  userId: string,
): Promise<boolean> {
  const { rows } = await adminPool.query<{ ok: boolean }>(
    `select m.joined_at <= s.completed_at as ok
       from memberships m join game_state s on s.game_id = m.game_id
      where m.game_id = $1 and m.user_id = $2`,
    [gameId, userId],
  );
  expect(rows).toHaveLength(1);
  return rows[0]!.ok;
}

const T = (seconds: number): string =>
  new Date(
    Date.parse("2026-12-01T20:00:00.000Z") + seconds * 1000,
  ).toISOString();

/**
 * The reference game: host and mate, six keystrokes over ten seconds, completed. Mate joins
 * before the first keystroke, so both are members at completion.
 */
async function completedGame(): Promise<{
  gameId: string;
  inviteCode: string;
  host: { id: string; token: string };
  mate: { id: string; token: string };
}> {
  const host = await account();
  const mate = await account();
  const { gameId, inviteCode } = await createGame(host.token);
  await join(gameId, mate.token, inviteCode);
  await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
  await seedKeystroke(gameId, mate.id, 2, 1, "X", T(1.5));
  await seedKeystroke(gameId, mate.id, 3, 1, null, T(2));
  await seedKeystroke(gameId, mate.id, 4, 1, "I", T(4));
  await seedKeystroke(gameId, host.id, 5, 2, "O", T(6));
  await seedKeystroke(gameId, host.id, 6, 3, "N", T(10));
  await seedCompleted(gameId);
  return { gameId, inviteCode, host, mate };
}

/** What `completedGame` must yield, written out by hand from ENDGAME.md sections 4 and 7.1. */
function referenceLog(hostId: string, mateId: string): PlayLog {
  return {
    durationSeconds: 10,
    events: [
      // The first keystroke is the clock's zero, and here also cell 0's placement.
      {
        cell: 0,
        userId: hostId,
        value: "H",
        atSeconds: 0,
        correct: true,
        first: true,
      },
      // A wrong letter, then its erasure: keystrokes, never placements.
      {
        cell: 1,
        userId: mateId,
        value: "X",
        atSeconds: 1.5,
        correct: false,
        first: false,
      },
      {
        cell: 1,
        userId: mateId,
        value: null,
        atSeconds: 2,
        correct: false,
        first: false,
      },
      {
        cell: 1,
        userId: mateId,
        value: "I",
        atSeconds: 4,
        correct: true,
        first: true,
      },
      {
        cell: 2,
        userId: hostId,
        value: "O",
        atSeconds: 6,
        correct: true,
        first: true,
      },
      {
        cell: 3,
        userId: hostId,
        value: "N",
        atSeconds: 10,
        correct: true,
        first: true,
      },
    ],
    rows: [
      { event: 3, clues: [{ number: 1, direction: "across" }] },
      { event: 4, clues: [{ number: 1, direction: "down" }] },
      // The last square finishes two words on one keystroke: across before down.
      {
        event: 5,
        clues: [
          { number: 3, direction: "across" },
          { number: 2, direction: "down" },
        ],
      },
    ],
  };
}

/** A response as a caller can observe it: its status, every header and the body's text. */
async function observed(res: Response): Promise<{
  status: number;
  headers: [string, string][];
  body: string;
}> {
  return {
    status: res.status,
    headers: [...res.headers.entries()].sort(([a], [b]) => a.localeCompare(b)),
    body: await res.text(),
  };
}

/** Every string anywhere in a JSON value, keys excluded. */
function stringLeaves(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringLeaves);
  if (value !== null && typeof value === "object") {
    return Object.values(value).flatMap(stringLeaves);
  }
  return [];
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
  app = buildApp({ db, authPort: auth, sessionWsBase: SESSION_WS_BASE });
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await endPools(apiPool, adminPool);
  await stopContainer(container);
}, 60_000);

describe("GET /games/{id}/keystrokes serves the play log (ENDGAME.md sections 4, 7.1; PROTOCOL.md section 12)", () => {
  it("a member at completion gets every keystroke in seq order, the word rows and the solve length", async () => {
    const { gameId, host, mate } = await completedGame();
    expect(await joinedAtOrBeforeCompletion(gameId, host.id)).toBe(true);

    const res = await keystrokes(gameId, host.token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(referenceLog(host.id, mate.id));
  });

  it("a member who joined mid-game, before completion, gets the same log", async () => {
    const host = await account();
    const late = await account();
    const { gameId, inviteCode } = await createGame(host.token);
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await seedKeystroke(gameId, host.id, 2, 1, "I", T(1));
    // The game is under way when this member takes a seat, and it completes afterwards.
    await join(gameId, late.token, inviteCode);
    await seedKeystroke(gameId, late.id, 3, 2, "O", T(2));
    await seedKeystroke(gameId, late.id, 4, 3, "N", T(3));
    await seedCompleted(gameId);
    expect(await joinedAtOrBeforeCompletion(gameId, late.id)).toBe(true);

    const forLate = await keystrokes(gameId, late.token);
    expect(forLate.status).toBe(200);
    const log = (await forLate.json()) as PlayLog;
    expect(log.events.map((e) => e.value)).toEqual(["H", "I", "O", "N"]);
    // Keystrokes from before this member joined are in it: the log is the room's, whole.
    expect(log.events[0]).toMatchObject({ userId: host.id, first: true });
    expect(await (await keystrokes(gameId, host.token)).json()).toEqual(log);
  });

  it("any role qualifies: a guest seated as a spectator before completion gets the log", async () => {
    const host = await account();
    const guestId = randomUUID();
    const guest = await auth.mintAnonymous({ sub: guestId });
    const { gameId, inviteCode } = await createGame(host.token);
    await join(gameId, guest, inviteCode);
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await seedCompleted(gameId);

    const res = await keystrokes(gameId, guest);
    expect(res.status).toBe(200);
    expect(((await res.json()) as PlayLog).events).toHaveLength(1);
  });

  it("is served with a private cache policy that revalidates, so the gate runs on every read", async () => {
    const { gameId, host } = await completedGame();
    const res = await keystrokes(gameId, host.token);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
  });

  it("the response is playLog over the stored rows and the snapshot, and nothing of the route's own", async () => {
    const host = await account();
    const mate = await account();
    const { gameId, inviteCode } = await createGame(host.token);
    await join(gameId, mate.token, inviteCode);
    // A log with the shapes the projection has rules for: a word finished, broken and
    // restored; a second sitting (the 40-minute gap collapses to zero, D29); a keystroke whose
    // clock reads earlier than the one before it. Rows are appended out of seq order, since
    // nothing promises the table's physical order.
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await seedKeystroke(gameId, mate.id, 3, 1, "Z", T(9));
    await seedKeystroke(gameId, host.id, 2, 1, "I", T(5));
    await seedKeystroke(gameId, mate.id, 4, 1, "I", T(8));
    await seedKeystroke(gameId, host.id, 5, 2, "O", T(8 + 40 * 60));
    await seedKeystroke(gameId, mate.id, 6, 3, null, T(12 + 40 * 60));
    await seedKeystroke(gameId, mate.id, 7, 3, "N", T(20.25 + 40 * 60));
    await seedCompleted(gameId);

    // The inputs, read back independently of the read model.
    const stored = await adminPool.query<{
      seq: string;
      cell: number;
      user_id: string;
      value: string | null;
      at: Date;
    }>(
      `select seq, cell, user_id, value, at from cell_events where game_id = $1 order by seq`,
      [gameId],
    );
    const events: SolveEvent[] = stored.rows.map((r) => ({
      seq: Number(r.seq),
      cell: r.cell,
      userId: r.user_id,
      value: r.value,
      at: r.at.getTime(),
    }));
    const { rows: games } = await adminPool.query<{
      puzzle_snapshot: {
        solution: (string | null)[];
        clues: Record<
          "across" | "down",
          { number: number; cellIndices: number[] }[]
        >;
      };
    }>(`select puzzle_snapshot from games where game_id = $1`, [gameId]);
    const snapshot = games[0]!.puzzle_snapshot;
    const solution = new Map<number, string>();
    snapshot.solution.forEach((value, cell) => {
      if (value !== null) solution.set(cell, value);
    });
    const words: Word[] = (["across", "down"] as const).flatMap((direction) =>
      snapshot.clues[direction].map((clue) => ({
        number: clue.number,
        direction,
        cells: clue.cellIndices,
      })),
    );
    const expected = playLog(events, solution, words);
    // The fixture is doing its job: a broken word, a seam and a held clock are all in it.
    expect(expected.events).toHaveLength(7);
    expect(expected.rows.length).toBeGreaterThan(0);
    expect(expected.durationSeconds).toBeLessThan(60);

    const res = await keystrokes(gameId, mate.token);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual(expected);
    // Byte for byte: the same keys in the same order, no field added, renamed or rounded.
    expect(text).toBe(JSON.stringify(expected));
  });
});

describe("GET /games/{id}/keystrokes carries the room's reactions (PROTOCOL.md section 12; D34)", () => {
  it("places each record on the replay's clock, the curtain call after the end", async () => {
    const { gameId, host, mate } = await completedGame();
    // After seq 3 (the erasure at 2 s), one second later: 3 s, before keystroke 3 at 4 s.
    await seedReaction(gameId, mate.id, 3, T(3), 4, "🤔", 1);
    // After the last keystroke (seq 6 at 10 s; seq 7 is gameCompleted): the curtain call,
    // half a second after the end.
    await seedReaction(gameId, host.id, 7, T(10.5), 20);

    const res = await keystrokes(gameId, host.token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ...referenceLog(host.id, mate.id),
      reactions: [
        {
          afterEvent: 2,
          atSeconds: 3,
          userId: mate.id,
          emoji: "🤔",
          cell: 1,
          count: 4,
        },
        {
          afterEvent: 5,
          atSeconds: 10.5,
          userId: host.id,
          emoji: "🔥",
          cell: 0,
          count: 20,
        },
      ],
    });
  });

  it("omits reactions for a room with none, so an older room's body is unchanged", async () => {
    const { gameId, host } = await completedGame();
    const body = (await (
      await keystrokes(gameId, host.token)
    ).json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      "durationSeconds",
      "events",
      "rows",
    ]);
  });

  it("carries an ETag that moves with each new record, and answers a matching If-None-Match with 304", async () => {
    const { gameId, host } = await completedGame();
    const first = await keystrokes(gameId, host.token);
    const tag = first.headers.get("etag");
    expect(tag).toMatch(/^"[^"]+"$/);

    const again = await app.request(`/games/${gameId}/keystrokes`, {
      headers: { ...bearer(host.token), "if-none-match": tag! },
    });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe("");
    expect(again.headers.get("etag")).toBe(tag);
    expect(again.headers.get("cache-control")).toBe("private, no-cache");

    // Inside the window a new record is read at once, under a new tag.
    await seedReaction(gameId, host.id, 7, T(11), 1);
    const moved = await app.request(`/games/${gameId}/keystrokes`, {
      headers: { ...bearer(host.token), "if-none-match": tag! },
    });
    expect(moved.status).toBe(200);
    expect(moved.headers.get("etag")).not.toBe(tag);
    expect(
      ((await moved.json()) as { reactions?: unknown[] }).reactions,
    ).toHaveLength(1);
  });

  it("INV-6: a refused caller learns nothing from a tag: the gate runs before any 304", async () => {
    const { gameId, host } = await completedGame();
    const stranger = await account();
    const tag = (await keystrokes(gameId, host.token)).headers.get("etag")!;
    const res = await app.request(`/games/${gameId}/keystrokes`, {
      headers: { ...bearer(stranger.token), "if-none-match": tag },
    });
    expect(res.status).toBe(403);
    expect(res.headers.get("etag")).toBeNull();
  });
});

describe("GET /games/{id}/keystrokes carries the hands letters were written in (PROTOCOL.md section 12; D54)", () => {
  const HAND = "AQECZms1QGZ0zWA"; // made up
  const writeByHand = (gameId: string, seqs: readonly number[]) =>
    adminPool.query(
      `insert into cell_hands (game_id, seq, user_id, hand)
       select game_id, seq, user_id, $2 from cell_events
        where game_id = $1 and seq = any($3)`,
      [gameId, HAND, seqs],
    );

  it("gives a handwritten letter its hand and a typed one no key, and a room with none the body it had", async () => {
    const { gameId, host, mate } = await completedGame();
    const typed = await keystrokes(gameId, host.token);
    expect(await typed.json()).toEqual(referenceLog(host.id, mate.id));
    await writeByHand(gameId, [1, 3]);
    const res = await keystrokes(gameId, mate.token);
    const log = referenceLog(host.id, mate.id);
    expect(await res.json()).toEqual({
      ...log,
      events: log.events.map((event, i) =>
        i === 0 || i === 2 ? { ...event, hand: HAND } : event,
      ),
    });
  });

  it("serves no hand that has gone, and its tag says so, however long ago the game ended", async () => {
    const { gameId } = await completedGame();
    await writeByHand(gameId, [1, 3]);
    const later = Date.now() + 24 * 60 * 60 * 1000;
    const before = await gameKeystrokes(db, gameId, later);
    await adminPool.query(
      "delete from cell_hands where game_id = $1 and seq = 1",
      [gameId],
    );
    const after = await gameKeystrokes(db, gameId, later);
    expect(before?.body.events.filter((e) => e.hand === HAND)).toHaveLength(2);
    expect(after?.body.events.filter((e) => e.hand === HAND)).toHaveLength(1);
    expect(after?.etag).not.toBe(before?.etag);
  });
});

describe("GET /games/{id}/keystrokes gates (ENDGAME.md sections 7.3, 7.4; INV-6)", () => {
  it("INV-6: an ongoing game is GAME_NOT_FOUND and serves no keystroke", async () => {
    const host = await account();
    const { gameId } = await createGame(host.token);
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await adminPool.query(
      `insert into game_state (game_id, status) values ($1, 'ongoing')`,
      [gameId],
    );

    const res = await keystrokes(gameId, host.token);
    expect(res.status).toBe(404);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body["error"]).toBe("GAME_NOT_FOUND");
    expect(Object.keys(body).sort()).toEqual(["error", "message"]);
  });

  it("INV-6: an abandoned game is GAME_NOT_FOUND and serves no keystroke", async () => {
    const host = await account();
    const { gameId } = await createGame(host.token);
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await adminPool.query(
      `insert into game_state (game_id, status, abandoned_at) values ($1, 'abandoned', now())`,
      [gameId],
    );

    const res = await keystrokes(gameId, host.token);
    expect(res.status).toBe(404);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body["error"]).toBe("GAME_NOT_FOUND");
    expect(Object.keys(body).sort()).toEqual(["error", "message"]);
  });

  it("INV-6: a game never played (no game_state row) is GAME_NOT_FOUND", async () => {
    const host = await account();
    const { gameId } = await createGame(host.token);

    const res = await keystrokes(gameId, host.token);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toBe(
      "GAME_NOT_FOUND",
    );
  });

  it("INV-6: a non-member is NOT_PARTICIPANT", async () => {
    const { gameId } = await completedGame();
    const stranger = await account();

    const res = await keystrokes(gameId, stranger.token);
    expect(res.status).toBe(403);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body["error"]).toBe("NOT_PARTICIPANT");
    expect(Object.keys(body).sort()).toEqual(["error", "message"]);
  });

  it("INV-6: a member who joined after completion is NOT_PARTICIPANT, and nothing tells them from a non-member", async () => {
    const { gameId, inviteCode, host } = await completedGame();
    const stranger = await account();
    const later = await account();
    // The invite code still seats a member after the game is done. They can see the room,
    // and the analysis bundle; the letters are for the people who were there.
    await join(gameId, later.token, inviteCode);
    expect(await joinedAtOrBeforeCompletion(gameId, later.id)).toBe(false);
    const view = await app.request(`/games/${gameId}`, {
      headers: bearer(later.token),
    });
    expect(view.status).toBe(200);

    const forStranger = await observed(
      await keystrokes(gameId, stranger.token),
    );
    const forLater = await observed(await keystrokes(gameId, later.token));
    expect(forLater.status).toBe(403);
    expect(JSON.parse(forLater.body)).toMatchObject({
      error: "NOT_PARTICIPANT",
    });
    // No oracle: status, headers and body are the same bytes for both callers.
    expect(forLater).toEqual(forStranger);

    // And the refusal holds after a member at completion has read the log: the write-once
    // cache sits behind the gate, never in front of it.
    expect((await keystrokes(gameId, host.token)).status).toBe(200);
    expect(await observed(await keystrokes(gameId, later.token))).toEqual(
      forStranger,
    );
  });

  it("INV-6: the gate compares joined_at with completed_at as stored: equal is a member at completion, one microsecond later is not", async () => {
    const { gameId, mate } = await completedGame();

    await setJoinedRelativeToCompletion(gameId, mate.id, "0");
    expect((await keystrokes(gameId, mate.token)).status).toBe(200);

    // A microsecond is below a JavaScript Date's resolution: a comparison made after the
    // driver parsed the two columns would call these equal and serve the log.
    await setJoinedRelativeToCompletion(gameId, mate.id, "1 microsecond");
    const res = await keystrokes(gameId, mate.token);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe(
      "NOT_PARTICIPANT",
    );

    await setJoinedRelativeToCompletion(gameId, mate.id, "-1 microsecond");
    expect((await keystrokes(gameId, mate.token)).status).toBe(200);
  });

  it("INV-6: a member at completion who was kicked afterwards has no seat and is NOT_PARTICIPANT", async () => {
    const { gameId, host, mate } = await completedGame();
    expect((await keystrokes(gameId, mate.token)).status).toBe(200);

    const kick = await app.request(`/games/${gameId}/members/${mate.id}`, {
      method: "DELETE",
      headers: bearer(host.token),
    });
    expect(kick.status).toBe(200);

    const res = await keystrokes(gameId, mate.token);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe(
      "NOT_PARTICIPANT",
    );
  });

  it("a non-member cannot tell a completed game from an ongoing one or from no game at all", async () => {
    const stranger = await account();
    const { gameId: completed } = await completedGame();
    const host = await account();
    const { gameId: ongoing } = await createGame(host.token);

    const forCompleted = await observed(
      await keystrokes(completed, stranger.token),
    );
    expect(forCompleted.status).toBe(403);
    expect(await observed(await keystrokes(ongoing, stranger.token))).toEqual(
      forCompleted,
    );
    expect(
      await observed(await keystrokes(randomUUID(), stranger.token)),
    ).toEqual(forCompleted);
  });

  it("a malformed game id is GAME_NOT_FOUND, and an unauthenticated caller is UNAUTHORIZED before any read", async () => {
    const caller = await account();
    const malformed = await keystrokes("not-a-uuid", caller.token);
    expect(malformed.status).toBe(404);
    expect(((await malformed.json()) as { error: string }).error).toBe(
      "GAME_NOT_FOUND",
    );

    const { gameId } = await completedGame();
    const anonymous = await app.request(`/games/${gameId}/keystrokes`);
    expect(anonymous.status).toBe(401);
    expect(((await anonymous.json()) as { error: string }).error).toBe(
      "UNAUTHORIZED",
    );
  });
});

describe("GET /games/{id}/keystrokes carries typed letters and no solution value (ENDGAME.md section 7.4; INV-6)", () => {
  it("INV-6: every value is that keystroke's cell_events value, and a solution letter nobody typed is absent", async () => {
    const host = await account();
    const mate = await account();
    const { gameId, inviteCode } = await createGame(host.token);
    await join(gameId, mate.token, inviteCode);
    // Cell 3's solution is N, and nobody types it. The session stamps completion only on a
    // solved board; the fixture stamps it here regardless, which is the worst case for a
    // leak: a response that filled a square from the solution would have to show its N.
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await seedKeystroke(gameId, mate.id, 2, 3, "X", T(1));
    await seedKeystroke(gameId, host.id, 3, 1, "I", T(2));
    await seedKeystroke(gameId, mate.id, 4, 3, null, T(3));
    await seedKeystroke(gameId, mate.id, 5, 2, "O", T(4));
    await seedKeystroke(gameId, mate.id, 6, 3, "Q", T(5));
    await seedCompleted(gameId);

    const res = await keystrokes(gameId, host.token);
    expect(res.status).toBe(200);
    const text = await res.text();
    const log = JSON.parse(text) as PlayLog;

    const stored = await adminPool.query<{ value: string | null }>(
      `select value from cell_events where game_id = $1 order by seq`,
      [gameId],
    );
    const typed = stored.rows.map((r) => r.value);
    // Index for index, the stored value: nothing substituted, nothing filled in.
    expect(log.events.map((e) => e.value)).toEqual(typed);
    expect(typed).not.toContain("N");

    // An event has the six fields of section 7.1 and no other, so there is nowhere for a
    // solution value to ride.
    for (const event of log.events) {
      expect(Object.keys(event).sort()).toEqual([
        "atSeconds",
        "cell",
        "correct",
        "first",
        "userId",
        "value",
      ]);
    }
    expect(Object.keys(log).sort()).toEqual([
      "durationSeconds",
      "events",
      "rows",
    ]);

    // Every string in the whole response is a user id, a direction, or a typed value.
    const allowed = new Set<string>([host.id, mate.id, "across", "down"]);
    for (const value of typed) if (value !== null) allowed.add(value);
    for (const leaf of stringLeaves(log)) expect(allowed).toContain(leaf);

    // The untyped solution letter is nowhere in the bytes. The wrong letters stood there.
    expect(text).not.toContain('"N"');
    expect(
      log.events.filter((e) => e.cell === 3).map((e) => e.correct),
    ).toEqual([false, false, false]);
    // Cell 3 was never placed, so its two words were never finished and have no row.
    const finished = log.rows.flatMap((row) =>
      row.clues.map((clue) => `${clue.number}-${clue.direction}`),
    );
    expect(finished.sort()).toEqual(["1-across", "1-down"]);
  });
});

describe("the keystrokes read model is write-once (ENDGAME.md section 8; INV-4)", () => {
  it("INV-4: a completed game's letters are computed once, and a second read reuses them", async () => {
    const { gameId, host, mate } = await completedGame();

    const first = await gameKeystrokes(db, gameId);
    expect(first?.body).toEqual(referenceLog(host.id, mate.id));
    const second = await gameKeystrokes(db, gameId);
    expect(second?.body.events).toBe(first?.body.events);
    expect(second?.body.rows).toBe(first?.body.rows);

    // The route serves that same log.
    const res = await keystrokes(gameId, host.token);
    expect(await res.json()).toEqual(first?.body);
  });

  it("D34: once the reaction window has closed, the whole read is frozen, reactions included", async () => {
    const { gameId, host } = await completedGame();
    await seedReaction(gameId, host.id, 6, T(11), 2);
    const completedAt = await storedCompletedAt(gameId);
    const after = completedAt + 11 * 60_000;

    const first = await gameKeystrokes(db, gameId, after);
    expect(first?.body.reactions).toHaveLength(1);
    // A record that could not exist this late (the session stopped recording at ten minutes)
    // is not read: the frozen read never goes back to the table.
    await seedReaction(gameId, host.id, 6, T(12), 1);
    const second = await gameKeystrokes(db, gameId, after);
    expect(second).toBe(first);
  });

  it("an unknown game is null, and is not remembered", async () => {
    const gameId = randomUUID();
    expect(await gameKeystrokes(db, gameId)).toBeNull();
    expect(await gameKeystrokes(db, gameId)).toBeNull();
  });
});
