// The room clock the header and the party view render (DESIGN.md section 2 and D29;
// design/post-game/SITTINGS.md "Presentation"). Before completion it is the live timer, wall time
// since the first fill, which never stops; once the room completes, the frozen stats lead and the
// headline is ACTIVE time, the same number the analysis and the other clients' facts sheets show.
import { describe, expect, it } from "vitest";
import type { Stats } from "@crossy/protocol";
import { roomClockSeconds, roomClockTicks } from "./gameTime";

const T0 = "2026-07-16T19:00:00.000Z";
const at = (offsetSeconds: number): string =>
  new Date(Date.parse(T0) + offsetSeconds * 1000).toISOString();
const nowAt = (offsetSeconds: number): number =>
  Date.parse(T0) + offsetSeconds * 1000;

function stats(overrides: Partial<Stats> = {}): Stats {
  return {
    solveTimeSeconds: 0,
    totalEvents: 0,
    participantCount: 2,
    checkCount: 0,
    ...overrides,
  };
}

describe("roomClockSeconds (D29: active time is the headline once the room is done)", () => {
  it("reads 0 before the first fill (D15: the timer starts at first fill)", () => {
    const room = {
      firstFillAt: null,
      completedAt: null,
      abandonedAt: null,
      stats: null,
    };
    expect(roomClockSeconds(room, nowAt(500))).toBe(0);
    expect(roomClockTicks(room)).toBe(false);
  });

  it("one sitting, ongoing: ticks off wall time since the first fill", () => {
    const room = {
      firstFillAt: T0,
      completedAt: null,
      abandonedAt: null,
      stats: null,
    };
    expect(roomClockSeconds(room, nowAt(754.9))).toBe(754);
    expect(roomClockTicks(room)).toBe(true);
  });

  it("one sitting, completed: the stats' active time, equal to the wall span (D29 identity)", () => {
    const room = {
      firstFillAt: T0,
      completedAt: at(1969),
      abandonedAt: null,
      stats: stats({
        solveTimeSeconds: 1969,
        activeSolveSeconds: 1969,
        sittingCount: 1,
      }),
    };
    expect(roomClockSeconds(room, nowAt(99_999))).toBe(1969);
    expect(roomClockTicks(room)).toBe(false);
  });

  it("two sittings with an overnight gap, completed: the active time, never the wall span (D29)", () => {
    // 32:49 of solving across two evenings, 20:33:11 on the wall: the header must agree with the
    // analysis beside it, so it reads the active seconds the session froze at completion.
    const room = {
      firstFillAt: T0,
      completedAt: at(73_991),
      abandonedAt: null,
      stats: stats({
        solveTimeSeconds: 73_991,
        activeSolveSeconds: 1969,
        sittingCount: 2,
      }),
    };
    expect(roomClockSeconds(room, nowAt(200_000))).toBe(1969);
    expect(roomClockTicks(room)).toBe(false);
  });

  it("a completed room whose stats predate sittings falls back to the wall-clock solve time (PROTOCOL §4)", () => {
    const room = {
      firstFillAt: T0,
      completedAt: at(1200),
      abandonedAt: null,
      stats: stats({ solveTimeSeconds: 1200 }),
    };
    expect(roomClockSeconds(room, nowAt(5000))).toBe(1200);
  });

  it("an ongoing second sitting is the live timer: wall time since the first fill, because the live timer never stops (DESIGN.md section 2) and the wire carries no active time before completion (PROTOCOL §4)", () => {
    // Evening one ran 0..1500s, the room slept, evening two began at 72_000s; now is 72_600s.
    const room = {
      firstFillAt: T0,
      completedAt: null,
      abandonedAt: null,
      stats: null,
    };
    expect(roomClockSeconds(room, nowAt(72_600))).toBe(72_600);
    expect(roomClockTicks(room)).toBe(true);
  });

  it("an abandoned room freezes at the moment the host ended it, never ticking on (iOS and Android AmbientClock)", () => {
    const room = {
      firstFillAt: T0,
      completedAt: null,
      abandonedAt: at(600),
      stats: null,
    };
    expect(roomClockSeconds(room, nowAt(99_999))).toBe(600);
    expect(roomClockTicks(room)).toBe(false);
  });

  it("a completed room whose stats have not landed freezes at the completion instant", () => {
    const room = {
      firstFillAt: T0,
      completedAt: at(321),
      abandonedAt: null,
      stats: null,
    };
    expect(roomClockSeconds(room, nowAt(99_999))).toBe(321);
    expect(roomClockTicks(room)).toBe(false);
  });

  it("a malformed active time falls back too, never a NaN headline", () => {
    expect(
      roomClockSeconds(
        {
          firstFillAt: T0,
          completedAt: at(2272),
          abandonedAt: null,
          stats: stats({
            solveTimeSeconds: 2272,
            activeSolveSeconds: Number.NaN,
          }),
        },
        nowAt(9999),
      ),
    ).toBe(2272);
  });

  it("keeps an active time of zero: it is a value, not absence", () => {
    expect(
      roomClockSeconds(
        {
          firstFillAt: T0,
          completedAt: at(5),
          abandonedAt: null,
          stats: stats({ solveTimeSeconds: 5, activeSolveSeconds: 0 }),
        },
        nowAt(9999),
      ),
    ).toBe(0);
  });

  it("clock skew never shows a negative time", () => {
    const room = {
      firstFillAt: T0,
      completedAt: null,
      abandonedAt: null,
      stats: null,
    };
    expect(roomClockSeconds(room, nowAt(-5))).toBe(0);
  });
});
