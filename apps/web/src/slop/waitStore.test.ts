// When a waiting room is asked for, and what a press does before the server has heard it (PROTOCOL.md
// section 12e, "When to ask").
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SlopWait } from "@crossy/protocol";
import type { Moment } from "../net/moments";
import type { SlopApi } from "./api";
import { ASK_MS, WaitStore } from "./waitStore";
import { MASK, waiting } from "./slop.test-util";

let now: SlopWait;
let tell: ((moment: Moment) => void) | null;
let pace: number | undefined;
let seen: boolean;
const RUNNING = { can: false, why: "running", nextAt: null, left: 2 };
const ok = <T>(value: T) => Promise.resolve({ ok: true as const, value });
const api = {
  room: vi.fn<SlopApi["room"]>(() => ok({ wait: now, tag: '"1"' })),
  start: vi.fn<SlopApi["start"]>(() => ok(true as const)),
  stop: vi.fn<SlopApi["stop"]>(() => ok(now)),
  keepWords: vi.fn<SlopApi["keepWords"]>(() => ok(true as const)),
  ask: vi.fn<SlopApi["ask"]>(() => ok(now)),
  asking: vi.fn<SlopApi["asking"]>(() => ok(RUNNING)),
};
const made = (): WaitStore =>
  new WaitStore({
    api,
    roomId: "r1",
    you: "mara",
    seen: () => seen,
    moments: (listener, every) => {
      tell = listener;
      pace = every;
      return () => (tell = null);
    },
  });
const flush = () => new Promise((done) => setTimeout(done, 0));
const startOf = (store: WaitStore): number | null | undefined => {
  const state = store.getSnapshot();
  return state.at === "in"
    ? state.wait.people.find(({ userId }) => userId === "mara")!.start
    : undefined;
};

beforeEach(() => {
  vi.clearAllMocks();
  now = waiting({ state: "clues", mask: MASK, entries: 30 });
  seen = true;
  tell = null;
});

describe("asking", () => {
  it("asks every two seconds while it is seen, with the tag of the last answer", async () => {
    const store = made();
    const stop = store.start();
    await flush();
    expect(pace).toBe(2_000);
    expect(ASK_MS).toBe(2_000);
    tell!("tick");
    await flush();
    expect(api.room.mock.calls).toEqual([
      ["r1", null],
      ["r1", '"1"'],
    ]);
    stop();
    expect(tell).toBeNull();
  });

  it("asks nothing for a page opened behind another tab until somebody looks", async () => {
    seen = false;
    const store = made();
    store.start();
    await flush();
    expect(api.room).not.toHaveBeenCalled();
    tell!("look");
    await flush();
    expect(store.getSnapshot().at).toBe("in");
  });

  it("stops once there is a game, and once there is no such room", async () => {
    now = waiting({ state: "ready" }, { gameId: "g1" });
    const landed = made();
    landed.start();
    await flush();
    tell!("tick");
    await flush();
    expect(api.room).toHaveBeenCalledTimes(1);

    api.room.mockResolvedValueOnce({
      ok: false,
      why: "SLOP_NOT_FOUND",
      body: {},
    });
    const gone = made();
    gone.start();
    await flush();
    expect(gone.getSnapshot().at).toBe("gone");
    tell!("tick");
    expect(api.room).toHaveBeenCalledTimes(2);
  });

  it("keeps what shows when the connection drops, and says so until it is back", async () => {
    const store = made();
    await store.look();
    api.room.mockResolvedValueOnce({ ok: false, why: "offline" });
    await store.look();
    expect(store.getSnapshot()).toMatchObject({ at: "in", offline: true });
    api.room.mockResolvedValueOnce({
      ok: true,
      value: { wait: null, tag: '"1"' },
    });
    await store.look();
    expect(store.getSnapshot()).toMatchObject({ at: "in", offline: false });
  });
});

describe("what a person does", () => {
  it("shows a picked square at once, and no older answer takes it back", async () => {
    const store = made();
    await store.look();
    let answer!: (value: Awaited<ReturnType<SlopApi["room"]>>) => void;
    api.room.mockReturnValueOnce(new Promise((done) => (answer = done)));
    const late = store.look();
    store.pick(12);
    expect(startOf(store)).toBe(12);
    await flush();
    answer({ ok: true, value: { wait: now, tag: '"1"' } });
    await late;
    expect(startOf(store)).toBe(12);
    // The next is asked for whole: the tag was of a room without the square.
    await store.look();
    expect(api.room).toHaveBeenLastCalledWith("r1", null);
  });

  it("sends one pick at a time, and the last one last", async () => {
    const store = made();
    await store.look();
    let sent!: () => void;
    api.start.mockReturnValueOnce(
      new Promise((done) => (sent = () => done({ ok: true, value: true }))),
    );
    for (const cell of [1, 2, 3]) store.pick(cell);
    expect(api.start.mock.calls).toEqual([["r1", 1]]);
    sent();
    await flush();
    expect(api.start.mock.calls).toEqual([
      ["r1", 1],
      ["r1", 3],
    ]);
  });

  it("puts the switch back when the words could not be kept", async () => {
    const store = made();
    await store.look();
    api.keepWords.mockResolvedValueOnce({ ok: false, why: "offline" });
    const kept = () => {
      const state = store.getSnapshot();
      return state.at === "in" && state.wait.ask.wordsPrivate;
    };
    const pressed = store.keepWords(true);
    expect(kept()).toBe(true);
    await pressed;
    expect(kept()).toBe(false);
  });

  it("changes the words by stopping what runs and asking in the same room", async () => {
    const store = made();
    await store.look();
    const request = { words: "shrimp law", size: 9, level: "hard" } as const;
    await store.askAgain(request);
    expect(api.stop).toHaveBeenCalledWith("r1");
    expect(api.ask).toHaveBeenCalledWith(request, "r1");
  });

  it("the last of the day's puzzles is not stopped for one that would be refused", async () => {
    const store = made();
    await store.look();
    const nextAt = new Date(Date.now() + 60_000).toISOString();
    api.asking.mockResolvedValueOnce({
      ok: true,
      value: { ...RUNNING, nextAt, left: 0 },
    });
    expect(
      await store.askAgain({ words: "shrimp law", size: 9, level: "hard" }),
    ).toEqual({ ok: false, why: "SLOP_DAY_FULL", body: { nextAt } });
    expect(api.stop).not.toHaveBeenCalled();
    expect(api.ask).not.toHaveBeenCalled();
  });

  it("asks nothing more when the puzzle was finished before the stop", async () => {
    const store = made();
    await store.look();
    api.stop.mockResolvedValueOnce({
      ok: true,
      value: waiting({ state: "ready" }, { gameId: "g1" }),
    });
    await store.askAgain({ words: "shrimp law", size: 9, level: "hard" });
    expect(api.ask).not.toHaveBeenCalled();
    expect(store.getSnapshot()).toMatchObject({ wait: { gameId: "g1" } });
  });

  it("has nothing to stop once a try has ended", async () => {
    now = waiting({ state: "failed", why: "unfinished" });
    const store = made();
    await store.look();
    await store.askAgain({ words: "shrimp law", size: 9, level: "hard" });
    expect(api.stop).not.toHaveBeenCalled();
    expect(api.ask).toHaveBeenCalledTimes(1);
  });
});
