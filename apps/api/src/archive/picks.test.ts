/**
 * GET /games/{id}/picks: the moments a completed game's endgame stops on, each with the
 * sentences to say, and the room's titles, and no letter (design/post-game/ENDGAME.md sections
 * 5.9, 6, 7.2, 7.3 and 7.4; PROTOCOL.md section 12). Picker version 3: chosen on the first read
 * after completion, stored once in `game_picks` with the titles, and served from the stored row
 * ever after.
 *
 * Driven in-process through Hono's `app.request(...)`, like keystrokes.test.ts beside it: auth is
 * the in-memory fake, and the database is a throwaway Testcontainers Postgres with the committed
 * migrations applied. The app's connections run as the least-privilege `crossy_api` role, so the
 * route's reads are held to its real grants. A superuser connection stands in for the session
 * service, the single writer of `game_state` and `cell_events`.
 *
 * The picks and their sentences are pinned by vectors/endgame against `pickMoments` and
 * `picksBody` (packages/endgame). This suite covers what the route adds: the gate, which is the
 * analysis route's, the wire shape, that the response is those two functions over the stored
 * rows and nothing more, and that a room's picks are stored once and served as stored.
 *
 * No silent skips (repo rule): if Docker is unreachable the suite FAILS loudly.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { endPools, stopContainer } from "@crossy/db/testing";
import { applyMigrations } from "@crossy/db";
import { createFakeAuthProvider } from "@crossy/auth";
import type { FakeAuthProvider } from "@crossy/auth";
import {
  PERSONALITY_KEYS,
  PERSONALITY_KIND_KEYS,
  PICKER_NUMBERS,
  PICKER_VERSION,
  PERSONALITIES_VERSION,
  TITLES_VERSION,
  personalities,
  pickMoments,
  picksBody,
  titles,
} from "@crossy/endgame";
import type { Word } from "@crossy/endgame";
import type { SolveEvent } from "@crossy/engine";
import { buildApp } from "../app";
import { createDb } from "../db/client";
import type { Db } from "../db/client";
import type { ApiEnv } from "../context";
import { gamePicks } from "./picks";
import type { PicksView } from "./picks";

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
async function get(path: string, token: string): Promise<Response> {
  return app.request(path, { method: "GET", headers: bearer(token) });
}
const picks = (gameId: string, token: string): Promise<Response> =>
  get(`/games/${gameId}/picks`, token);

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

const T = (seconds: number): string =>
  new Date(
    Date.parse("2026-12-01T20:00:00.000Z") + seconds * 1000,
  ).toISOString();

/**
 * The reference game: host and mate, five keystrokes over 12.5 seconds, completed. Mate types a
 * wrong letter first, and it is the opening: the first letter, right or wrong (ruling 25). Host
 * places the first square, which is not; mate's last letter finishes the last two words together.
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
  await seedKeystroke(gameId, mate.id, 1, 1, "X", T(0));
  await seedKeystroke(gameId, host.id, 2, 0, "H", T(3.2));
  await seedKeystroke(gameId, mate.id, 3, 1, "I", T(5));
  await seedKeystroke(gameId, host.id, 4, 2, "O", T(6));
  await seedKeystroke(gameId, mate.id, 5, 3, "N", T(12.5));
  await seedCompleted(gameId);
  return { gameId, inviteCode, host, mate };
}

/**
 * What `completedGame` must yield, byte for byte, written out by hand from ENDGAME.md sections
 * 5.2, 5.4, 6.2, 6.4 and 7.2. The serialization golden: the key order, every typed value, and
 * nothing else.
 *
 * - The opening is mate's wrong X in square 1 at 0, in 1 Across: a beat (version 3), one
 *   sentence, opening.square, naming mate, which is also its short form. It is the clock's zero,
 *   so its lead-in starts at 0. The first word finished is not said (opening.word is retired).
 * - The finish is mate's N in square 3 at 12.5, finishing 3 Across and 2 Down together: a full
 *   moment, whose short form names who placed the last square. Its lead-in starts at 10.
 * - Nothing else: the grid of 4 squares has no ten to go, and a log of 5 keystrokes is all end
 *   zone (12 keystrokes), where only the finish opens. Version 3 is ENDGAME.md section 5.8.
 * - The titles (section 5.9): none. A grid of 4 squares is under the 20 a room needs to earn
 *   one (vectors/endgame/titles/kinds.json), so the reveal is empty, and the body still carries
 *   it.
 * - The personalities (PERSONALITIES.md): host and mate each placed two squares in one sitting, so
 *   each is a cameo, in the order of their first squares, each first square in 1 Across.
 */
