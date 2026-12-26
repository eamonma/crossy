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
import { completionCardSvg } from "@crossy/share-card";
import { buildApp } from "../app";
import { createDb } from "../db/client";
import type { ApiEnv, AppDeps } from "../context";
import { assembleShareCard } from "./cardData";
import { CARD_WORDS } from "./cardWords";
import { IDENTITY_ROSTER } from "./identityRoster";
import { LOOP_SECONDS } from "./shell";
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
 * against the same host the links point at). */
async function getPublic(path: string): Promise<Response> {
  return app.request(`https://${INVITE_HOST}${path}`, { method: "GET" });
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
    const body = (await res.json()) as { shareUrl: string; token: string };
    expect(SHARE_TOKEN_PATTERN.test(body.token)).toBe(true);
    // The public origin follows how invite links build theirs (INVITE_HOST), path /s/{token}.
    expect(body.shareUrl).toBe(`https://${INVITE_HOST}/s/${body.token}`);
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
    expect(html).toContain(`/s/${token}/card.png`);
    expect(html).toContain(`content="1200"`);
    expect(html).toContain(`content="630"`);
  });

  it("rasterizes the card PNG at 1200x630, long-cached", async () => {
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    const res = await getPublic(`/s/${token}/card.png`);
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

/** The IHDR width/height of a PNG body (bytes 16..20 and 20..24), after the 8-byte signature. */
function pngDims(png: Uint8Array): { width: number; height: number } {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

describe("the card.png variant/ground params (SHARE.md; PROTOCOL.md §12)", () => {
  /** Mint a share token for a fresh two-solver completed game. */
  async function sharedGame(): Promise<string> {
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    return token;
  }

  it("defaults a bare card.png to the og shape, unchanged: image/png, 1200x630, immutable (og:image bytes never move)", async () => {
    const token = await sharedGame();
    const res = await getPublic(`/s/${token}/card.png`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    const png = new Uint8Array(await res.arrayBuffer());
    expect(pngDims(png)).toEqual({ width: 1200, height: 630 });
  });

  it("serves variant=portrait as a PNG at the flagship dimensions 1080x1620, immutable (the native-client shape)", async () => {
    const token = await sharedGame();
    const res = await getPublic(`/s/${token}/card.png?variant=portrait`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toContain("immutable");
    const png = new Uint8Array(await res.arrayBuffer());
    expect([...png.subarray(0, 8)]).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(pngDims(png)).toEqual({ width: 1080, height: 1620 });
  });

  it("renders ground=dark differently from the default light ground (the device-dark shape is a distinct render)", async () => {
    const token = await sharedGame();
    const light = new Uint8Array(
      await (
        await getPublic(`/s/${token}/card.png?variant=portrait`)
      ).arrayBuffer(),
    );
    const dark = new Uint8Array(
      await (
        await getPublic(`/s/${token}/card.png?variant=portrait&ground=dark`)
      ).arrayBuffer(),
    );
    expect([...dark]).not.toEqual([...light]);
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
      "?variant=solo", // real builder variant, but not a whitelisted param value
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

/** The reveal moment (seconds into the loop) the shell emitted for a cell: its rect's reveal-group
 * class, then that group's keyframes first stop. */
function revealSecondOf(html: string, cell: number): number {
  const rect = new RegExp(
    `<rect data-cell="${cell}" [^>]*class="rv (k\\d+)"/>`,
  ).exec(html);
  expect(rect, `cell ${cell} carries a reveal group`).not.toBeNull();
  const frames = new RegExp(
    `@keyframes ${rect![1]}\\{0%,([\\d.]+)%\\{opacity:0`,
  ).exec(html);
  expect(frames, `keyframes for ${rect![1]} exist`).not.toBeNull();
  return (Number(frames![1]) / 100) * LOOP_SECONDS;
}

describe("the replay loop on the shell (SHARE.md S3; PROTOCOL.md §12)", () => {
  it("animates only under no-preference motion, revealing cells in the solve's own order", async () => {
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    const res = await getPublic(`/s/${token}`);
    expect(res.status).toBe(200);
    // The shell's cache posture is unchanged from S2.
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    const html = await res.text();
    // The whole animation lives inside the reduced-motion gate; nothing animates outside it.
    const gate = html.indexOf("@media (prefers-reduced-motion: no-preference)");
    expect(gate).toBeGreaterThan(-1);
    expect(html.indexOf("@keyframes")).toBeGreaterThan(gate);
    expect(html.slice(0, gate)).not.toContain("animation");
    // The seeded solve went 0, 1, 2, 3 at distinct seconds: the emitted delays are strictly
    // monotone in that order (parsed from the keyframes, not trusted from the input).
    const seconds = [0, 1, 2, 3].map((cell) => revealSecondOf(html, cell));
    for (let i = 1; i < seconds.length; i += 1) {
      expect(seconds[i]!).toBeGreaterThan(seconds[i - 1]!);
    }
    // Both grounds ride the page: the light and dark boards, and the dark-scheme swap.
    expect(html).toContain('class="g-light"');
    expect(html).toContain('class="g-dark"');
    expect(html).toContain("@media (prefers-color-scheme: dark)");
  });

  it("a solo solve's shell replays the gold ramp (SHARE.md solo rule)", async () => {
    const hostId = randomUUID();
    const hostToken = await auth.mintUpgraded({
      sub: hostId,
      userMetadata: { full_name: "Ada" },
    });
    const { gameId } = await createGame(hostToken);
    await seedFill(gameId, hostId, 1, 0, "H");
    await seedFill(gameId, hostId, 2, 1, "I");
    await seedFill(gameId, hostId, 3, 2, "O");
    await seedFill(gameId, hostId, 4, 3, "N");
    await seedCompleted(gameId);
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    const html = await (await getPublic(`/s/${token}`)).text();
    // The last square lands on brand gold (#978365), the one place gold may live.
    expect(html).toContain("#978365");
    // And it still replays: the last-filled cell reveals after the first.
    expect(revealSecondOf(html, 3)).toBeGreaterThan(revealSecondOf(html, 0));
  });

  it("INV-6: the shell's board is rects and timings only, never a text node (no letter can render)", async () => {
    const { gameId, hostToken } = await completedGame();
    const { token } = (await (
      await post(`/games/${gameId}/share`, hostToken, {})
    ).json()) as { token: string };
    const html = await (await getPublic(`/s/${token}`)).text();
    // The board SVGs carry no <text> element at all, and the page runs no script: the replay is
    // cells, owners, and seconds, so nothing letter-shaped exists to leak.
    expect(html).not.toContain("<text");
    expect(html).not.toContain("<script");
  });
});

describe("the server card's words come from the catalog, end to end (copy-catalog.md §8)", () => {
  it("assembles a card from the database whose words, untitled fallback and departed name are the server table's", async () => {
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

    const assembly = await assembleShareCard(deps.db, gameId);
    expect(assembly).not.toBeNull();
    const { card } = assembly!;
    // Every word is the server table's, and the og card the unfurl draws can be built from it.
    expect(card.words).toBe(CARD_WORDS);
    // The fixture puzzle and the room are both unnamed.
    expect(card.puzzle.title).toBe(
      Copy.share.card.untitled({ cols: 2, rows: 2 }),
    );
    expect(card.solvers.map((s) => s.name)).toContain(Copy.common.someone);
    const { svg } = completionCardSvg(card, { ground: "light", variant: "og" });
    expect(svg).toContain(Copy.share.card.solvers({ count: 2 }));
    expect(svg).toContain(Copy.share.card.untitled({ cols: 2, rows: 2 }));
  });

  it("D37: paints a crew's people in the crew's colours, and a room of no crew as the hash rule does", async () => {
    const { gameId, hostId, joinerId } = await completedGame();
    const colours = async (): Promise<Record<string, unknown>> => {
      const { card } = (await assembleShareCard(deps.db, gameId))!;
      return Object.fromEntries(
        card.solvers.map((s) => [s.name, [s.colorLight, s.colorDark]]),
      );
    };
    const drawn = (slot: number): string[] => [
      IDENTITY_ROSTER[slot]!.light,
      IDENTITY_ROSTER[slot]!.dark,
    ];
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
      Ada: drawn(own.get(hostId)!),
      Grace: drawn(own.get(joinerId)!),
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
      Ada: drawn(own.get(hostId)!),
      Grace: drawn(own.get(joinerId)!),
    });
    await adminPool.query(
      "update memberships set slot = null where game_id = $1",
      [gameId],
    );
    expect(await colours()).toEqual({ Ada: drawn(ada), Grace: drawn(grace) });
  });

  it("names a member with no display name from the catalog, never the wire's English placeholder (copy-catalog.md §8)", async () => {
    const { gameId, joinerId } = await completedGame();
    // A scrubbed or never-set name: the mirror row holds null, which the wire sends as the
    // session's placeholder. The card is the server's own render, so it words the gap itself.
    await adminPool.query(
      "update users set display_name = null where user_id = $1",
      [joinerId],
    );
    const assembly = await assembleShareCard(deps.db, gameId);
    const names = assembly!.card.solvers.map((s) => s.name);
    expect([...names].sort()).toEqual(["Ada", Copy.common.someone].sort());
  });
});

describe("the card says what each person was like (PERSONALITIES.md; SHARE.md)", () => {
  const credits = async (gameId: string): Promise<unknown[]> =>
    (await assembleShareCard(deps.db, gameId))!.card.solvers.map((s) => [
      s.name,
      s.title,
    ]);

  it("credits everyone in the order of their first square with the kept name alone, and no older title", async () => {
    const { gameId } = await completedGame();
    // Two squares each in one sitting: a cameo apiece.
    const cameo = { label: Copy.personality.cameo.name };
    expect(await credits(gameId)).toEqual([
      ["Ada", cameo],
      ["Grace", cameo],
    ]);
    const { card } = (await assembleShareCard(deps.db, gameId))!;
    for (const variant of ["og", "portrait"] as const) {
      const { svg } = completionCardSvg(card, { ground: "light", variant });
      expect(svg).toContain(Copy.personality.cameo.name);
      for (const old of Object.values(Copy.titles))
        expect(svg).not.toContain(old.label);
    }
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
