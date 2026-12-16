// The TV's REST calls (PROTOCOL.md §12b): ask for a code, poll for the token, read the game with the
// seat's credential. Each answer is read into what the TV does next: keep waiting, store the seat,
// forget it and pair again, or try again later. A fake fetch stands in for the API.
import { describe, expect, it } from "vitest";
import {
  fetchSeatView,
  leaveSeat,
  pollPairing,
  requestPairing,
  seatFetch,
} from "./seatApi";
import type { Pairing } from "./seatApi";

const API = "https://api.example";
const SECRET = "s".repeat(43);
const TOKEN = "t".repeat(43);
const PAIRING: Pairing = {
  pairingId: "6f1c2a8e-0000-4000-8000-000000000001",
  code: "ABC347",
  pollSecret: SECRET,
  expiresAt: "2026-12-15T20:10:00.000Z",
};
const SEAT = { gameId: "g-1", seatId: "s-1", token: TOKEN };

interface Call {
  url: string;
  init: RequestInit | undefined;
}

function fake(
  answer: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  const calls: Call[] = [];
  const fetchFn = (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(answer(url, init));
  };
  return { calls, fetchFn };
}

const json = (
  status: number,
  body: unknown,
  headers?: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const header = (c: Call, name: string): string | null =>
  new Headers(c.init?.headers).get(name);

describe("requestPairing", () => {
  it("asks POST /screens with no credential and reads the pairing", async () => {
    const f = fake(() => json(201, PAIRING));
    const r = await requestPairing(API, f.fetchFn);
    expect(r).toEqual({ ok: true, pairing: PAIRING });
    expect(f.calls[0]!.url).toBe(`${API}/screens`);
    expect(f.calls[0]!.init?.method).toBe("POST");
    expect(header(f.calls[0]!, "authorization")).toBeNull();
  });

  it("waits out a 429 by its Retry-After", async () => {
    const f = fake(() =>
      json(429, { error: "RATE_LIMITED" }, { "retry-after": "42" }),
    );
    expect(await requestPairing(API, f.fetchFn)).toEqual({
      ok: false,
      retryAfterMs: 42_000,
    });
  });

  it("reads a malformed pairing or a failed request as a retry with no hint", async () => {
    const bad = fake(() => json(201, { ...PAIRING, code: "abc347" }));
    expect(await requestPairing(API, bad.fetchFn)).toEqual({
      ok: false,
      retryAfterMs: null,
    });
    const down = fake(() => Promise.reject(new Error("offline")));
    expect(await requestPairing(API, down.fetchFn)).toEqual({
      ok: false,
      retryAfterMs: null,
    });
  });
});

describe("pollPairing", () => {
  it("polls with the secret in the body, never the URL", async () => {
    const f = fake(() =>
      json(200, { status: "pending", expiresAt: PAIRING.expiresAt }),
    );
    expect(await pollPairing(API, PAIRING, f.fetchFn)).toEqual({
      status: "pending",
    });
    const c = f.calls[0]!;
    expect(c.url).toBe(`${API}/screens/${PAIRING.pairingId}/poll`);
    expect(c.url).not.toContain(SECRET);
    expect(JSON.parse(String(c.init?.body))).toEqual({ pollSecret: SECRET });
  });

  it("reads a redeemed pairing as the seat to keep", async () => {
    const f = fake(() =>
      json(200, {
        status: "paired",
        gameId: "g-1",
        seatId: "s-1",
        token: TOKEN,
        expiresAt: "2026-12-16T08:00:00.000Z",
      }),
    );
    expect(await pollPairing(API, PAIRING, f.fetchFn)).toEqual({
      status: "paired",
      seat: SEAT,
    });
  });

  it("reads 404 as a spent or expired code: ask for a new one", async () => {
    const f = fake(() => json(404, { error: "SCREEN_PAIRING_NOT_FOUND" }));
    expect(await pollPairing(API, PAIRING, f.fetchFn)).toEqual({
      status: "gone",
    });
  });

  it("reads 429 as wait, and anything else as try again", async () => {
    const slow = fake(() =>
      json(429, { error: "RATE_LIMITED" }, { "retry-after": "3" }),
    );
    expect(await pollPairing(API, PAIRING, slow.fetchFn)).toEqual({
      status: "wait",
      retryAfterMs: 3000,
    });
    const err = fake(() => json(500, { error: "INTERNAL" }));
    expect(await pollPairing(API, PAIRING, err.fetchFn)).toEqual({
      status: "failed",
    });
    const odd = fake(() => json(200, { status: "paired", token: "short" }));
    expect(await pollPairing(API, PAIRING, odd.fetchFn)).toEqual({
      status: "failed",
    });
  });
});

const VIEW = {
  puzzle: { rows: 5, cols: 5, blocks: [] },
  members: [],
  session: { ws: "wss://session.example/games/g-1/ws" },
  name: "Friday",
  inviteCode: null,
};

describe("fetchSeatView", () => {
  it("reads GET /games/{id} with the Seat scheme, never Bearer", async () => {
    const f = fake(() => json(200, VIEW));
    const r = await fetchSeatView(API, SEAT, f.fetchFn);
    expect(r).toEqual({ ok: true, view: VIEW });
    const c = f.calls[0]!;
    expect(c.url).toBe(`${API}/games/g-1`);
    expect(header(c, "authorization")).toBe(`Seat ${TOKEN}`);
    expect(c.url).not.toContain(TOKEN);
  });

  it("forgets the seat on every refusal that names it: 401, 403, 404", async () => {
    for (const [status, error] of [
      [401, "UNAUTHORIZED"],
      [403, "DENIED"],
      [403, "NOT_PARTICIPANT"],
      [404, "GAME_NOT_FOUND"],
    ] as const) {
      const f = fake(() => json(status, { error }));
      expect(await fetchSeatView(API, SEAT, f.fetchFn)).toEqual({
        ok: false,
        forget: true,
      });
    }
  });

  it("keeps the seat through a rate limit, a server error or no network", async () => {
    for (const answer of [
      () => json(429, { error: "RATE_LIMITED" }),
      () => json(503, {}),
      () => Promise.reject(new Error("offline")),
      () => json(200, { puzzle: null }),
    ]) {
      const f = fake(answer);
      expect(await fetchSeatView(API, SEAT, f.fetchFn)).toEqual({
        ok: false,
        forget: false,
      });
    }
  });
});

describe("leaveSeat", () => {
  it("revokes the seat with DELETE /screens/self and the Seat scheme, the token never in the URL", async () => {
    const f = fake(() => new Response(null, { status: 204 }));
    expect(await leaveSeat(API, TOKEN, f.fetchFn)).toBe("left");
    const c = f.calls[0]!;
    expect(c.url).toBe(`${API}/screens/self`);
    expect(c.init?.method).toBe("DELETE");
    expect(header(c, "authorization")).toBe(`Seat ${TOKEN}`);
    expect(c.url).not.toContain(TOKEN);
  });

  it("reads 401 as left: the token names no seat, so there is nothing left to hold", async () => {
    const f = fake(() => json(401, { error: "UNAUTHORIZED" }));
    expect(await leaveSeat(API, TOKEN, f.fetchFn)).toBe("left");
  });

  it("reads a rate limit, a server error or no network as failed, so the TV keeps the room", async () => {
    for (const answer of [
      () => json(429, { error: "RATE_LIMITED" }),
      () => json(503, {}),
      () => Promise.reject(new Error("offline")),
    ]) {
      const f = fake(answer);
      expect(await leaveSeat(API, TOKEN, f.fetchFn)).toBe("failed");
    }
  });
});

describe("seatFetch", () => {
  it("carries the Seat scheme on every read and keeps the caller's headers", async () => {
    const f = fake(() => json(200, {}));
    const get = seatFetch(TOKEN, f.fetchFn);
    await get(`${API}/games/g-1/picks`, { headers: { accept: "x" } });
    expect(header(f.calls[0]!, "authorization")).toBe(`Seat ${TOKEN}`);
    expect(header(f.calls[0]!, "accept")).toBe("x");
  });
});
