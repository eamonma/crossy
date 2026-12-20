// Which phase the TV is in, and how the finish's bloom plays over time. Pure: the clock and the
// letters arrive as data, so every phase is reachable here without waiting minutes for a stall.
import { describe, expect, it } from "vitest";
import { LIFT_MS } from "../../endgame/bloom";
import {
  BLOOM_HOLD_MS,
  BLOOM_UP_MS,
  FINISH_MS,
  WAKE_LETTERS,
  WAKE_WINDOW_MS,
  noteLetter,
  quietFrom,
  stallMs,
  tvBloom,
  tvPhase,
} from "./phase";
import type { PhaseInputs, Quiet } from "./phase";

const T0 = 1_000_000;
/** A 15 by 15 daily's quiet. */
const STALL = stallMs(15, 15);

function at(over: Partial<PhaseInputs>): PhaseInputs {
  return {
    status: "ongoing",
    started: true,
    voteOpen: false,
    quiet: quietFrom(T0),
    stallMs: STALL,
    finishSeenAt: null,
    now: T0,
    ...over,
  };
}

/** The quiet after letters at each of `times`, in a room already under way. */
function letters(from: Quiet, times: readonly number[]): Quiet {
  return times.reduce((q, t) => noteLetter(q, t, true, STALL), from);
}

describe("tvPhase", () => {
  it("is the lobby until the first letter lands", () => {
    expect(tvPhase(at({ started: false }))).toBe("lobby");
  });

  it("is solving once a letter stands", () => {
    expect(tvPhase(at({}))).toBe("solving");
  });

  it("is the vote while a check vote is open, even through a long quiet", () => {
    expect(tvPhase(at({ voteOpen: true }))).toBe("vote");
    expect(tvPhase(at({ voteOpen: true, now: T0 + STALL * 3 }))).toBe("vote");
  });

  it("stalls once the grid's quiet has passed since the last letter, and not a moment before", () => {
    expect(tvPhase(at({ now: T0 + STALL - 1 }))).toBe("solving");
    expect(tvPhase(at({ now: T0 + STALL }))).toBe("stall");
  });

  it("never stalls in the lobby: an empty room is waiting, not stuck", () => {
    expect(tvPhase(at({ started: false, now: T0 + STALL * 5 }))).toBe("lobby");
  });

  it("holds the finish for a while after a finish seen live, then rests", () => {
    const done = at({ status: "completed", finishSeenAt: T0 });
    expect(tvPhase({ ...done, now: T0 })).toBe("finish");
    expect(tvPhase({ ...done, now: T0 + FINISH_MS - 1 })).toBe("finish");
    expect(tvPhase({ ...done, now: T0 + FINISH_MS })).toBe("rest");
  });

  it("opens a room that finished before the TV was watching at rest, with no finish", () => {
    expect(tvPhase(at({ status: "completed", finishSeenAt: null }))).toBe(
      "rest",
    );
  });

  it("rests an abandoned room, and never shows it a lobby", () => {
    expect(tvPhase(at({ status: "abandoned", started: false }))).toBe("rest");
  });
});

describe("stallMs (how long a quiet takes, by the grid's size)", () => {
  it("is a minute for a 5 by 5 mini, two for a 15 by 15 daily, about two and a half for a 21 by 21", () => {
    expect(stallMs(5, 5)).toBe(60_000);
    expect(stallMs(15, 15)).toBe(120_000);
    expect(stallMs(21, 21)).toBe(156_000);
  });

  it("reads the grid's longer side, so a wide grid waits as long as a square one", () => {
    expect(stallMs(21, 15)).toBe(stallMs(21, 21));
    expect(stallMs(15, 21)).toBe(stallMs(21, 21));
  });

  it("grows with the grid and never passes three minutes", () => {
    expect(stallMs(7, 7)).toBeGreaterThan(stallMs(5, 5));
    expect(stallMs(25, 25)).toBe(180_000);
    expect(stallMs(40, 40)).toBe(180_000);
  });
});

