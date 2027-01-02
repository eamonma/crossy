// Feature flag port tests (ANALYTICS.md, "Feature flags"): off by default, off whenever PostHog
// gives no answer, a bounded wait, and the cache. No network anywhere: a fake client stands in for
// posthog-node, and the one test that builds the SDK stubs `fetch` to read what it would send.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_POSTHOG_HOST } from "./analytics";
import {
  ANSWER_LIFETIME_MS,
  ANSWER_WAIT_MS,
  PAUSE_MS,
  createNoopFeatureFlags,
  createPosthogFeatureFlags,
} from "./feature-flags";
import type { FeatureFlagsClient } from "./feature-flags";

const CONFIG = { token: "phc_x", host: DEFAULT_POSTHOG_HOST };

type Fetch = (url: string, init: { body: string }) => Promise<Response>;
type Reply = Record<string, string | boolean>;

/**
 * Flags over a client whose every reply is `reply()`; `asked` records whom it asked about. `partial`: PostHog
 * says that it could not work every flag out.
 */
function flagsOver(
  reply: (userId: string) => Promise<Reply>,
  partial = (): boolean => false,
) {
  const asked: string[] = [];
  const client: FeatureFlagsClient = {
    async ask(userId) {
      asked.push(userId);
      return { flags: await reply(userId), partial: partial() };
    },
  };
  return { flags: createPosthogFeatureFlags(CONFIG, () => client), asked };
}

const never = (): Promise<Reply> => new Promise<Reply>(() => {});
const after = (ms: number, reply: Reply): Promise<Reply> =>
  new Promise((resolve) => setTimeout(() => resolve(reply), ms));

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  warn.mockRestore();
});

describe("no-op feature flags", () => {
  it("has every flag off", async () => {
    expect(await createNoopFeatureFlags().on("u1")).toEqual([]);
    expect(await createNoopFeatureFlags().deluxe("u1")).toBeNull();
    expect(await createNoopFeatureFlags().stagesEndings("u1")).toBe(false);
  });
});

