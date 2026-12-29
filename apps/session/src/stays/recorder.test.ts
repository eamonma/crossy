// The record of when people were in a room (DESIGN.md §9, D41): what the recorder keeps, before any actor
// or database. The rule every case serves: a stay never reads as longer than what was seen.

import { describe, expect, it } from "vitest";
import {
  STAY_SEEN_EVERY_MS,
  STAYS_PER_PERSON,
  STAYS_WAITING_MAX,
  StayRecorder,
  stayWindowEnds,
} from "./recorder";
import type { Stay } from "./recorder";

const T = Date.parse("2026-12-26T21:00:00.000Z");
const MIN = 60_000;

/** Take what is waiting and say that it was written. */
function write(stays: StayRecorder): readonly Stay[] {
  const batch = stays.waiting();
  batch.wrote();
  return batch.stays;
}

describe("stayWindowEnds: the limit reactions have (PROTOCOL.md §9)", () => {
  it("has no end while the puzzle is being solved, and is ten minutes after the finish", () => {
    expect(stayWindowEnds("ongoing", null)).toBe(Infinity);
    expect(stayWindowEnds("completed", T)).toBe(T + 10 * MIN);
  });

  it("is over in an abandoned game, and in a finished one of no known time", () => {
    expect(stayWindowEnds("abandoned", null)).toBe(-Infinity);
    expect(stayWindowEnds("completed", null)).toBe(-Infinity);
  });
});