describe("the way back from a stall: typing has to pick up, not one stray letter", () => {
  const stalled = T0 + STALL;

  it("holds the open clues through one stray letter, and after it", () => {
    const q = letters(quietFrom(T0), [stalled + 1_000]);
    expect(tvPhase(at({ quiet: q, now: stalled + 1_000 }))).toBe("stall");
    expect(tvPhase(at({ quiet: q, now: stalled + 60_000 }))).toBe("stall");
  });

  it("holds through two letters, however close", () => {
    const q = letters(quietFrom(T0), [stalled + 1_000, stalled + 1_200]);
    expect(tvPhase(at({ quiet: q, now: stalled + 1_200 }))).toBe("stall");
  });

  it("hands the board back on the third letter within half a minute", () => {
    expect(WAKE_LETTERS).toBe(3);
    expect(WAKE_WINDOW_MS).toBe(30_000);
    const t = stalled + 5_000;
    const q = letters(quietFrom(T0), [t, t + 10_000, t + WAKE_WINDOW_MS]);
    expect(tvPhase(at({ quiet: q, now: t + WAKE_WINDOW_MS }))).toBe("solving");
  });

  it("does not hand it back for letters spread wider than the window", () => {
    const t = stalled + 5_000;
    const q = letters(quietFrom(T0), [t, t + 20_000, t + WAKE_WINDOW_MS + 1]);
    expect(tvPhase(at({ quiet: q, now: t + WAKE_WINDOW_MS + 1 }))).toBe(
      "stall",
    );
  });

  it("counts the window from the newest letters: slow letters, then a burst, wakes it", () => {
    const t = stalled + 5_000;
    const slow = letters(quietFrom(T0), [t, t + 40_000, t + 80_000]);
    expect(tvPhase(at({ quiet: slow, now: t + 80_000 }))).toBe("stall");
    const burst = letters(slow, [t + 85_000, t + 90_000]);
    expect(tvPhase(at({ quiet: burst, now: t + 90_000 }))).toBe("solving");
  });

  it("once back, runs the stall from the last letter as before", () => {
    const t = stalled + 5_000;
    const q = letters(quietFrom(T0), [t, t + 1_000, t + 2_000]);
    expect(tvPhase(at({ quiet: q, now: t + 2_000 + STALL - 1 }))).toBe(
      "solving",
    );
    expect(tvPhase(at({ quiet: q, now: t + 2_000 + STALL }))).toBe("stall");
  });

  it("never holds a room that was typing: letters before the quiet ran out keep it solving", () => {
    const q = letters(quietFrom(T0), [T0 + STALL - 1]);
    expect(tvPhase(at({ quiet: q, now: T0 + STALL - 1 }))).toBe("solving");
  });

  it("counts the quiet before a TV's first letter from when it began watching", () => {
    const q = letters(quietFrom(T0), [T0 + STALL + 1]);
    expect(tvPhase(at({ quiet: q, now: T0 + STALL + 1 }))).toBe("stall");
  });

  it("never holds the room's first letter: a lobby that waited is not a stall", () => {
    const q = noteLetter(quietFrom(T0), T0 + STALL * 4, false, STALL);
    expect(tvPhase(at({ quiet: q, now: T0 + STALL * 4 }))).toBe("solving");
  });
});

describe("tvBloom (the endgame's bloom phases, timed for the TV)", () => {
  const end = BLOOM_UP_MS + BLOOM_HOLD_MS;

  it("draws on a finish seen live, lifts after the hold, then is gone", () => {
    expect(tvBloom(T0, T0, false)).toBe("drawing");
    expect(tvBloom(T0, T0 + end - 1, false)).toBe("drawing");
    expect(tvBloom(T0, T0 + end, false)).toBe("lifting");
    expect(tvBloom(T0, T0 + end + LIFT_MS - 1, false)).toBe("lifting");
    expect(tvBloom(T0, T0 + end + LIFT_MS, false)).toBe("gone");
  });

  it("never draws for a room opened finished", () => {
    expect(tvBloom(null, T0, false)).toBe("gone");
  });

  it("under Reduce Motion holds a still bloom and cuts, never lifting", () => {
    expect(tvBloom(T0, T0, true)).toBe("drawing");
    expect(tvBloom(T0, T0 + end - 1, true)).toBe("drawing");
    expect(tvBloom(T0, T0 + end, true)).toBe("gone");
  });

  it("has played out well before the finish gives way to rest", () => {
    expect(end + LIFT_MS).toBeLessThan(FINISH_MS);
  });
});