function referenceBody(hostId: string, mateId: string): string {
  const across1 = `{"clue":{"number":1,"direction":"across"}}`;
  const across3 = `{"clue":{"number":3,"direction":"across"}}`;
  const down2 = `{"clue":{"number":2,"direction":"down"}}`;
  const cameo = (userId: string): string =>
    `{"userId":"${userId}","kind":"cameo","name":{"key":"cameo.name","args":{}},` +
    `"line":{"key":"cameo.line","args":{"count":{"count":2},"amount":{"numeral":2},"clue":${across1}}}}`;
  return (
    `{"pickerVersion":3,"picks":[` +
    `{"slot":"opening","kind":"first-letter","tier":"beat","atSeconds":0,"playFromSeconds":0,` +
    `"cells":[1],"sentences":[` +
    `{"key":"opening.square","args":{"user":{"user":"${mateId}"},"clue":${across1}}}` +
    `],"short":` +
    `{"key":"opening.square","args":{"user":{"user":"${mateId}"},"clue":${across1}}}` +
    `},` +
    `{"slot":"finish","kind":"last-square","tier":"full","atSeconds":12.5,"playFromSeconds":10,` +
    `"cells":[3],"sentences":[` +
    `{"key":"finish.two","args":{"user":{"user":"${mateId}"},"time":{"time":12.5},` +
    `"first":${across3},"second":${down2}}}` +
    `],"short":{"key":"finish.beat","args":{"user":{"user":"${mateId}"}}}}` +
    `],"titles":{"reveal":[]},"personalities":[${cameo(hostId)},${cameo(mateId)}]}`
  );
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

/** Every object key anywhere in a JSON value. */
function keysIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysIn);
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => [k, ...keysIn(v)]);
  }
  return [];
}

// The contract every device's catalog is held to (ENDGAME.md section 6.5).
const here = dirname(fileURLToPath(import.meta.url));
const keyList = JSON.parse(
  readFileSync(
    resolve(here, "../../../../vectors/endgame/sentence-keys.json"),
    "utf8",
  ),
) as { keys: { key: string; args: Record<string, string> }[] };
const listed = new Map(keyList.keys.map((k) => [k.key, k.args]));
const titleKeyList = JSON.parse(
  readFileSync(
    resolve(here, "../../../../vectors/endgame/titles/keys.json"),
    "utf8",
  ),
) as {
  kinds: Record<string, { name: string; lines: string[] }>;
  keys: { key: string; args: Record<string, string> }[];
};
const titleKeys = new Map(titleKeyList.keys.map((k) => [k.key, k.args]));

const SLOTS = [
  "opening",
  "everyone",
  "stall",
  "holdout",
  "clash",
  "run",
  "hands",
  "double",
  "long",
  "halfway",
  "togo",
  "decision",
  "break",
  "finish",
];

/**
 * Hold a parsed response to the wire of ENDGAME.md sections 6.2 and 7.2: exactly these fields,
 * every sentence a listed key with exactly its arguments, every value an object with one member
 * named for its type and holding that type. `people` are the ids a `user` value may be.
 */
function expectTypedBody(body: unknown, people: readonly string[]): void {
  const view = body as PicksView;
  expect(Object.keys(view).sort()).toEqual([
    ...(view.personalities === undefined ? [] : ["personalities"]),
    "pickerVersion",
    "picks",
    ...(view.titles === undefined ? [] : ["titles"]),
  ]);
  for (const said of view.personalities ?? []) {
    expect(people).toContain(said.userId);
    for (const { key, args } of [said.name, said.line]) {
      const types = PERSONALITY_KEYS.find((k) => k.key === key)?.args;
      expect(Object.keys(args).sort(), key).toEqual(
        Object.keys(types ?? {}).sort(),
      );
      for (const [name, value] of Object.entries(args)) {
        expect(Object.keys(value), `${key}.${name}`).toEqual([types![name]]);
        expectValue(types![name]!, Object.values(value)[0] as unknown, people);
      }
    }
  }
  if (view.titles !== undefined) expectTypedTitles(view.titles, people);
  expect(Number.isInteger(view.pickerVersion)).toBe(true);
  for (const pick of view.picks) {
    expect(Object.keys(pick).sort()).toEqual([
      "atSeconds",
      "cells",
      "kind",
      "playFromSeconds",
      "sentences",
      "short",
      "slot",
      "tier",
    ]);
    expect(SLOTS).toContain(pick.slot);
    expect(["full", "beat"]).toContain(pick.tier);
    expect(typeof pick.kind).toBe("string");
    expect(Number.isFinite(pick.atSeconds)).toBe(true);
    expect(pick.playFromSeconds).toBeGreaterThanOrEqual(0);
    expect(pick.playFromSeconds).toBeLessThanOrEqual(pick.atSeconds);
    expect(pick.cells.every((cell) => Number.isInteger(cell))).toBe(true);
    expect(pick.sentences.length).toBeGreaterThan(0);
    for (const sentence of [...pick.sentences, pick.short]) {
      expect(Object.keys(sentence).sort()).toEqual(["args", "key"]);
      const args = listed.get(sentence.key);
      expect(args, sentence.key).toBeDefined();
      expect(Object.keys(sentence.args).sort()).toEqual(
        Object.keys(args!).sort(),
      );
      for (const [name, value] of Object.entries(sentence.args)) {
        expect(Object.keys(value), `${sentence.key}.${name}`).toEqual([
          args![name],
        ]);
        expectValue(args![name]!, Object.values(value)[0] as unknown, people);
      }
    }
  }
}