describe("StayRecorder (D41)", () => {
  it("writes a stay once as it opens and once as it ends, at the last moment its person was heard", () => {
    const stays = new StayRecorder(Infinity);
    stays.come("ana", T);
    expect(write(stays)).toEqual([
      {
        userId: "ana",
        cameAt: T,
        seenAt: T,
        wentAt: null,
        utcOffsetMinutes: null,
      },
    ]);
    expect(write(stays)).toEqual([]);
    stays.heard("ana", T + 15_000);
    stays.go("ana");
    expect(write(stays)).toEqual([
      {
        userId: "ana",
        cameAt: T,
        seenAt: T + 15_000,
        wentAt: T + 15_000,
        utcOffsetMinutes: null,
      },
    ]);
    expect(stays.busy).toBe(false);
  });

  it("says again when its person was last seen, a minute at a time, so a crash loses no more", () => {
    const stays = new StayRecorder(Infinity);
    stays.come("ana", T);
    write(stays);
    stays.heard("ana", T + STAY_SEEN_EVERY_MS - 1);
    expect(write(stays)).toEqual([]);
    stays.heard("ana", T + STAY_SEEN_EVERY_MS);
    expect(write(stays)).toEqual([
      {
        userId: "ana",
        cameAt: T,
        seenAt: T + STAY_SEEN_EVERY_MS,
        wentAt: null,
        utcOffsetMinutes: null,
      },
    ]);
    expect(write(stays)).toEqual([]);
  });

  it("makes two stays of somebody who drops and comes back, with the gap between them left open", () => {
    const stays = new StayRecorder(Infinity);
    stays.come("ana", T);
    stays.heard("ana", T + 1000);
    stays.go("ana");
    stays.come("ana", T + 3000);
    expect(write(stays)).toEqual([
      {
        userId: "ana",
        cameAt: T,
        seenAt: T + 1000,
        wentAt: T + 1000,
        utcOffsetMinutes: null,
      },
      {
        userId: "ana",
        cameAt: T + 3000,
        seenAt: T + 3000,
        wentAt: null,
        utcOffsetMinutes: null,
      },
    ]);
  });

  it("D42: keeps the clock of the device a stay began on, and says when it knows none", () => {
    const stays = new StayRecorder(Infinity);
    stays.come("ana", T, -300);
    stays.come("bo", T, null);
    const offsets = () =>
      write(stays).map((s) => [s.userId, s.utcOffsetMinutes]);
    expect(offsets()).toEqual([
      ["ana", -300],
      ["bo", null],
    ]);
    // She lands two hours east: the stay she is on is as it was, and the next has her new clock.
    stays.come("ana", T + 1000, -180);
    stays.go("ana");
    stays.come("ana", T + 2000, -180);
    expect(offsets()).toEqual([
      ["ana", -300],
      ["ana", -180],
    ]);
  });

  it("keeps a person's stays apart when they fall in one millisecond, or the clock steps back", () => {
    const stays = new StayRecorder(Infinity);
    stays.come("ana", T);
    stays.go("ana");
    stays.come("ana", T);
    stays.go("ana");
    stays.come("ana", T - 5000);
    const came = write(stays).map((s) => s.cameAt);
    expect(new Set(came).size).toBe(3);
  });

  it("opens nothing once the window is over, and ends what is open at its end, however late", () => {
    const stays = new StayRecorder(Infinity);
    stays.come("ana", T);
    stays.closesAt(T + 10 * MIN);
    stays.come("bo", T + 10 * MIN - 1);
    stays.come("cy", T + 10 * MIN);
    stays.heard("ana", T + 11 * MIN);
    stays.endIfOver(T + 10 * MIN - 1);
    expect(write(stays).map((s) => s.wentAt)).toEqual([null, null]);
    stays.endIfOver(T + 11 * MIN);
    expect(write(stays)).toEqual([
      {
        userId: "ana",
        cameAt: T,
        seenAt: T + 10 * MIN,
        wentAt: T + 10 * MIN,
        utcOffsetMinutes: null,
      },
      {
        userId: "bo",
        cameAt: T + 10 * MIN - 1,
        seenAt: T + 10 * MIN - 1,
        wentAt: T + 10 * MIN - 1,
        utcOffsetMinutes: null,
      },
    ]);
    expect(stays.busy).toBe(false);
  });

  it("shut: ends every stay where it was last heard, and opens no more", () => {
    const stays = new StayRecorder(Infinity);
    stays.come("ana", T);
    stays.heard("ana", T + 9000);
    stays.shut();
    stays.come("bo", T + 9500);
    expect(write(stays)).toEqual([
      {
        userId: "ana",
        cameAt: T,
        seenAt: T + 9000,
        wentAt: T + 9000,
        utcOffsetMinutes: null,
      },
    ]);
  });

  it("keeps what was not written for the next try, with what has happened since", () => {
    const stays = new StayRecorder(Infinity);
    stays.come("ana", T);
    stays.waiting(); // taken, and its write failed
    stays.heard("ana", T + 2000);
    stays.go("ana");
    expect(write(stays)).toEqual([
      {
        userId: "ana",
        cameAt: T,
        seenAt: T + 2000,
        wentAt: T + 2000,
        utcOffsetMinutes: null,
      },
    ]);
  });

  it("a stay that ends while it is being written is still to be written as ended", () => {
    const stays = new StayRecorder(Infinity);
    stays.come("ana", T);
    const batch = stays.waiting();
    stays.go("ana");
    batch.wrote();
    expect(write(stays)).toEqual([
      {
        userId: "ana",
        cameAt: T,
        seenAt: T,
        wentAt: T,
        utcOffsetMinutes: null,
      },
    ]);
  });

  it("holds a bounded number while nothing can be written, and lets the oldest go", () => {
    const stays = new StayRecorder(Infinity);
    for (let i = 0; i <= STAYS_WAITING_MAX; i++) {
      stays.come(`p${i}`, T + i);
      stays.go(`p${i}`);
    }
    const { stays: left } = stays.waiting();
    expect(left).toHaveLength(STAYS_WAITING_MAX);
    expect(left[0]!.userId).toBe("p1");
  });

  it("keeps a bounded number for one person, so a socket opened over and over fills nothing", () => {
    const stays = new StayRecorder(Infinity);
    let kept = 0;
    for (let i = 0; i < STAYS_PER_PERSON + 5; i++) {
      stays.come("ana", T + i * 10);
      stays.go("ana");
      kept += write(stays).length;
    }
    stays.come("bo", T);
    expect(kept).toBe(STAYS_PER_PERSON);
    expect(write(stays)).toHaveLength(1);
  });
});
