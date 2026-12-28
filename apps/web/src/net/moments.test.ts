// @vitest-environment happy-dom
// The slow read behind a hidden tab's title (PROTOCOL.md section 12d, "When to ask").
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HIDDEN_EVERY_MS,
  HIDDEN_FOR_MS,
  hiddenMoments,
  oneTab,
} from "./moments";

const look = (state: "visible" | "hidden"): void => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
};
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  look("visible");
});
afterEach(() => {
  look("visible");
  vi.useRealTimers();
});

describe("while the tab is hidden", () => {
  it("tells every two minutes for the first hour, and then no more", () => {
    const tell = vi.fn();
    const stop = hiddenMoments(tell);
    vi.advanceTimersByTime(HIDDEN_FOR_MS);
    expect(tell).not.toHaveBeenCalled();
    look("hidden");
    vi.advanceTimersByTime(HIDDEN_EVERY_MS - 1);
    expect(tell).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(tell).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(HIDDEN_FOR_MS - HIDDEN_EVERY_MS);
    expect(tell).toHaveBeenCalledTimes(30);
    vi.advanceTimersByTime(24 * HIDDEN_FOR_MS);
    expect(tell).toHaveBeenCalledTimes(30);
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });

  it("stops when the tab is looked at, and hiding it again starts another hour", () => {
    const tell = vi.fn();
    const stop = hiddenMoments(tell);
    look("hidden");
    vi.advanceTimersByTime(HIDDEN_EVERY_MS);
    look("visible");
    vi.advanceTimersByTime(HIDDEN_FOR_MS);
    expect(tell).toHaveBeenCalledTimes(1);
    look("hidden");
    vi.advanceTimersByTime(2 * HIDDEN_FOR_MS);
    expect(tell).toHaveBeenCalledTimes(31);
    look("visible");
    look("hidden");
    stop();
    vi.advanceTimersByTime(HIDDEN_FOR_MS);
    expect(tell).toHaveBeenCalledTimes(31);
  });

  it("a computer that slept past the hour asks nothing when it wakes", () => {
    const tell = vi.fn();
    const stop = hiddenMoments(tell);
    look("hidden");
    vi.setSystemTime(Date.now() + 2 * HIDDEN_FOR_MS);
    vi.advanceTimersByTime(HIDDEN_EVERY_MS);
    expect(tell).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });

  it("starts in a tab that was opened hidden", () => {
    look("hidden");
    const tell = vi.fn();
    const stop = hiddenMoments(tell);
    vi.advanceTimersByTime(HIDDEN_EVERY_MS);
    expect(tell).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe("one tab of several", () => {
  it("reads: another has nothing to ask until two minutes after anybody's last", () => {
    const one = oneTab("asks", "me");
    const two = oneTab("asks", "me");
    expect(one.mayRead()).toBe(true);
    one.read();
    vi.advanceTimersByTime(HIDDEN_EVERY_MS / 2);
    expect(two.mayRead()).toBe(false);
    vi.advanceTimersByTime(HIDDEN_EVERY_MS / 2);
    expect(one.mayRead()).toBe(true);
    one.read();
    expect(two.mayRead()).toBe(false);
    // It closed.
    vi.advanceTimersByTime(HIDDEN_EVERY_MS);
    expect(two.mayRead()).toBe(true);
  });

  it("each account and each thing read is its own, and a clock put back holds nobody up", () => {
    oneTab("asks", "me").read();
    expect(oneTab("asks", "you").mayRead()).toBe(true);
    expect(oneTab("invitations", "me").mayRead()).toBe(true);
    vi.setSystemTime(Date.now() - 3 * HIDDEN_FOR_MS);
    expect(oneTab("asks", "me").mayRead()).toBe(true);
  });
});