/** One typed value, held to its type (ENDGAME.md section 6.2, and a numeral for titles). */
function expectValue(
  type: string,
  inner: unknown,
  people: readonly string[],
): void {
  switch (type) {
    case "user":
      expect(people).toContain(inner);
      break;
    case "clue": {
      const clue = inner as { number: number; direction: string };
      expect(Object.keys(clue).sort()).toEqual(["direction", "number"]);
      expect(Number.isInteger(clue.number)).toBe(true);
      expect(["across", "down"]).toContain(clue.direction);
      break;
    }
    case "duration":
    case "time":
      expect(typeof inner).toBe("number");
      expect(inner as number).toBeGreaterThanOrEqual(0);
      break;
    case "count":
    case "number":
    case "numeral":
      expect(Number.isInteger(inner)).toBe(true);
      expect(inner as number).toBeGreaterThanOrEqual(0);
      break;
    default:
      throw new Error(`unknown value type ${type}`);
  }
}

/**
 * Hold the titles to the wire of ENDGAME.md section 5.9: the reveal, exactly these fields, each
 * title its kind's name and one of its kind's lines, a listed title key with exactly its
 * arguments and their types.
 */
function expectTypedTitles(
  titlesView: NonNullable<PicksView["titles"]>,
  people: readonly string[],
): void {
  expect(Object.keys(titlesView)).toEqual(["reveal"]);
  const lines: { key: string; args: Record<string, unknown> }[] = [];
  for (const t of titlesView.reveal) {
    expect(Object.keys(t).sort()).toEqual([
      "atSeconds",
      "cells",
      "kind",
      "line",
      "name",
      "userIds",
    ]);
    for (const u of t.userIds) expect(people).toContain(u);
    const kind = titleKeyList.kinds[t.kind];
    expect(kind, t.kind).toBeDefined();
    expect(t.name.key).toBe(kind!.name);
    expect(kind!.lines).toContain(t.line.key);
    lines.push(t.name, t.line);
  }
  for (const l of lines) {
    expect(Object.keys(l).sort()).toEqual(["args", "key"]);
    const args = titleKeys.get(l.key);
    expect(args, l.key).toBeDefined();
    expect(Object.keys(l.args).sort()).toEqual(Object.keys(args!).sort());
    for (const [name, value] of Object.entries(l.args)) {
      expect(Object.keys(value as object), `${l.key}.${name}`).toEqual([
        args![name],
      ]);
      expectValue(args![name]!, Object.values(value as object)[0], people);
    }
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
  auth = await createFakeAuthProvider();
  db = createDb(apiPool);
  app = buildApp({ db, authPort: auth, sessionWsBase: SESSION_WS_BASE });
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await endPools(apiPool, adminPool);
  await stopContainer(container);
}, 60_000);

describe("GET /games/{id}/picks serves picker version 3 (ENDGAME.md sections 5, 6, 7.2; PROTOCOL.md section 12)", () => {
  it("a member gets picker version 3 and the picks, each with its tier, its sentences and its short form as keys and typed values", async () => {
    const { gameId, host, mate } = await completedGame();

    const res = await picks(gameId, host.token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as PicksView;
    expect(body).toEqual(JSON.parse(referenceBody(host.id, mate.id)));
    expect(body.pickerVersion).toBe(PICKER_VERSION);
    expect(body.picks.map((p) => p.slot)).toEqual(["opening", "finish"]);
    // Every member reads the same picks: sentences name people by id, the viewer like anyone.
    expect(await (await picks(gameId, mate.token)).json()).toEqual(body);
  });

  it("the serialization golden: the response is these bytes, held to the typed values of section 6.2", async () => {
    const { gameId, host, mate } = await completedGame();

    const res = await picks(gameId, mate.token);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^application\/json/);
    const text = await res.text();
    // Byte for byte: the same fields in the same order, no fact of the stored pick, no number
    // rounded, no value formatted.
    expect(text).toBe(referenceBody(host.id, mate.id));
    expectTypedBody(JSON.parse(text), [host.id, mate.id]);
  });

  it("is served with a private cache policy that revalidates, so the gate runs on every read", async () => {
    const { gameId, host } = await completedGame();
    const res = await picks(gameId, host.token);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
  });

  it("the response is pickMoments and picksBody over the stored rows and the snapshot, and nothing of the route's own", async () => {
    const host = await account();
    const mate = await account();
    const { gameId, inviteCode } = await createGame(host.token);
    await join(gameId, mate.token, inviteCode);
    // A log with the shapes the picks have rules for: an erasure before the first letter; a
    // word finished, broken and restored; mate writing over two of host's squares in one go; a
    // second sitting (the 40-minute gap collapses to zero, D29), which is a break; and a last
    // keystroke that restores a square, so the finish is the plain one. Rows are appended out of
    // seq order, since nothing promises the table's physical order.
    await seedKeystroke(gameId, mate.id, 1, 3, null, T(0));
    await seedKeystroke(gameId, host.id, 2, 0, "H", T(2));
    await seedKeystroke(gameId, mate.id, 4, 1, "Z", T(9));
    await seedKeystroke(gameId, host.id, 3, 1, "I", T(5));
    await seedKeystroke(gameId, mate.id, 5, 1, "I", T(11));
    await seedKeystroke(gameId, host.id, 6, 2, "O", T(8 + 40 * 60));
    await seedKeystroke(gameId, mate.id, 7, 3, "N", T(12 + 40 * 60));
    await seedKeystroke(gameId, mate.id, 8, 0, "Q", T(15 + 40 * 60));
    await seedKeystroke(gameId, host.id, 9, 0, "H", T(20.25 + 40 * 60));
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
    const structured = pickMoments(
      events,
      solution,
      words,
      [],
      [],
      PICKER_NUMBERS,
    );
    const inputs = {
      events,
      solution,
      words,
      checks: [],
      votes: [],
      members: [host.id, mate.id],
      grid: { rows: 2, cols: 2 },
    };
    const expected = picksBody({
      pickerVersion: PICKER_VERSION,
      windowSeconds: PICKER_NUMBERS.windowSeconds,
      picks: structured,
      titles: titles(inputs),
      personalities: personalities(inputs),
    });
    // The fixture is doing its job: the opening is host's H at 2, the first letter, after
    // mate's erasure at the clock's zero, and the last keystroke finished no word. Mate's two
    // keystrokes over host's squares and the seam are candidates, but a log of 9 keystrokes is
    // all end zone under version 3 (12 keystrokes), so only the fixed picks open.
    expect(structured.map((p) => p.kind)).toEqual([
      "first-letter",
      "last-square",
    ]);
    expect(
      expected.picks.flatMap((p) => p.sentences.map((s) => s.key)),
    ).toEqual(["opening.square", "finish.plain"]);
    expect(expected.picks[0]!.atSeconds).toBe(2);

    const res = await picks(gameId, mate.token);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual(expected);
    // Byte for byte: the same keys in the same order, no field added, renamed or rounded.
    expect(text).toBe(JSON.stringify(expected));
    expectTypedBody(JSON.parse(text), [host.id, mate.id]);
  });

  it("a completed game with no stored keystroke answers an empty list, not an error", async () => {
    const host = await account();
    const { gameId } = await createGame(host.token);
    // The session stamps completion only on a solved board. The fixture stamps it on an empty
    // log to show the route has no pick it must serve.
    await seedCompleted(gameId);

    const res = await picks(gameId, host.token);
    expect(res.status).toBe(200);
    // Nothing was placed, so nothing earned a title and nobody has a personality.
    expect(await res.text()).toBe(
      `{"pickerVersion":${PICKER_VERSION},"picks":[],"titles":{"reveal":[]},"personalities":[]}`,
    );
  });
});

