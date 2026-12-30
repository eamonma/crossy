// A browser whose maker does not know it yet (PROTOCOL.md section 12d, "In a browser"). That one registered
// lately is not forgotten is devices.test.ts's, which has a database.
import { describe, expect, it, vi } from "vitest";
import type { Device } from "@crossy/protocol";
import type { Pushed } from "../crews/push";
import { AGAIN_AFTER_MS, sendWithPatience } from "./again";
import { createPauses } from "./pauses";

const keys = { p256dh: "p", auth: "a" };
const browser = (n: number) =>
  ({
    platform: "web",
    token: `https://web.push.apple.com/${n}`,
    keys,
  }) as const;
const iphone = {
  token: "ab".repeat(32),
  environment: "production",
} as const;

/** A session that answers in turn, and a table where `young` were registered lately. */
function world(young: readonly Device[], ...answers: Partial<Pushed>[]) {
  const asked: { devices: readonly Device[]; again: boolean }[] = [];
  const pauses: number[] = [];
  const looked = vi.fn((addresses: readonly string[]) =>
    Promise.resolve(
      young.map(({ token }) => token).filter((one) => addresses.includes(one)),
    ),
  );
  const run = (devices: readonly Device[]) =>
    sendWithPatience({
      devices,
      send: (to, again) => {
        const answer = answers[asked.push({ devices: to, again }) - 1] ?? {};
        return Promise.resolve({ sent: 0, failed: 0, dead: [], ...answer });
      },
      registeredLately: looked,
      pause: (ms) => {
        pauses.push(ms);
        return Promise.resolve();
      },
    });
  return { run, asked, pauses, looked };
}

describe("a browser that has just been registered, and is said to be gone", () => {
  it("is sent to again some seconds later, and it alone", async () => {
    const [young, old] = [browser(1), browser(2)];
    const { run, asked, pauses } = world(
      [young],
      { sent: 1, dead: [young.token, old.token] },
      { sent: 1 },
    );
    expect(await run([iphone, young, old])).toEqual({
      sent: 2,
      failed: 0,
      dead: [old.token],
    });
    expect(asked).toEqual([
      { devices: [iphone, young, old], again: false },
      { devices: [young], again: true },
    ]);
    expect(pauses).toEqual([AGAIN_AFTER_MS[0]]);
  });

  it("is sent to twice more at most, which is longer than ten seconds", async () => {
    const young = browser(1);
    const dead = { dead: [young.token] };
    const { run, asked, pauses } = world([young], dead, dead, dead, dead);
    expect(await run([young])).toEqual({ sent: 0, failed: 0, ...dead });
    expect(asked).toHaveLength(3);
    expect(pauses).toEqual(AGAIN_AFTER_MS);
    expect(pauses.reduce((sum, ms) => sum + ms)).toBeGreaterThan(10_000);
  });

  it("is not sent to again when it failed: only gone is a sign of being new", async () => {
    const { run, asked } = world([browser(1)], { failed: 1 });
    expect(await run([browser(1)])).toEqual({ sent: 0, failed: 1, dead: [] });
    expect(asked).toHaveLength(1);
  });
});

it("an older browser and a phone that are gone are gone at once, and no phone is looked up", async () => {
  const old = world([], { dead: [browser(1).token] });
  await old.run([browser(1)]);
  expect(old.asked).toHaveLength(1);
  expect(old.pauses).toEqual([]);
  const phone = world([], { dead: [iphone.token] });
  expect((await phone.run([iphone, browser(1)])).dead).toEqual([iphone.token]);
  expect(phone.asked).toHaveLength(1);
  expect(phone.looked).not.toHaveBeenCalled();
});

describe("a pause", () => {
  it("ends by the clock, or at once for work that is being finished", async () => {
    const pauses = createPauses();
    await pauses.pause(1);
    const long = pauses.pause(60 * 60_000);
    let next = false;
    await pauses.without(async () => {
      await long;
      // One that begins while it is being finished.
      await pauses.pause(60 * 60_000);
      next = true;
    });
    expect(next).toBe(true);
    vi.useFakeTimers();
    let over = false;
    void pauses.pause(1_000).then(() => (over = true));
    await vi.advanceTimersByTimeAsync(999);
    expect(over).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(over).toBe(true);
    vi.useRealTimers();
  });
});
