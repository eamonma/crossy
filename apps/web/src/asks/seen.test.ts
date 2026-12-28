// @vitest-environment happy-dom
// Seen once is seen (design/solve/ASKING.md A24): after a reload, and in a second tab.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { askId } from "./waiting";
import { SEEN_KEPT, seenAsks } from "./seen";
import { askBy } from "./fixture";

const greg = askId("g1", askBy("greg", 36, "down"));
beforeEach(() => localStorage.clear());

describe("A24 what has been seen", () => {
  it("A24: is still seen after a reload, by the same account and no other", () => {
    seenAsks("me").add([greg]);
    expect(seenAsks("me").has(greg)).toBe(true);
    expect(seenAsks("you").has(greg)).toBe(false);
  });

  it("A24: asking again is a new ask, and so is another person or another clue", () => {
    const seen = seenAsks("me");
    seen.add([greg]);
    for (const other of [
      askId("g1", askBy("greg", 36, "down", "2026-12-27T20:05:00.000Z")),
      askId("g1", askBy("ana", 36, "down")),
      askId("g1", askBy("greg", 36, "across")),
      askId("g2", askBy("greg", 36, "down")),
    ])
      expect(seen.has(other)).toBe(false);
  });

  it("A24: a second tab hears of it at once", () => {
    const second = seenAsks("me");
    const told = vi.fn();
    const stop = second.subscribe(told);
    seenAsks("me").add([greg]);
    // A browser says so to every tab but the one that wrote.
    window.dispatchEvent(
      new StorageEvent("storage", { key: "crossy:asks-seen" }),
    );
    expect(told).toHaveBeenCalledTimes(1);
    expect(second.has(greg)).toBe(true);
    stop();
  });

  it("A24: keeps the latest and no more, and does without storage", () => {
    const seen = seenAsks("me");
    seen.add([greg]);
    seen.add(Array.from({ length: SEEN_KEPT }, (_, i) => `later-${i}`));
    expect(seenAsks("me").has(greg)).toBe(false);
    expect(seenAsks("me").has("later-0")).toBe(true);
    const refuse = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("full");
      });
    seen.add([greg]);
    expect(seen.has(greg)).toBe(true);
    refuse.mockRestore();
  });

  it("junk in storage is nothing seen", () => {
    localStorage.setItem("crossy:asks-seen", '{"you":"me","ids":"no"}');
    expect(seenAsks("me").has(greg)).toBe(false);
  });
});