describe("posthog feature flags", () => {
  it("names a flag that is on for the user, and only for that user", async () => {
    const { flags } = flagsOver((userId) =>
      Promise.resolve({ studio: userId === "owner" }),
    );
    expect(await flags.on("owner")).toEqual(["studio"]);
    expect(await flags.on("someone")).toEqual([]);
  });

  it("ignores a flag outside the protocol's list, and any value but true", async () => {
    const { flags } = flagsOver(() =>
      Promise.resolve({ studio: "variant-a", other: true }),
    );
    expect(await flags.on("u1")).toEqual([]);
  });

  it("is off when PostHog does not know the flag", async () => {
    const { flags } = flagsOver(() => Promise.resolve({}));
    expect(await flags.on("u1")).toEqual([]);
  });

  it("is off, and never rejects, when PostHog is down or the client throws", async () => {
    const down = flagsOver(() => Promise.reject(new Error("ECONNREFUSED")));
    expect(await down.flags.on("u1")).toEqual([]);
    const broken = flagsOver(() => {
      throw new Error("bad client");
    });
    expect(await broken.flags.on("u1")).toEqual([]);
  });

  it("is off after a bounded wait when PostHog is slow", async () => {
    const { flags } = flagsOver(never);
    const settled = vi.fn();
    void flags.on("u1").then(settled);
    await vi.advanceTimersByTimeAsync(ANSWER_WAIT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith([]);
  });

  it("asks nobody, and waits for nothing, for a while after no answer; then asks again", async () => {
    let up = false;
    const { flags, asked } = flagsOver(() =>
      up ? Promise.resolve({ studio: true }) : Promise.reject(new Error("no")),
    );
    await flags.on("u1");
    up = true;
    expect(await flags.on("u1")).toEqual([]);
    expect(await flags.on("u2")).toEqual([]);
    expect(asked).toEqual(["u1"]);
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect(await flags.on("u2")).toEqual(["studio"]);
  });

  it("logs one line per outage, without the user id", async () => {
    const { flags } = flagsOver(() => Promise.reject(new Error("no")));
    await flags.on("user-1");
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await flags.on("user-1");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("user-1");
  });

  it("keeps an answer that arrives after the wait, and ends the pause", async () => {
    const { flags, asked } = flagsOver(() =>
      after(ANSWER_WAIT_MS + 100, { studio: true }),
    );
    const first = flags.on("u1");
    await vi.advanceTimersByTimeAsync(ANSWER_WAIT_MS);
    expect(await first).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(await flags.on("u1")).toEqual(["studio"]);
    expect(asked).toEqual(["u1"]);
  });

  it("holds an answer per user for its lifetime, then asks again", async () => {
    let studio = true;
    const { flags, asked } = flagsOver(() => Promise.resolve({ studio }));
    expect(await flags.on("u1")).toEqual(["studio"]);
    studio = false;
    await vi.advanceTimersByTimeAsync(ANSWER_LIFETIME_MS - 1);
    expect(await flags.on("u1")).toEqual(["studio"]);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await flags.on("u1")).toEqual([]);
    expect(asked).toHaveLength(2);
  });

  it("asks once for one user's simultaneous requests", async () => {
    const { flags, asked } = flagsOver(() => after(10, { studio: true }));
    const both = Promise.all([flags.on("u1"), flags.on("u1")]);
    await vi.advanceTimersByTimeAsync(10);
    expect(await both).toEqual([["studio"], ["studio"]]);
    expect(asked).toEqual(["u1"]);
  });

  it("sends the project token, the flag names and the user id, and captures no event", async () => {
    const fetchMock = vi.fn<Fetch>(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            flags: { studio: { key: "studio", enabled: true } },
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    // The real SDK, built by the default factory.
    const flags = createPosthogFeatureFlags(CONFIG);
    expect(await flags.on("user-1")).toEqual(["studio"]);
    // Past the SDK's flush interval, so an event it had queued would have gone out.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${DEFAULT_POSTHOG_HOST}/flags/?v=2`);
    expect(JSON.parse(init.body)).toEqual({
      token: "phc_x",
      distinct_id: "user-1",
      flag_keys_to_evaluate: [
        "studio",
        "crews",
        "slop",
        "slopmaking",
        "slopunlimited",
        "suggest-looks",
        "deluxe",
        "stage-slop-endings",
      ],
      groups: {},
      person_properties: {},
      group_properties: {},
      geoip_disable: true,
    });
  });
});

describe("the flag deluxe", () => {
  it("is on, off, or nobody's to say, and is no feature", async () => {
    const { flags } = flagsOver((userId) =>
      Promise.resolve({ studio: true, deluxe: userId === "given" }),
    );
    expect(await flags.deluxe("given")).toBe(true);
    expect(await flags.on("given")).toEqual(["studio"]);
    expect(await flags.deluxe("someone")).toBe(false);
  });

  it("is off once the flag is gone from PostHog, while the others still answer", async () => {
    const { flags } = flagsOver(() => Promise.resolve({ studio: false }));
    expect(await flags.deluxe("u1")).toBe(false);
  });

  it("has no answer while PostHog is slow, down, or knows no flag at all, or in the pause after", async () => {
    const slow = flagsOver(never);
    const waited = slow.flags.deluxe("u1");
    await vi.advanceTimersByTimeAsync(ANSWER_WAIT_MS);
    expect(await waited).toBeNull();
    const down = flagsOver(() => Promise.reject(new Error("ECONNREFUSED")));
    expect(await down.flags.deluxe("u1")).toBeNull();
    expect(await down.flags.deluxe("u1")).toBeNull();
    expect(down.asked).toHaveLength(1);
    const none = flagsOver(() => Promise.resolve({}));
    expect(await none.flags.deluxe("u1")).toBeNull();
  });

  it("has no answer when PostHog could not work every flag out, unless it is on", async () => {
    let deluxe: Reply = { deluxe: false };
    const { flags } = flagsOver(
      () => Promise.resolve({ studio: true, ...deluxe }),
      () => true,
    );
    expect(await flags.deluxe("u1")).toBeNull();
    deluxe = {};
    expect(await flags.deluxe("u2")).toBeNull();
    deluxe = { deluxe: true };
    expect(await flags.deluxe("u3")).toBe(true);
    // The features are read as they always were.
    expect(await flags.on("u1")).toEqual(["studio"]);
  });

  it("comes with the features in one request, kept for as long", async () => {
    const { flags, asked } = flagsOver(() =>
      Promise.resolve({ studio: true, deluxe: true }),
    );
    await Promise.all([flags.on("u1"), flags.deluxe("u1")]);
    await vi.advanceTimersByTimeAsync(ANSWER_LIFETIME_MS - 1);
    expect(await flags.deluxe("u1")).toBe(true);
    expect(asked).toEqual(["u1"]);
  });

  it("from the real SDK: a whole answer without it is off, and one with errors is none", async () => {
    let errorsWhileComputingFlags = false;
    vi.stubGlobal(
      "fetch",
      vi.fn<Fetch>(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              flags: { studio: { key: "studio", enabled: true } },
              errorsWhileComputingFlags,
            }),
            { status: 200 },
          ),
        ),
      ),
    );
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const flags = createPosthogFeatureFlags(CONFIG);
    expect(await flags.deluxe("u1")).toBe(false);
    errorsWhileComputingFlags = true;
    expect(await flags.deluxe("u2")).toBeNull();
    said.mockRestore();
  });
});

describe("the flag stage-slop-endings", () => {
  const FLAG = "stage-slop-endings";
  it("is on for whom it is on for, and is no feature, so no client hears of it", async () => {
    const { flags } = flagsOver((userId) =>
      Promise.resolve({ slop: true, [FLAG]: userId === "asker" }),
    );
    expect(await flags.stagesEndings("asker")).toBe(true);
    expect(await flags.stagesEndings("someone")).toBe(false);
    expect(await flags.on("asker")).toEqual(["slop"]);
  });

  it("is off when PostHog does not know it, says anything but true, is slow or is down", async () => {
    for (const reply of [
      () => Promise.resolve({ slop: true }),
      () => Promise.resolve({ slop: true, [FLAG]: "some" }),
      () => Promise.reject<Reply>(new Error("ECONNREFUSED")),
    ])
      expect(await flagsOver(reply).flags.stagesEndings("u1")).toBe(false);
    const slow = flagsOver(never).flags.stagesEndings("u1");
    await vi.advanceTimersByTimeAsync(ANSWER_WAIT_MS);
    expect(await slow).toBe(false);
  });

  it("switched off, it is off within a minute, in one request with the rest", async () => {
    let on = true;
    const { flags, asked } = flagsOver(() =>
      Promise.resolve({ slop: true, [FLAG]: on }),
    );
    await Promise.all([flags.on("u1"), flags.stagesEndings("u1")]);
    expect(asked).toEqual(["u1"]);
    on = false;
    await vi.advanceTimersByTimeAsync(ANSWER_LIFETIME_MS);
    expect(await flags.stagesEndings("u1")).toBe(false);
  });
});
