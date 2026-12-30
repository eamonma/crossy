/**
 * The public completion share surface (design/post-game/SHARE.md wave S2; PROTOCOL.md §12).
 *
 * Driven in-process through Hono's `app.request(...)`, like api.test.ts: the auth is the in-memory
 * fake, and the database is a throwaway Testcontainers Postgres with the committed migrations
 * applied. The app's own connections run under the least-privilege `crossy_api` role, so the
 * share_tokens grants are exercised for real (INV-7): the API is the single writer of the table it
 * mints into. A superuser connection seeds the completed game (standing in for the session, the
 * single writer of game_state and cell_events).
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
import { Copy } from "@crossy/copy/server";
import { SLOT_COUNT, assignRoomSlots, preferredSlot } from "@crossy/protocol";
import { buildApp } from "../app";
import { createDb } from "../db/client";
import type { ApiEnv, AppDeps } from "../context";
import { assembleShareCard } from "./cardData";
import type { Asked } from "./record/solve";
import { SHARE_TOKEN_PATTERN } from "./token";

const POSTGRES_IMAGE = "postgres:16-alpine";
const BOOT_TIMEOUT_MS = 180_000;
const SESSION_WS_BASE = "wss://session.crossy.test";
const INVITE_HOST = "crossy.ing";
const WEB_ORIGIN = "https://crossy.party";

// A 2x2 all-playable fixture: the stored solution is H,I,O,N at cells 0..3, so seeded correct fills
// produce a two-solver owner map through the real analysis path.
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
let app: Hono<ApiEnv>;
let deps: AppDeps;
/** What was asked of the painter. The pictures themselves are record/draw.test.ts's, and one here is a real one. */
const asked: Asked[] = [];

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
/** An unauthenticated GET on the public share host (so the invite-host `/s/*` forward is exercised
 * against the same host the links point at). By `http`, as it reaches this service once TLS has ended in front of it. */
async function getPublic(path: string): Promise<Response> {
  return app.request(`http://${INVITE_HOST}${path}`, { method: "GET" });
}

async function ingestFixture(token: string): Promise<string> {
  const res = await app.request("/puzzles", {
    method: "POST",
    headers: bearer(token),
    body: JSON.stringify(FIXTURE),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { puzzleId: string }).puzzleId;
}
async function createGame(
  token: string,
): Promise<{ gameId: string; inviteCode: string }> {
  const puzzleId = await ingestFixture(token);
  const res = await post("/games", token, { puzzleId });
  expect(res.status).toBe(201);
  return (await res.json()) as { gameId: string; inviteCode: string };
}
async function seedCompleted(gameId: string): Promise<void> {
  await adminPool.query(
    `insert into game_state (game_id, status, completed_at) values ($1, 'completed', now())
       on conflict (game_id) do update set status = 'completed', completed_at = now()`,
    [gameId],
  );
}
async function seedFill(
  gameId: string,
  userId: string,
  seq: number,
  cell: number,
  value: string,
): Promise<void> {
  await adminPool.query(
    `insert into cell_events (game_id, seq, cell, user_id, value, at)
       values ($1, $2, $3, $4, $5, now() + ($6)::interval)`,
    [gameId, seq, cell, userId, value, `${seq} seconds`],
  );
}

/** A completed two-solver game: host owns cells 0,1; joiner owns 2,3. Returns the ids. */
async function completedGame(): Promise<{
  gameId: string;
  hostToken: string;
  hostId: string;
  joinerToken: string;
  joinerId: string;
}> {
  const hostId = randomUUID();
  const hostToken = await auth.mintUpgraded({
    sub: hostId,
    userMetadata: { full_name: "Ada" },
  });
  const { gameId, inviteCode } = await createGame(hostToken);
  const joinerId = randomUUID();
  const joinerToken = await auth.mintUpgraded({
    sub: joinerId,
    userMetadata: { full_name: "Grace" },
  });
  const join = await post(`/games/${gameId}/join`, joinerToken, {
    code: inviteCode,
  });
  expect(join.status).toBe(200);
  await seedFill(gameId, hostId, 1, 0, "H");
  await seedFill(gameId, hostId, 2, 1, "I");
  await seedFill(gameId, joinerId, 3, 2, "O");
  await seedFill(gameId, joinerId, 4, 3, "N");
  await seedCompleted(gameId);
  return { gameId, hostToken, hostId, joinerToken, joinerId };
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
  deps = {
    db: createDb(apiPool),
    authPort: auth,
    sessionWsBase: SESSION_WS_BASE,
    inviteHost: INVITE_HOST,
    webOrigin: WEB_ORIGIN,
    painter: {
      paint: (one) => {
        asked.push(one);
        return Promise.resolve(new Uint8Array([137, 80, 78, 71]));
      },
    },
  };
  app = buildApp(deps);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await endPools(apiPool, adminPool);
  await stopContainer(container);
}, 60_000);

