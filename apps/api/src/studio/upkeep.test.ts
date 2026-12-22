// The timer that empties old trash.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UPKEEP_EVERY_MS, startUpkeep } from "./upkeep";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("startUpkeep", () => {
  it("runs at the start and then every hour, until it is stopped", async () => {
    const purge = vi.fn(() => Promise.resolve(0));
    const stop = startUpkeep(purge);
    await vi.advanceTimersByTimeAsync(0);
    expect(purge).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * UPKEEP_EVERY_MS);
    expect(purge).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(2 * UPKEEP_EVERY_MS);
    expect(purge).toHaveBeenCalledTimes(3);
  });

  it("never runs over itself", async () => {
    let finish = (): void => undefined;
    const purge = vi.fn(
      () => new Promise<number>((done) => (finish = () => done(1))),
    );
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const stop = startUpkeep(purge);
    await vi.advanceTimersByTimeAsync(3 * UPKEEP_EVERY_MS);
    expect(purge).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(UPKEEP_EVERY_MS);
    expect(purge).toHaveBeenCalledTimes(2);
    stop();
  });

  it("goes on after a failure, and logs no message (INV-S11)", async () => {
    const heard: unknown[] = [];
    vi.spyOn(console, "error").mockImplementation((...args) => {
      heard.push(...args);
    });
    const purge = vi.fn(() => Promise.reject(new Error("ZQXJK")));
    const stop = startUpkeep(purge);
    await vi.advanceTimersByTimeAsync(UPKEEP_EVERY_MS);
    expect(purge).toHaveBeenCalledTimes(2);
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.join("\n")).not.toContain("ZQXJK");
    stop();
  });
});
