// @vitest-environment happy-dom
// The arrival screens' clocks: the empty list's wake hands over to New game only once he is
// awake (at once under Reduce Motion), and the Lost Plinth's glances tick only with motion
// allowed and the page in view.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AWAKE_HOLD_MS, LOST_BEAT_MS, WAKE_BEAT_MS } from "./arrivals";
import type { LostKind } from "./arrivals";
import { useEmptyWake } from "./useEmptyWake";
import { useLostBeat } from "./useLostBeat";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

type Wake = ReturnType<typeof useEmptyWake>;

function mountWake(reduce: boolean, onStarted: () => void): () => Wake {
  let latest: Wake | null = null;
  function Probe() {
    latest = useEmptyWake(reduce, onStarted);
    return null;
  }
  act(() => root.render(<Probe />));
  return () => latest!;
}

describe("useEmptyWake", () => {
  it("peeks on intent, wakes on start, and starts the game once he has settled awake", () => {
    const started = vi.fn();
    const wake = mountWake(false, started);
    expect(wake().phase).toBe("sleeping");

    act(() => wake().onIntent());
    expect(wake().phase).toBe("peeking");

    act(() => wake().onStart());
    expect(wake().phase).toBe("waking");
    expect(started).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(WAKE_BEAT_MS));
    expect(wake().phase).toBe("awake");
    expect(started).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(AWAKE_HOLD_MS));
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("ignores a second press while he wakes", () => {
    const started = vi.fn();
    const wake = mountWake(false, started);
    act(() => wake().onStart());
    act(() => wake().onStart());
    act(() => vi.advanceTimersByTime(WAKE_BEAT_MS + AWAKE_HOLD_MS));
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("under Reduce Motion never peeks, and starts at once, awake", () => {
    const started = vi.fn();
    const wake = mountWake(true, started);
    act(() => wake().onIntent());
    expect(wake().phase).toBe("sleeping");
    act(() => wake().onStart());
    expect(wake().phase).toBe("awake");
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("starts nothing after it is gone", () => {
    const started = vi.fn();
    const wake = mountWake(false, started);
    act(() => wake().onStart());
    act(() => root.unmount());
    root = createRoot(host);
    vi.advanceTimersByTime(WAKE_BEAT_MS + AWAKE_HOLD_MS);
    expect(started).not.toHaveBeenCalled();
  });
});

function mountBeat(kind: LostKind, reduce: boolean): () => number {
  let latest = -1;
  function Probe({ k }: { k: LostKind }) {
    latest = useLostBeat(k, reduce);
    return null;
  }
  act(() => root.render(<Probe k={kind} />));
  return () => latest;
}

describe("useLostBeat", () => {
  it("ticks a beat at a time with motion allowed", () => {
    const beat = mountBeat("notFound", false);
    expect(beat()).toBe(0);
    act(() => vi.advanceTimersByTime(LOST_BEAT_MS));
    expect(beat()).toBe(1);
    act(() => vi.advanceTimersByTime(LOST_BEAT_MS * 2));
    expect(beat()).toBe(3);
  });

  it("holds still under Reduce Motion", () => {
    const beat = mountBeat("offline", true);
    act(() => vi.advanceTimersByTime(LOST_BEAT_MS * 5));
    expect(beat()).toBe(0);
  });

  it("holds still while the page is hidden", () => {
    const beat = mountBeat("error", false);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    act(() => vi.advanceTimersByTime(LOST_BEAT_MS * 3));
    expect(beat()).toBe(0);
    hidden.mockReturnValue(false);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    act(() => vi.advanceTimersByTime(LOST_BEAT_MS));
    expect(beat()).toBe(1);
    hidden.mockRestore();
  });

  it("starts over when the failure changes", () => {
    let latest = -1;
    function Probe({ k }: { k: LostKind }) {
      latest = useLostBeat(k, false);
      return null;
    }
    act(() => root.render(<Probe k="error" />));
    act(() => vi.advanceTimersByTime(LOST_BEAT_MS * 2));
    expect(latest).toBe(2);
    act(() => root.render(<Probe k="offline" />));
    expect(latest).toBe(0);
  });
});