describe("GET /games/{id}/picks gates: members, completed games only (ENDGAME.md sections 7.3, 7.4; INV-6)", () => {
  it("INV-6: an ongoing game is GAME_NOT_FOUND and serves no pick", async () => {
    const host = await account();
    const { gameId } = await createGame(host.token);
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await adminPool.query(
      `insert into game_state (game_id, status) values ($1, 'ongoing')`,
      [gameId],
    );

    const res = await picks(gameId, host.token);
    expect(res.status).toBe(404);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body["error"]).toBe("GAME_NOT_FOUND");
    expect(Object.keys(body).sort()).toEqual(["error", "message"]);
  });

  it("INV-6: an abandoned game is GAME_NOT_FOUND and serves no pick", async () => {
    const host = await account();
    const { gameId } = await createGame(host.token);
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await adminPool.query(
      `insert into game_state (game_id, status, abandoned_at) values ($1, 'abandoned', now())`,
      [gameId],
    );

    const res = await picks(gameId, host.token);
    expect(res.status).toBe(404);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body["error"]).toBe("GAME_NOT_FOUND");
    expect(Object.keys(body).sort()).toEqual(["error", "message"]);
  });

  it("INV-6: a game never played (no game_state row) is GAME_NOT_FOUND", async () => {
    const host = await account();
    const { gameId } = await createGame(host.token);

    const res = await picks(gameId, host.token);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toBe(
      "GAME_NOT_FOUND",
    );
  });

  it("INV-6: a non-member is NOT_PARTICIPANT", async () => {
    const { gameId } = await completedGame();
    const stranger = await account();

    const res = await picks(gameId, stranger.token);
    expect(res.status).toBe(403);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body["error"]).toBe("NOT_PARTICIPANT");
    expect(Object.keys(body).sort()).toEqual(["error", "message"]);
  });

  it("a member who joined after completion does get the picks, and still not the keystrokes", async () => {
    const { gameId, inviteCode, host } = await completedGame();
    const later = await account();
    // The invite code still seats a member after the game is done.
    await join(gameId, later.token, inviteCode);
    const { rows } = await adminPool.query<{ after: boolean }>(
      `select m.joined_at > s.completed_at as after
         from memberships m join game_state s on s.game_id = m.game_id
        where m.game_id = $1 and m.user_id = $2`,
      [gameId, later.id],
    );
    expect(rows[0]!.after).toBe(true);

    // Picks are letter-free and gated like the analysis bundle: any member (section 7.3).
    const forLater = await picks(gameId, later.token);
    expect(forLater.status).toBe(200);
    const text = await forLater.text();
    expect(text).toBe(await (await picks(gameId, host.token)).text());
    // Titles are for the people who were there: a later joiner is named by none.
    const body = JSON.parse(text) as PicksView;
    expect(JSON.stringify(body.titles)).not.toContain(later.id);
    // They read what everyone was like, and are not in it: they placed nothing.
    expect(body.personalities).toHaveLength(2);
    expect(JSON.stringify(body.personalities)).not.toContain(later.id);
    // The letters stay with the people who were there.
    const letters = await get(`/games/${gameId}/keystrokes`, later.token);
    expect(letters.status).toBe(403);
  });

  it("any role qualifies: a guest seated as a spectator gets the picks", async () => {
    const host = await account();
    const guest = await auth.mintAnonymous({ sub: randomUUID() });
    const { gameId, inviteCode } = await createGame(host.token);
    await join(gameId, guest, inviteCode);
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await seedCompleted(gameId);

    const res = await picks(gameId, guest);
    expect(res.status).toBe(200);
    expect(((await res.json()) as PicksView).picks).toHaveLength(2);
  });

  it("INV-6: a member who was kicked has no seat and is NOT_PARTICIPANT", async () => {
    const { gameId, host, mate } = await completedGame();
    expect((await picks(gameId, mate.token)).status).toBe(200);

    const kick = await app.request(`/games/${gameId}/members/${mate.id}`, {
      method: "DELETE",
      headers: bearer(host.token),
    });
    expect(kick.status).toBe(200);

    // The write-once cache sits behind the gate, never in front of it.
    const res = await picks(gameId, mate.token);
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

    const forCompleted = await observed(await picks(completed, stranger.token));
    expect(forCompleted.status).toBe(403);
    expect(await observed(await picks(ongoing, stranger.token))).toEqual(
      forCompleted,
    );
    expect(await observed(await picks(randomUUID(), stranger.token))).toEqual(
      forCompleted,
    );
  });

  it("a malformed game id is GAME_NOT_FOUND, and an unauthenticated caller is UNAUTHORIZED before any read", async () => {
    const caller = await account();
    const malformed = await picks("not-a-uuid", caller.token);
    expect(malformed.status).toBe(404);
    expect(((await malformed.json()) as { error: string }).error).toBe(
      "GAME_NOT_FOUND",
    );

    const { gameId } = await completedGame();
    const anonymous = await app.request(`/games/${gameId}/picks`);
    expect(anonymous.status).toBe(401);
    expect(((await anonymous.json()) as { error: string }).error).toBe(
      "UNAUTHORIZED",
    );
  });

  it("the gate is the analysis route's, exactly: every caller gets the same status and error from both", async () => {
    const { gameId: completed, inviteCode, host } = await completedGame();
    const later = await account();
    await join(completed, later.token, inviteCode);
    const stranger = await account();
    // One host per game: a second ingest of the same puzzle by one owner is a 200, not a 201.
    const solving = await account();
    const { gameId: ongoing } = await createGame(solving.token);
    await adminPool.query(
      `insert into game_state (game_id, status) values ($1, 'ongoing')`,
      [ongoing],
    );
    const quitter = await account();
    const { gameId: abandoned } = await createGame(quitter.token);
    await adminPool.query(
      `insert into game_state (game_id, status, abandoned_at) values ($1, 'abandoned', now())`,
      [abandoned],
    );
    const waiting = await account();
    const { gameId: unplayed } = await createGame(waiting.token);

    const callers: [string, string, string, number][] = [
      ["a member at completion", completed, host.token, 200],
      ["a member who joined after completion", completed, later.token, 200],
      ["a non-member", completed, stranger.token, 403],
      ["a member of an ongoing game", ongoing, solving.token, 404],
      ["a non-member of an ongoing game", ongoing, stranger.token, 403],
      ["a member of an abandoned game", abandoned, quitter.token, 404],
      ["a member of a game never played", unplayed, waiting.token, 404],
      ["anyone, for no game at all", randomUUID(), stranger.token, 403],
      ["anyone, for a malformed id", "not-a-uuid", stranger.token, 404],
    ];
    for (const [who, gameId, token, status] of callers) {
      const fromPicks = await picks(gameId, token);
      const fromAnalysis = await get(`/games/${gameId}/analysis`, token);
      expect(fromPicks.status, who).toBe(status);
      expect(fromAnalysis.status, who).toBe(status);
      if (status !== 200) {
        // The refusal is the same bytes: code and message.
        expect(await fromPicks.text(), who).toBe(await fromAnalysis.text());
      }
    }
  });
});

