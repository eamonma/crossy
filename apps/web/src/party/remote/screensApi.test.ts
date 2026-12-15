// The room menu's three calls for TVs (PROTOCOL.md §12b): redeem a code from inside the room, list
// the live seats, and disconnect one. Each refusal comes back as the reason the field shows.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bearer } from "../../net/authedFetch";
import { disconnectScreen, listScreens, pairScreen } from "./screensApi";

const bearer: Bearer = {
  getToken: async () => "tok",
  refresh: async () => null,
};
const api = { apiBase: "https://api.test", gameId: "g1", bearer };

function answer(status: number, body: unknown) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async () =>
      new Response(body === null ? null : JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe("pairScreen", () => {
  it("§12b: posts the code the member typed to the room's screens with their bearer", async () => {
    const fetch = answer(201, {
      seatId: "s1",
      expiresAt: "2026-12-15T12:00:00Z",
    });
    expect(await pairScreen(api, "ABC347")).toEqual({ ok: true });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.test/games/g1/screens");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ code: "ABC347" });
    expect((init?.headers as Record<string, string>).authorization).toBe(
      "Bearer tok",
    );
  });

  it.each([
    ["SCREEN_CODE_INVALID", 422, "invalid"],
    ["SCREEN_LIMIT", 422, "limit"],
    ["SCREEN_WINDOW_CLOSED", 422, "windowClosed"],
    ["RATE_LIMITED", 429, "rateLimited"],
    ["NOT_PARTICIPANT", 403, "failed"],
    ["INTERNAL", 500, "failed"],
  ] as const)("§12b: %s reads as %s", async (code, status, reason) => {
    answer(status, { error: code, message: "x" });
    expect(await pairScreen(api, "ABC347")).toEqual({ ok: false, reason });
  });

  it("a network failure reads as failed", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    expect(await pairScreen(api, "ABC347")).toEqual({
      ok: false,
      reason: "failed",
    });
  });
});

describe("listScreens", () => {
  it("§12b: reads the room's live seats, oldest first as the API sends them", async () => {
    const screens = [
      { seatId: "s1", pairedBy: "u1", createdAt: "a", expiresAt: "b" },
      { seatId: "s2", pairedBy: "u2", createdAt: "c", expiresAt: "d" },
    ];
    const fetch = answer(200, { screens });
    expect(await listScreens(api)).toEqual(screens);
    expect(fetch.mock.calls[0]![0]).toBe("https://api.test/games/g1/screens");
  });

  it("anything unreadable reads as no list", async () => {
    answer(200, { screens: "nope" });
    expect(await listScreens(api)).toBeNull();
    answer(500, null);
    expect(await listScreens(api)).toBeNull();
  });
});

describe("disconnectScreen", () => {
  it("§12b: any member deletes a seat of the room; 204 either way", async () => {
    const fetch = answer(204, null);
    expect(await disconnectScreen(api, "s1")).toBe(true);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.test/games/g1/screens/s1");
    expect(init?.method).toBe("DELETE");
  });

  it("a refusal reads as not done", async () => {
    answer(403, { error: "NOT_PARTICIPANT", message: "x" });
    expect(await disconnectScreen(api, "s1")).toBe(false);
  });
});
