// Asking the session who is in a room: what is kept, for how long, and what no answer means.
import { describe, expect, it, vi } from "vitest";
import {
  PRESENCE_KEPT_MS,
  createHttpRoomPresence,
  unknownPresence,
} from "./presence";

/** A session that answers with `rooms`, as many times as it is asked. */
function session(rooms: Record<string, string[]>) {
  const asked: string[][] = [];
  const fetchImpl = vi.fn((_url: unknown, init?: RequestInit) => {
    const { gameIds } = JSON.parse(String(init!.body)) as { gameIds: string[] };
    asked.push(gameIds);
    const here = Object.fromEntries(gameIds.map((id) => [id, rooms[id] ?? []]));
    return Promise.resolve(Response.json({ here }));
  });
  return { asked, fetchImpl: fetchImpl as unknown as typeof fetch };
}

const clock = { now: 0 };
const presence = (fetchImpl: typeof fetch) =>
  createHttpRoomPresence({
    baseUrl: "http://session.test/",
    bearer: "secret",
    fetchImpl,
    now: () => clock.now,
  });

describe("who is in a room, asked of the session (D37)", () => {
  it("asks once for five seconds, and for the rooms it does not know", async () => {
    const { asked, fetchImpl } = session({ a: ["maya"] });
    const rooms = presence(fetchImpl);
    expect((await rooms.here(["a", "a"])).get("a")).toEqual(new Set(["maya"]));
    expect((await rooms.here(["a", "b"])).get("b")).toEqual(new Set());
    clock.now += PRESENCE_KEPT_MS - 1;
    await rooms.here(["a"]);
    expect(asked).toEqual([["a"], ["b"]]);
    clock.now += 1;
    await rooms.here(["a"]);
    expect(asked).toHaveLength(3);
    expect(vi.mocked(fetchImpl).mock.calls[0]).toMatchObject([
      "http://session.test/internal/games/presence",
      { method: "POST", headers: { authorization: "Bearer secret" } },
    ]);
  });

  it("asks once for two requests at the same moment, and about nothing for no rooms", async () => {
    const { asked, fetchImpl } = session({});
    const rooms = presence(fetchImpl);
    await Promise.all([rooms.here(["a"]), rooms.here(["a"]), rooms.here([])]);
    expect(asked).toEqual([["a"]]);
  });

  it("asks about at most fifty rooms at a time", async () => {
    const { asked, fetchImpl } = session({});
    const ids = Array.from({ length: 120 }, (_, i) => `room-${i}`);
    expect((await presence(fetchImpl).here(ids)).size).toBe(120);
    expect(asked.map((ids) => ids.length)).toEqual([50, 50, 20]);
  });

  it("is unknown, never nobody, when the session fails or answers nonsense", async () => {
    const answers: (() => Promise<Response>)[] = [
      () => Promise.reject(new Error("down")),
      () => Promise.resolve(new Response("no", { status: 503 })),
      () => Promise.resolve(new Response("<html>")),
      () => Promise.resolve(Response.json(null)),
      () => Promise.resolve(Response.json({ here: { a: "maya" } })),
      () => Promise.resolve(Response.json({ here: {} })),
    ];
    for (const answer of answers) {
      const rooms = presence(answer as unknown as typeof fetch);
      expect((await rooms.here(["a"])).get("a")).toBeNull();
    }
    expect((await unknownPresence.here(["a"])).get("a")).toBeNull();
  });

  it("waits 300 ms at most, the reading of the answer included", async ({
    onTestFinished,
  }) => {
    const deadline = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(deadline.signal);
    onTestFinished(() => {
      timeout.mockRestore();
    });
    const slow = ((_url: unknown, init: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init.signal!.addEventListener("abort", () =>
          reject(init.signal!.reason as Error),
        );
      })) as unknown as typeof fetch;
    const answer = presence(slow).here(["a"]);
    expect(timeout).toHaveBeenCalledWith(300);
    deadline.abort();
    expect((await answer).get("a")).toBeNull();
  });
});