describe("POST /games/{id}/share gates and idempotent mint (SHARE.md S2; INV-7)", () => {
  it("mints a share link for a member of a completed game, on the config-driven host", async () => {
    const { gameId, hostToken } = await completedGame();
    const res = await post(`/games/${gameId}/share`, hostToken, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<
      "shareUrl" | "token" | "cardUrl",
      string
    >;
    expect(SHARE_TOKEN_PATTERN.test(body.token)).toBe(true);
    // The public origin follows how invite links build theirs (INVITE_HOST), path /s/{token}.
    expect(body.shareUrl).toBe(`https://${INVITE_HOST}/s/${body.token}`);
    // Where its pictures are, for whoever sends one on. The number changes when they are drawn another way.
    expect(body.cardUrl).toBe(`${body.shareUrl}/card.png?v=2`);
  });

  it("is idempotent: a re-POST returns the same active token, one row per game (INV-7 single writer)", async () => {
    const { gameId, hostToken, joinerToken } = await completedGame();
    const first = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    // A different member re-minting returns the SAME token, not a second live link.
    const second = (await (
      await post(`/games/${gameId}/share`, joinerToken, {})
    ).json()) as { token: string };
    expect(second.token).toBe(first.token);
    const rows = await adminPool.query(
      "select count(*)::int as n from share_tokens where game_id = $1 and revoked_at is null",
      [gameId],
    );
    expect(rows.rows[0].n).toBe(1);
  });

  it("refuses a non-member with NOT_PARTICIPANT, never leaking whether the game exists", async () => {
    const { gameId } = await completedGame();
    const stranger = await auth.mintUpgraded({ sub: randomUUID() });
    const res = await post(`/games/${gameId}/share`, stranger, {});
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe(
      "NOT_PARTICIPANT",
    );
  });

  it("refuses an ongoing game with GAME_NOT_FOUND and mints nothing", async () => {
    const hostToken = await auth.mintUpgraded({ sub: randomUUID() });
    const { gameId } = await createGame(hostToken); // never completed
    const res = await post(`/games/${gameId}/share`, hostToken, {});
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toBe(
      "GAME_NOT_FOUND",
    );
    const rows = await adminPool.query(
      "select count(*)::int as n from share_tokens where game_id = $1",
      [gameId],
    );
    expect(rows.rows[0].n).toBe(0);
  });
});

describe("public GET /s/{token} shell + card (SHARE.md S2)", () => {
  it("serves an OpenGraph shell pointing at the card with the og dimensions", async () => {
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    const res = await getPublic(`/s/${token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain(`og:image`);
    // A page on https shows no picture that it names on http.
    expect(html).toContain(`https://${INVITE_HOST}/s/${token}/card.png`);
    expect(html).not.toContain("http://");
    expect(html).toContain(`content="1200"`);
    expect(html).toContain(`content="630"`);
  });

  it("draws the picture at 1200x630 in its own thread, long-cached", async () => {
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    const without = { ...deps };
    delete (without as { painter?: unknown }).painter;
    const res = await buildApp(without).request(
      `https://${INVITE_HOST}/s/${token}/card.png`,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toContain("immutable");
    const png = new Uint8Array(await res.arrayBuffer());
    expect([...png.subarray(0, 8)]).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    expect(view.getUint32(16)).toBe(1200);
    expect(view.getUint32(20)).toBe(630);
  });

  it("gives an unknown, malformed, or revoked token the SAME soft 404 (no oracle)", async () => {
    // Unknown but well-formed token.
    const unknown = "A".repeat(43);
    const uRes = await getPublic(`/s/${unknown}`);
    expect(uRes.status).toBe(404);
    expect(await uRes.text()).not.toContain("og:image");

    // Malformed token (wrong length): same soft 404, never a shape-confirming error.
    const mRes = await getPublic(`/s/short`);
    expect(mRes.status).toBe(404);

    // Revoked token: mint one, revoke it, and it dies exactly like an unknown token.
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    await adminPool.query(
      "update share_tokens set revoked_at = now() where token = $1",
      [token],
    );
    const rRes = await getPublic(`/s/${token}`);
    expect(rRes.status).toBe(404);
    expect(await rRes.text()).not.toContain("og:image");
    // And the card for a revoked token is a plain 404, never a render.
    const rCard = await getPublic(`/s/${token}/card.png`);
    expect(rCard.status).toBe(404);
  });

  it("mints a fresh token after revocation (the active index frees up), so a new link works", async () => {
    const { gameId, hostToken } = await completedGame();
    const first = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    await adminPool.query(
      "update share_tokens set revoked_at = now() where token = $1",
      [first.token],
    );
    const second = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    expect(second.token).not.toBe(first.token);
    expect((await getPublic(`/s/${second.token}`)).status).toBe(200);
  });
});

describe("the card.png variant/ground params (SHARE.md; PROTOCOL.md §12)", () => {
  /** Mint a share token for a fresh two-solver completed game. */
  async function sharedGame(): Promise<string> {
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    return token;
  }

  it.each([
    ["", "wide", false],
    ["?variant=og", "wide", false],
    // What a preview's address ends in: the number of the drawing, which nothing reads.
    ["?v=2", "wide", false],
    ["?variant=portrait", "tall", false],
    ["?variant=portrait&ground=dark", "tall", true],
    ["?variant=page&ground=light", "page", false],
    ["?variant=page-tall&ground=dark", "pageTall", true],
  ] as const)("%s asks for %s, dark %s", async (query, shape, dark) => {
    const token = await sharedGame();
    const res = await getPublic(`/s/${token}/card.png${query}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(asked.at(-1)).toMatchObject({ shape, dark });
    // The website may read it from wherever a copy was kept.
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("asks whoever comes while too many are waiting to come back, and is not kept", async () => {
    const token = await sharedGame();
    const busy = buildApp({
      ...deps,
      painter: { paint: () => Promise.resolve(null) },
    });
    const res = await busy.request(
      `https://${INVITE_HOST}/s/${token}/card.png`,
    );
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(res.headers.get("access-control-expose-headers")).toBe(
      "retry-after",
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("is open to every origin even where the API's own rule names one, since one kept copy serves everybody", async () => {
    const token = await sharedGame();
    const listed = buildApp({ ...deps, corsOrigin: WEB_ORIGIN });
    for (const headers of [{}, { origin: WEB_ORIGIN }]) {
      const res = await listed.request(
        `https://${INVITE_HOST}/s/${token}/card.png`,
        { headers },
      );
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
    }
  });

  it("carries the immutable cache posture on every variant/ground combination (a completed card never changes for any shape)", async () => {
    const token = await sharedGame();
    for (const query of [
      "",
      "?variant=og",
      "?variant=portrait",
      "?ground=dark",
      "?variant=og&ground=dark",
      "?variant=portrait&ground=dark",
    ]) {
      const res = await getPublic(`/s/${token}/card.png${query}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe(
        "public, max-age=31536000, immutable",
      );
    }
  });

  it("gives an unrecognized variant/ground the SAME soft 404 as a malformed token (no distinct 400 oracle), even on a valid token", async () => {
    const token = await sharedGame();
    // A valid token with a bad param must not become a valid-vs-invalid oracle: it dies exactly like
    // an unknown token, a plain 404, never confirming the token or naming the bad param.
    for (const query of [
      "?variant=wide", // a shape's name in here, and no value of the parameter
      "?variant=constructor",
      "?variant=square",
      "?ground=sepia",
      "?variant=portrait&ground=sepia",
      "?variant=", // present but empty
    ]) {
      const res = await getPublic(`/s/${token}/card.png${query}`);
      expect(res.status).toBe(404);
    }
    // And a bad param on an unknown token is the same plain 404: the two are indistinguishable.
    const unknown = await getPublic(
      `/s/${"A".repeat(43)}/card.png?variant=square`,
    );
    expect(unknown.status).toBe(404);
  });
});

describe("the page behind the link (SHARE.md; PROTOCOL.md section 12)", () => {
  it("has everybody as text, and INV-6: no letter of the board and no script", async () => {
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    const res = await getPublic(`/s/${token}`);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    const html = await res.text();
    const cameo = `<span class="was">${Copy.personality.cameo.name}</span>`;
    for (const name of ["Ada", "Grace"])
      expect(html).toContain(`dir="auto">${name}</span>${cameo}`);
    expect(html).toContain("Two cameos solved this on Crossy.");
    expect(html).not.toMatch(/<script|<text|<svg/);
  });
});

/** Everything a picture and the page are made from, for a game. */
const shared = async (gameId: string) =>
  (await assembleShareCard(deps.db, gameId))!;

describe("what is shared, from the database", () => {
  it("INV-6: is who placed each square, in what order and where it is black, and no letter", async () => {
    const { gameId } = await completedGame();
    const { solve } = await shared(gameId);
    expect(solve).toEqual({
      title: Copy.share.card.untitled({ cols: 2, rows: 2 }),
      facts: [
        expect.stringMatching(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/),
        "under 1 min",
      ],
      ...{ rows: 2, cols: 2, mask: ["..", ".."] },
      people: [
        expect.objectContaining({ name: "Ada" }),
        expect.objectContaining({ name: "Grace" }),
      ],
      ...{ squares: [0, 0, 1, 1], order: [0, 1, 2, 3] },
      instead: {
        name: Copy.common.someone,
        title: Copy.share.card.untitled({ cols: 2, rows: 2 }),
      },
    });
    for (const letter of FIXTURE.grid)
      expect(JSON.stringify(solve)).not.toContain(`"${letter}"`);
  });

  it("names nobody and says no time for a game with no log", async () => {
    const hostToken = await auth.mintUpgraded({
      sub: randomUUID(),
      userMetadata: { full_name: "Ada" },
    });
    const { gameId } = await createGame(hostToken);
    await seedCompleted(gameId);
    const { solve, kinds } = await shared(gameId);
    expect(solve).toMatchObject({
      ...{ people: [], order: [], squares: [null, null, null, null] },
      facts: [expect.any(String)],
    });
    expect(kinds).toEqual([]);
  });

  it("has whoever left the room since by the catalog's word for them, in nobody's colour", async () => {
    const hostId = randomUUID();
    const hostToken = await auth.mintUpgraded({
      sub: hostId,
      userMetadata: { full_name: "Ada" },
    });
    const { gameId, inviteCode } = await createGame(hostToken);
    const goneId = randomUUID();
    const goneToken = await auth.mintUpgraded({
      sub: goneId,
      userMetadata: { full_name: "Grace" },
    });
    expect(
      (await post(`/games/${gameId}/join`, goneToken, { code: inviteCode }))
        .status,
    ).toBe(200);
    await seedFill(gameId, hostId, 1, 0, "H");
    await seedFill(gameId, hostId, 2, 1, "I");
    await seedFill(gameId, goneId, 3, 2, "O");
    await seedFill(gameId, goneId, 4, 3, "N");
    await seedCompleted(gameId);
    // Grace leaves after solving: she still owns squares, but the room no longer knows her.
    await adminPool.query(
      "delete from memberships where game_id = $1 and user_id = $2",
      [gameId, goneId],
    );

    expect((await shared(gameId)).solve.people).toEqual([
      expect.objectContaining({ name: "Ada", slot: expect.any(Number) }),
      expect.objectContaining({ name: Copy.common.someone, slot: null }),
    ]);
  });

  it("D37: paints a crew's people in the crew's colours, and a room of no crew as the hash rule does", async () => {
    const { gameId, hostId, joinerId } = await completedGame();
    const colours = async (): Promise<Record<string, unknown>> =>
      Object.fromEntries(
        (await shared(gameId)).solve.people.map((p) => [p.name, p.slot]),
      );
    const joined = await adminPool.query<{ user_id: string; joined_at: Date }>(
      "select user_id, joined_at from memberships where game_id = $1",
      [gameId],
    );
    const own = assignRoomSlots(
      joined.rows.map((r) => ({
        userId: r.user_id,
        joinedAt: r.joined_at.toISOString(),
      })),
    );
    expect(await colours()).toEqual({
      Ada: own.get(hostId)!,
      Grace: own.get(joinerId)!,
    });

    // Neither slot is the one the person's own hash asks for.
    const ada = (preferredSlot(hostId) + 5) % SLOT_COUNT;
    const grace = [1, 2]
      .map((step) => (preferredSlot(joinerId) + step) % SLOT_COUNT)
      .find((slot) => slot !== ada)!;
    const crew = { [hostId]: ada, [joinerId]: grace };
    await adminPool.query(
      "update games set crew_slots = $1::jsonb where game_id = $2",
      [JSON.stringify(crew), gameId],
    );
    // The room kept the colours it gave them (D40), so they are what is drawn until there are none.
    expect(await colours()).toEqual({
      Ada: own.get(hostId)!,
      Grace: own.get(joinerId)!,
    });
    await adminPool.query(
      "update memberships set slot = null where game_id = $1",
      [gameId],
    );
    expect(await colours()).toEqual({ Ada: ada, Grace: grace });
  });

  it("names a member with no display name from the catalog, never the wire's English placeholder (copy-catalog.md §8)", async () => {
    const { gameId, joinerId } = await completedGame();
    // A scrubbed or never-set name: the mirror row holds null, which the wire sends as the
    // session's placeholder. The card is the server's own render, so it words the gap itself.
    await adminPool.query(
      "update users set display_name = null where user_id = $1",
      [joinerId],
    );
    const names = (await shared(gameId)).solve.people.map((p) => p.name);
    expect([...names].sort()).toEqual(["Ada", Copy.common.someone].sort());
  });
});

describe("the card says what each person was like (PERSONALITIES.md; SHARE.md)", () => {
  it("credits everyone in the order of their first square with the kept name alone, and no older title", async () => {
    const { gameId } = await completedGame();
    // Two squares each in one sitting: a cameo apiece.
    const { solve, kinds } = await shared(gameId);
    expect(solve.people.map((p) => [p.name, p.persona])).toEqual([
      ["Ada", Copy.personality.cameo.name],
      ["Grace", Copy.personality.cameo.name],
    ]);
    expect(kinds).toEqual(["cameo.name", "cameo.name"]);
  });

  it("a link posted before personalities still opens, and its card says what the room says", async () => {
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    // The room as an older server left it: its picks kept, and no personality.
    await adminPool.query(
      `insert into game_picks (game_id, picker_version, picks)
         values ($1, 2, '{"windowSeconds":60,"picks":[]}')`,
      [gameId],
    );
    expect((await getPublic(`/s/${token}`)).status).toBe(200);
    expect((await getPublic(`/s/${token}/card.png`)).status).toBe(200);
    const kept = await adminPool.query<{
      picker_version: number;
      picks: { personalities: { kind: string }[] };
    }>("select picker_version, picks from game_picks where game_id = $1", [
      gameId,
    ]);
    expect(kept.rows[0]!.picker_version).toBe(2);
    expect(kept.rows[0]!.picks.personalities.map((p) => p.kind)).toEqual([
      "cameo",
      "cameo",
    ]);
  });
});

describe("public share routes rate-limit like the unfurl (defense in depth)", () => {
  it("returns a plain-text 429 once the per-IP window is spent", async () => {
    // A dedicated app instance so this test's flood does not spend the shared app's window.
    const isolated = buildApp(deps);
    const path = `https://${INVITE_HOST}/s/${"A".repeat(43)}`;
    let last: Response | null = null;
    for (let i = 0; i < 62; i += 1) {
      last = await isolated.request(path, {
        method: "GET",
        headers: { "x-real-ip": "203.0.113.7" },
      });
    }
    expect(last?.status).toBe(429);
    expect(last?.headers.get("retry-after")).not.toBeNull();
    expect(await last?.text()).toBe(Copy.common.page.tooManyRequests);
  });
});