describe("GET /games/{id}/picks carries no letter (ENDGAME.md section 7.4; INV-6)", () => {
  it("INV-6: no typed letter and no solution letter is anywhere in the response", async () => {
    const host = await account();
    const mate = await account();
    const { gameId, inviteCode } = await createGame(host.token);
    await join(gameId, mate.token, inviteCode);
    // Wrong letters, a rebus-length wrong string and an erasure are typed along the way. Every
    // one is a `cell_events` value the keystrokes route would serve, and none may ride here.
    await seedKeystroke(gameId, mate.id, 1, 0, "Q", T(0));
    await seedKeystroke(gameId, mate.id, 2, 0, "ZEBRA", T(1));
    await seedKeystroke(gameId, mate.id, 3, 0, null, T(2));
    await seedKeystroke(gameId, host.id, 4, 0, "H", T(3));
    await seedKeystroke(gameId, host.id, 5, 1, "I", T(4));
    await seedKeystroke(gameId, mate.id, 6, 2, "O", T(5));
    await seedKeystroke(gameId, mate.id, 7, 3, "N", T(6));
    await seedCompleted(gameId);

    const res = await picks(gameId, host.token);
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text) as PicksView;
    expect(body.picks).toHaveLength(2);

    // Every string in the whole response is a user id, a direction, a slot, a kind or a
    // listed sentence key. A letter would be none of these.
    const allowed = new Set<string>([
      host.id,
      mate.id,
      "across",
      "down",
      ...SLOTS,
      "first-letter",
      "last-square",
      "full",
      "beat",
      ...listed.keys(),
      ...Object.keys(titleKeyList.kinds),
      ...titleKeys.keys(),
      ...Object.keys(PERSONALITY_KIND_KEYS),
      ...PERSONALITY_KEYS.map((k) => k.key),
    ]);
    for (const leaf of stringLeaves(body)) expect(allowed).toContain(leaf);

    // Nothing typed and nothing from the solution is in the bytes as a value.
    const stored = await adminPool.query<{ value: string | null }>(
      `select value from cell_events where game_id = $1`,
      [gameId],
    );
    const typed = stored.rows.flatMap((r) => (r.value === null ? [] : r.value));
    expect(typed).toContain("ZEBRA");
    for (const letter of new Set([...typed, ...FIXTURE.grid])) {
      expect(text).not.toContain(`"${letter}"`);
    }
    // And the response has no field a letter could ride in: none of the play log's.
    const keys = new Set(keysIn(body));
    for (const field of ["value", "events", "rows", "correct"]) {
      expect(keys.has(field), field).toBe(false);
    }
    expectTypedBody(body, [host.id, mate.id]);
  });

  it("INV-6: no fact of the structured pick travels: the wire carries what to say, already chosen", async () => {
    const { gameId, host } = await completedGame();
    const body = (await (await picks(gameId, host.token)).json()) as PicksView;
    const keys = new Set(keysIn(body.picks));
    // The structured pick's facts stay on the server: the wire carries what to say, already
    // chosen, so a device has nothing to choose words from.
    for (const fact of ["userId", "fromSeconds", "firstWord", "finished"]) {
      expect(keys.has(fact), fact).toBe(false);
    }
    // A personality is a person, a kind and its two keys, and nothing it was chosen from.
    for (const said of body.personalities ?? [])
      expect(Object.keys(said)).toEqual(["userId", "kind", "name", "line"]);
    // A title names its people by design, so it carries `userIds`; its facts stay here too.
    const titled = new Set(keysIn(body.titles));
    for (const fact of [
      "facts",
      "measure",
      "solo",
      "quietSeconds",
      "huntSeconds",
      "fullSeconds",
      "spanSeconds",
      "gapSeconds",
      "backSeconds",
      "followed",
      "marked",
      "quiet",
      "unit",
    ]) {
      expect(titled.has(fact), fact).toBe(false);
    }
  });
});

