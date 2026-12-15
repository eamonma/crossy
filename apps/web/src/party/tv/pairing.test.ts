// The pairing screen's loop (PROTOCOL.md §12b steps 1 and 3): ask for a code, show it, poll every
// 2 s until a member redeems it from inside the room, then hand the seat over. A spent or expired
// code (the poll's 404) is replaced by a new one; a rate limit waits out its Retry-After; a TV that
// cannot reach the API says so and tries again. A fake clock and a scripted API stand in.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SCREEN_POLL_INTERVAL_MS } from "@crossy/protocol";
import { createPairing } from "./pairing";
import type { PairingClock, PairingLoop } from "./pairing";
import type { StoredSeat } from "./seatStorage";

let ms = 0;
let timers: { id: number; at: number; fn: () => void }[] = [];
let nextId = 1;
const clock: PairingClock = {
  setTimeout(fn, delay) {
    const id = nextId++;
    timers.push({ id, at: ms + delay, fn });
    return id;
  },
  clearTimeout(id) {
    timers = timers.filter((t) => t.id !== id);
  },
};

const flush = () => new Promise((r) => setTimeout(r, 0));

/** Advance the clock, firing due timers and letting their fetches settle. */
async function advance(by: number): Promise<void> {
  const end = ms + by;
  for (;;) {
    await flush();
    const due = timers
      .filter((t) => t.at <= end)
      .sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    timers = timers.filter((t) => t !== due);
    ms = due.at;
    due.fn();
  }
  ms = end;
  await flush();
}

const SECRET = "p".repeat(43);
const TOKEN = "k".repeat(43);
const pairing = (n: number, code: string) => ({
  pairingId: `00000000-0000-4000-8000-00000000000${n}`,
  code,
  pollSecret: SECRET,
  expiresAt: "2026-12-15T20:10:00.000Z",
});
const json = (status: number, b: unknown, h?: Record<string, string>) =>
  new Response(JSON.stringify(b), { status, headers: h ?? {} });

let answers: Record<string, (() => Response)[]>;
let calls: string[];
const fetchFn = (url: string) => {
  calls.push(url);
  const key = url.endsWith("/screens") ? "mint" : "poll";
  const next = answers[key]!.shift();
  return next
    ? Promise.resolve(next())
    : Promise.reject(new Error(`no answer for ${key}`));
};

let paired: StoredSeat[];
let loop: PairingLoop;
const start = () => {
  loop = createPairing({
    apiBase: "https://api.example",
    fetch: fetchFn,
    clock,
    onPaired: (s) => paired.push(s),
  });
};

beforeEach(() => {
  ms = 0;
  timers = [];
  calls = [];
  paired = [];
  answers = { mint: [], poll: [] };
});
afterEach(() => loop?.dispose());

const pending = () => json(200, { status: "pending", expiresAt: "x" });

describe("the pairing loop", () => {
  it("shows the code it was given, polls every 2 s, and hands over the seat once redeemed", async () => {
    answers.mint = [() => json(201, pairing(1, "ABC347"))];
    answers.poll = [
      pending,
      pending,
      () =>
        json(200, {
          status: "paired",
          gameId: "g-1",
          seatId: "s-1",
          token: TOKEN,
          expiresAt: "y",
        }),
    ];
    start();
    expect(loop.view()).toEqual({ kind: "asking" });
    await advance(0);
    expect(loop.view()).toEqual({ kind: "showing", code: "ABC347" });
    await advance(SCREEN_POLL_INTERVAL_MS - 1);
    expect(calls.filter((c) => c.endsWith("/poll"))).toHaveLength(0);
    await advance(1);
    expect(calls.filter((c) => c.endsWith("/poll"))).toHaveLength(1);
    await advance(2 * SCREEN_POLL_INTERVAL_MS);
    expect(paired).toEqual([{ gameId: "g-1", seatId: "s-1", token: TOKEN }]);
    expect(loop.view()).toEqual({ kind: "paired" });
    // Once paired the loop is done: nothing more is asked.
    const asked = calls.length;
    await advance(60_000);
    expect(calls.length).toBe(asked);
  });

  it("replaces a code the poll says is spent or expired with a new one", async () => {
    answers.mint = [
      () => json(201, pairing(1, "ABC347")),
      () => json(201, pairing(2, "XYZ479")),
    ];
    answers.poll = [() => json(404, { error: "SCREEN_PAIRING_NOT_FOUND" })];
    start();
    await advance(SCREEN_POLL_INTERVAL_MS);
    expect(loop.view()).toEqual({ kind: "showing", code: "XYZ479" });
  });

  it("waits out a rate-limited poll by its Retry-After", async () => {
    answers.mint = [() => json(201, pairing(1, "ABC347"))];
    answers.poll = [
      () => json(429, { error: "RATE_LIMITED" }, { "retry-after": "10" }),
      pending,
    ];
    start();
    await advance(SCREEN_POLL_INTERVAL_MS);
    const polls = () => calls.filter((c) => c.endsWith("/poll")).length;
    expect(polls()).toBe(1);
    await advance(9_000);
    expect(polls()).toBe(1);
    await advance(1_000);
    expect(polls()).toBe(2);
  });

  it("says it is offline when no code comes, and tries again", async () => {
    answers.mint = [
      () => json(503, {}),
      () => json(429, { error: "RATE_LIMITED" }, { "retry-after": "30" }),
      () => json(201, pairing(1, "ABC347")),
    ];
    start();
    await advance(0);
    expect(loop.view()).toEqual({ kind: "offline" });
    await advance(5_000);
    expect(loop.view()).toEqual({ kind: "offline" });
    await advance(29_000);
    expect(loop.view()).toEqual({ kind: "offline" });
    await advance(1_000);
    expect(loop.view()).toEqual({ kind: "showing", code: "ABC347" });
  });

  it("keeps the code on screen through a failed poll", async () => {
    answers.mint = [() => json(201, pairing(1, "ABC347"))];
    answers.poll = [() => json(500, {}), pending];
    start();
    await advance(2 * SCREEN_POLL_INTERVAL_MS);
    expect(loop.view()).toEqual({ kind: "showing", code: "ABC347" });
    expect(calls.filter((c) => c.endsWith("/poll"))).toHaveLength(2);
  });

  it("stops asking once disposed, and never reports a late answer", async () => {
    answers.mint = [() => json(201, pairing(1, "ABC347"))];
    start();
    loop.dispose();
    await advance(10_000);
    expect(paired).toEqual([]);
    expect(calls.filter((c) => c.endsWith("/poll"))).toHaveLength(0);
  });
});
