import { describe, expect, it } from "vitest";
import { HOLD_FRAME_MS, HoldStream, holdCount } from "./spam";
import type { ReleaseTarget, StreamTimers } from "./spam";

function fakeTimers(): StreamTimers & { advance(ms: number): void } {
  let now = 0;
  let next = 1;
  const intervals = new Map<
    number,
    { fn: () => void; ms: number; at: number }
  >();
  return {
    setInterval(fn, ms) {
      const id = next++;
      intervals.set(id, { fn, ms, at: now + ms });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let soonest:
          [number, { fn: () => void; ms: number; at: number }] | null = null;
        for (const entry of intervals)
          if (soonest === null || entry[1].at < soonest[1].at) soonest = entry;
        if (soonest === null || soonest[1].at > end) break;
        now = soonest[1].at;
        soonest[1].at += soonest[1].ms;
        soonest[1].fn();
      }
      now = end;
    },
  };
}

function fakeTarget(): ReleaseTarget & {
  emit(type: string, target?: unknown): void;
} {
  const listeners = new Map<string, Set<(e?: { target?: unknown }) => void>>();
  const t: ReleaseTarget & { emit(type: string, target?: unknown): void } = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type, target) {
      for (const fn of [...(listeners.get(type) ?? [])])
        fn({ type, target: target ?? self } as { target?: unknown });
    },
  };
  const self = t;
  return t;
}

describe("holdCount (PROTOCOL.md section 9, the finish spam)", () => {
  it("ramps 1, 2, 2, 3, 5, 8, 11, 17, then holds at 20", () => {
    expect(Array.from({ length: 12 }, (_, i) => holdCount(i))).toEqual([
      1, 2, 2, 3, 5, 8, 11, 17, 20, 20, 20, 20,
    ]);
  });

  it("stays under the 5-frames-a-second limit", () => {
    expect(1000 / HOLD_FRAME_MS).toBeLessThan(5);
  });
});

describe("HoldStream", () => {
  it("a tap is one frame of one sticker", () => {
    const timers = fakeTimers();
    const target = fakeTarget();
    const sent: number[] = [];
    const s = new HoldStream((n) => (sent.push(n), true), timers, target);
    s.start();
    target.emit("pointerup");
    timers.advance(2000);
    expect(sent).toEqual([1]);
    expect(s.running).toBe(false);
  });

  it("a hold streams the ramp every frame until a release anywhere", () => {
    const timers = fakeTimers();
    const target = fakeTarget();
    const sent: number[] = [];
    const s = new HoldStream((n) => (sent.push(n), true), timers, target);
    s.start();
    timers.advance(HOLD_FRAME_MS * 9);
    target.emit("pointercancel");
    timers.advance(HOLD_FRAME_MS * 5);
    expect(sent).toEqual([1, 2, 2, 3, 5, 8, 11, 17, 20, 20]);
  });

  it("a frame the model refused does not move the ramp", () => {
    const timers = fakeTimers();
    const sent: number[] = [];
    let open = true;
    const s = new HoldStream(
      (n) => {
        if (!open) return false;
        sent.push(n);
        return true;
      },
      timers,
      fakeTarget(),
    );
    s.start();
    open = false;
    timers.advance(HOLD_FRAME_MS * 2);
    open = true;
    timers.advance(HOLD_FRAME_MS);
    s.stop();
    expect(sent).toEqual([1, 2]);
  });

  it("losing focus ends a hold, so a held key or finger never streams on its own", () => {
    const timers = fakeTimers();
    const target = fakeTarget();
    const sent: number[] = [];
    const s = new HoldStream((n) => (sent.push(n), true), timers, target);
    s.start();
    timers.advance(HOLD_FRAME_MS);
    // An element's blur heard in the capture phase (a fan's button unmounting) is not the page's.
    target.emit("blur", {});
    timers.advance(HOLD_FRAME_MS);
    target.emit("blur");
    timers.advance(HOLD_FRAME_MS * 4);
    expect(sent).toEqual([1, 2, 2]);
  });
});