describe("a room's picks are stored once and served as stored (ENDGAME.md section 8; ruling 9; INV-7)", () => {
  /** The stored row, read back by the superuser. */
  async function storedRow(gameId: string): Promise<
    {
      picker_version: number;
      picks: {
        windowSeconds: number;
        picks: unknown[];
        titlesVersion?: number;
        titles?: unknown;
        personalitiesVersion?: number;
        personalities?: unknown[];
      };
    }[]
  > {
    const { rows } = await adminPool.query<{
      picker_version: number;
      picks: {
        windowSeconds: number;
        picks: unknown[];
        titlesVersion?: number;
        titles?: unknown;
        personalitiesVersion?: number;
        personalities?: unknown[];
      };
    }>(`select picker_version, picks from game_picks where game_id = $1`, [
      gameId,
    ]);
    return rows;
  }

  it("the first read stores the room's structured picks with the version and the window; nothing before it", async () => {
    const { gameId, host, mate } = await completedGame();
    expect(await storedRow(gameId)).toEqual([]);

    const first = await gamePicks(db, gameId);
    expect(JSON.stringify(first)).toBe(referenceBody(host.id, mate.id));
    const rows = await storedRow(gameId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.picker_version).toBe(PICKER_VERSION);
    expect(rows[0]!.picks.windowSeconds).toBe(PICKER_NUMBERS.windowSeconds);
    // Structured picks, not sentences: wording is derived on read.
    const kinds = rows[0]!.picks.picks.map((p) => (p as { kind: string }).kind);
    expect(kinds).toEqual(["first-letter", "last-square"]);
    expect(JSON.stringify(rows[0]!.picks)).not.toContain("sentences");
    // The titles beside them, structured too, with the version of their rule.
    expect(rows[0]!.picks.titlesVersion).toBe(TITLES_VERSION);
    expect(rows[0]!.picks.titles).toEqual({ solo: false, reveal: [] });

    // The route serves that same answer, and a second read stores nothing more.
    const res = await picks(gameId, host.token);
    expect(await res.text()).toBe(referenceBody(host.id, mate.id));
    expect(await storedRow(gameId)).toHaveLength(1);
  });

  it("a later read serves the stored row and never re-picks: its version, its window, its picks", async () => {
    const { gameId, mate } = await completedGame();
    await gamePicks(db, gameId);
    // Stand in for a room stored by another version of the rule, with another window and only
    // its finish. The read serves exactly that.
    const [row] = await storedRow(gameId);
    const finish = row!.picks.picks[1];
    await adminPool.query(
      `update game_picks set picker_version = 7, picks = $2 where game_id = $1`,
      [gameId, JSON.stringify({ windowSeconds: 45, picks: [finish] })],
    );

    const res = await picks(gameId, mate.token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as PicksView;
    expect(body.pickerVersion).toBe(7);
    // A row stored before titles has none, and its body no `titles` field: a stored row is final.
    // Personalities are the one thing a read adds to a row from before them.
    expect(Object.keys(body)).toEqual([
      "pickerVersion",
      "picks",
      "personalities",
    ]);
    expect(body.picks.map((p) => p.kind)).toEqual(["last-square"]);
    expect(body.picks[0]!.sentences[0]!.args["user"]).toEqual({
      user: mate.id,
    });
  });

  it("titles stored under another version of their rule are not read: the row is served without them", async () => {
    const { gameId, host } = await completedGame();
    await gamePicks(db, gameId);
    const [row] = await storedRow(gameId);
    await adminPool.query(
      `update game_picks set picks = $2 where game_id = $1`,
      [
        gameId,
        JSON.stringify({ ...row!.picks, titlesVersion: TITLES_VERSION + 1 }),
      ],
    );

    const body = (await (await picks(gameId, host.token)).json()) as PicksView;
    expect(Object.keys(body)).toEqual([
      "pickerVersion",
      "picks",
      "personalities",
    ]);
  });

  it("the first read keeps everyone's personality, structured, with the version of the rules", async () => {
    const { gameId, host, mate } = await completedGame();
    await gamePicks(db, gameId);
    const facts = { count: 2, clue: { number: 1, direction: "across" } };
    const [row] = await storedRow(gameId);
    expect(row!.picks.personalitiesVersion).toBe(PERSONALITIES_VERSION);
    expect(row!.picks.personalities).toEqual([
      { userId: host.id, kind: "cameo", facts },
      { userId: mate.id, kind: "cameo", facts },
    ]);
  });

  it("a room stored before personalities is given them once, and nothing else in its row changes", async () => {
    const { gameId, host, mate } = await completedGame();
    await gamePicks(db, gameId);
    const [row] = await storedRow(gameId);
    const {
      personalities: kept,
      personalitiesVersion: version,
      ...before
    } = row!.picks;
    await adminPool.query(
      `update game_picks set picker_version = 2, picks = $2, computed_at = '2026-01-02T03:04:05Z'
         where game_id = $1`,
      [gameId, JSON.stringify(before)],
    );

    // Two first reads at once keep one answer.
    const [a, b] = await Promise.all([
      picks(gameId, host.token),
      picks(gameId, mate.token),
    ]);
    const body = (await a.json()) as PicksView;
    expect(await b.json()).toEqual(body);
    expect(body.personalities?.map((p) => p.userId)).toEqual([
      host.id,
      mate.id,
    ]);

    const { rows } = await adminPool.query<{
      picker_version: number;
      picks: unknown;
      computed_at: Date;
    }>(`select * from game_picks where game_id = $1`, [gameId]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.picker_version).toBe(2);
    expect(rows[0]!.computed_at.toISOString()).toBe("2026-01-02T03:04:05.000Z");
    expect(rows[0]!.picks).toEqual({
      ...before,
      personalities: kept,
      personalitiesVersion: version,
    });
  });

  it("personalities once kept are never chosen again: an older version's are served as they are", async () => {
    const { gameId, host, mate } = await completedGame();
    await gamePicks(db, gameId);
    const [row] = await storedRow(gameId);
    const older = [
      { userId: mate.id, kind: "workhorse", facts: { count: 40 } },
      { userId: host.id, kind: "steady-hand", facts: { count: 12 } },
    ];
    const store = (version: number): Promise<unknown> =>
      adminPool.query(`update game_picks set picks = $2 where game_id = $1`, [
        gameId,
        JSON.stringify({
          ...row!.picks,
          personalitiesVersion: version,
          personalities: older,
        }),
      ]);
    const read = async (): Promise<PicksView> =>
      (await (await picks(gameId, host.token)).json()) as PicksView;

    await store(PERSONALITIES_VERSION - 1);
    expect((await read()).personalities?.map((p) => p.kind)).toEqual([
      "workhorse",
      "steady-hand",
    ]);

    // A newer build's are its own to say: not sent, and not written over.
    await store(PERSONALITIES_VERSION + 1);
    expect((await read()).personalities).toBeUndefined();
    expect((await storedRow(gameId))[0]!.picks.personalities).toEqual(older);
  });

  it("a room stored by version 1 keeps its first-placement opening, and its first word is no longer said (ruling 25)", async () => {
    const { gameId, host } = await completedGame();
    await gamePicks(db, gameId);
    // Stand in for a row version 1 stored: its opening is the first placement, host's H in
    // square 0 at 3.2, kind first-square, with the first word as a stored fact.
    const [row] = await storedRow(gameId);
    const across1 = { number: 1, direction: "across" };
    const opening = {
      slot: "opening",
      kind: "first-square",
      atSeconds: 3.2,
      fromSeconds: 3.2,
      playFromSeconds: 0.7,
      cells: [0],
      userId: host.id,
      clue: across1,
      firstWord: { clue: across1, atSeconds: 5 },
    };
    await adminPool.query(
      `update game_picks set picker_version = 1, picks = $2 where game_id = $1`,
      [
        gameId,
        JSON.stringify({
          windowSeconds: 60,
          picks: [opening, row!.picks.picks[1]],
        }),
      ],
    );

    const body = (await (await picks(gameId, host.token)).json()) as PicksView;
    expect(body.pickerVersion).toBe(1);
    // Not re-picked: the stored opening, where version 1 put it.
    // Stored before version 3: full, and its short form is its first sentence.
    const said = {
      key: "opening.square",
      args: { user: { user: host.id }, clue: { clue: across1 } },
    };
    expect(body.picks[0]).toEqual({
      slot: "opening",
      kind: "first-square",
      tier: "full",
      atSeconds: 3.2,
      playFromSeconds: 0.7,
      cells: [0],
      sentences: [said],
      short: said,
    });
  });

  it("two first reads at once store one row and serve the same picks", async () => {
    const { gameId, host, mate } = await completedGame();
    const [a, b] = await Promise.all([
      picks(gameId, host.token),
      picks(gameId, mate.token),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await a.text()).toBe(await b.text());
    expect(await storedRow(gameId)).toHaveLength(1);
  });

  it("INV-6: nothing is stored for a game that is not completed", async () => {
    const host = await account();
    const { gameId } = await createGame(host.token);
    await seedKeystroke(gameId, host.id, 1, 0, "H", T(0));
    await adminPool.query(
      `insert into game_state (game_id, status) values ($1, 'ongoing')`,
      [gameId],
    );
    expect((await picks(gameId, host.token)).status).toBe(404);
    expect(await storedRow(gameId)).toEqual([]);
  });

  it("the decision slot reads the room's checks and votes under the API's grants (migration 0015)", async () => {
    const host = await account();
    const mate = await account();
    const { gameId, inviteCode } = await createGame(host.token);
    await join(gameId, mate.token, inviteCode);
    // Mate types two wrong letters; host calls a vote, mate approves, it passes, and the check
    // that follows marks both squares. Keystrokes, vote rows and the check share one seq. Mate's
    // typing and erasing before it, and host's after it, give the log the length version 3
    // needs for a full moment in the middle: the check lands on keystroke 22 of 62, clear of the
    // opening (SPACING, 16), of the finish (twice that) and of the end zone (the last 21).
    let seq = 0;
    await seedKeystroke(gameId, host.id, ++seq, 0, "H", T(0));
    for (let k = 0; k < 20; k++) {
      await seedKeystroke(
        gameId,
        mate.id,
        ++seq,
        1,
        k % 2 === 0 ? "X" : null,
        T(1 + k * 0.5),
      );
    }
    await seedKeystroke(gameId, mate.id, ++seq, 1, "X", T(11));
    await seedKeystroke(gameId, mate.id, ++seq, 2, "Y", T(11.5));
    const opened = seq + 1;
    const vote = async (
      kind: string,
      userId: string | null,
      approve: boolean | null,
      electorate: string[] | null,
      outcome: string | null,
      at: number,
    ): Promise<void> => {
      await adminPool.query(
        `insert into check_vote_events (game_id, seq, kind, user_id, approve, vote_seq, electorate, outcome, at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz)`,
        [
          gameId,
          ++seq,
          kind,
          userId,
          approve,
          opened,
          electorate === null ? null : JSON.stringify(electorate),
          outcome,
          T(at),
        ],
      );
    };
    await vote("opened", host.id, null, [host.id, mate.id].sort(), null, 12);
    await vote("cast", mate.id, true, null, null, 12.2);
    await vote("closed", null, null, null, "passed", 12.5);
    await adminPool.query(
      `insert into check_events (game_id, seq, user_id, at) values ($1, $2, $3, $4::timestamptz)`,
      [gameId, ++seq, host.id, T(12.5)],
    );
    await seedKeystroke(gameId, mate.id, ++seq, 1, "I", T(20));
    await seedKeystroke(gameId, host.id, ++seq, 2, "O", T(25));
    for (let k = 0; k < 36; k++) {
      await seedKeystroke(
        gameId,
        host.id,
        ++seq,
        3,
        k % 2 === 0 ? "Z" : null,
        T(26 + k * 0.5),
      );
    }
    await seedKeystroke(gameId, host.id, ++seq, 3, "N", T(45));
    await seedCompleted(gameId);

    const res = await picks(gameId, mate.token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as PicksView;
    const decision = body.picks.find((p) => p.slot === "decision");
    expect(decision).toBeDefined();
    expect(decision!.kind).toBe("check");
    expect(decision!.tier).toBe("full");
    expect(decision!.atSeconds).toBe(12.5);
    expect(decision!.cells).toEqual([1, 2]);
    expect(decision!.sentences).toEqual([
      { key: "check.markedSquares", args: { count: { count: 2 } } },
      {
        key: "check.rightLater",
        args: { count: { count: 2 }, span: { duration: 12.5 } },
      },
      // The passing vote had two electors, so the check names who called it.
      { key: "check.calledIt", args: { user: { user: host.id } } },
    ]);
    expectTypedBody(body, [host.id, mate.id]);
  });

  it("an unknown game is null, and nothing is stored", async () => {
    const gameId = randomUUID();
    expect(await gamePicks(db, gameId)).toBeNull();
    expect(await storedRow(gameId)).toEqual([]);
  });
});
