// Whose each square of a finished board is: the last writers the store knows, and who was first right in it, as the
// server says. User ids only (INV-6).
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOwners, lastWriters } from "./owners";

const source = {
  apiBase: "https://api",
  gameId: "g1",
  bearer: {
    getToken: () => Promise.resolve<string | null>("tok"),
    refresh: () => Promise.resolve<string | null>(null),
  },
};
const sleep = () => Promise.resolve();

/** The server's answers in turn, the last one standing. `null` is nobody there. */
function serve(...answers: (Response | null)[]) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    () => {
      const answer = answers.length > 1 ? answers.shift() : answers[0];
      return answer == null
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(answer.clone());
    },
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
const owners = (owners: Record<string, string>) => Response.json({ owners });
const notYet = new Response("{}", { status: 404 });
const signOf = ([, init]: readonly [string, (RequestInit | undefined)?]) =>
  new Headers(init?.headers).get("authorization");

afterEach(() => vi.unstubAllGlobals());

describe("lastWriters", () => {
  it("has each written square's last writer, one rubbed out too, and nothing for one never written in", () => {
    const by = ["u-mara", "u-ivo", "u-mara", null];
    expect(lastWriters({ writerOf: (cell) => by[cell]! }, 4)).toEqual(
      new Map([
        [0, "u-mara"],
        [1, "u-ivo"],
        [2, "u-mara"],
      ]),
    );
  });
});

describe("fetchOwners (GET /games/{id}/analysis)", () => {
  it("reads who was first right in each square, by number", async () => {
    const fetch = serve(owners({ "0": "u-a", "5": "u-b", "12": "u-a" }));
    expect(await fetchOwners(source, { sleep })).toEqual(
      new Map([
        [0, "u-a"],
        [5, "u-b"],
        [12, "u-a"],
      ]),
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe("https://api/games/g1/analysis");
    expect(signOf(fetch.mock.calls[0]!)).toBe("Bearer tok");
  });

  it("asks again until the server has written the finish down", async () => {
    const fetch = serve(notYet, null, owners({ "0": "u-a" }));
    expect(await fetchOwners(source, { sleep })).toEqual(new Map([[0, "u-a"]]));
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("gives up after three, with nothing and no error", async () => {
    const fetch = serve(notYet);
    expect(await fetchOwners(source, { sleep })).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("asks nothing for somebody who has gone, before or between two reads", async () => {
    const fetch = serve(notYet);
    expect(
      await fetchOwners(source, { sleep, signal: { aborted: true } }),
    ).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    const signal = { aborted: false };
    const leaves = async () => {
      signal.aborted = true;
    };
    expect(await fetchOwners(source, { sleep: leaves, signal })).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("INV-11: a stale token is refreshed and the read replayed; signed out, nothing is asked", async () => {
    const fetch = serve(
      new Response("{}", { status: 401 }),
      owners({ "0": "u-a" }),
    );
    const bearer = {
      getToken: () => Promise.resolve("stale"),
      refresh: () => Promise.resolve("fresh"),
    };
    expect(await fetchOwners({ ...source, bearer }, { sleep })).toEqual(
      new Map([[0, "u-a"]]),
    );
    expect(fetch.mock.calls.map(signOf)).toEqual([
      "Bearer stale",
      "Bearer fresh",
    ]);
    fetch.mockClear();
    const out = {
      getToken: () => Promise.resolve(null),
      refresh: () => Promise.resolve(null),
    };
    expect(await fetchOwners({ ...source, bearer: out }, { sleep })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
