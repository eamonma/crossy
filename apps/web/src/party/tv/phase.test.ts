// Which phase the TV is in, and how the finish's bloom plays over time. Pure: the clock arrives as
// data, so every phase is reachable here without waiting a minute for a stall.
import { describe, expect, it } from "vitest";
import { LIFT_MS } from "../../endgame/bloom";
import {
  BLOOM_HOLD_MS,
  BLOOM_UP_MS,
  FINISH_MS,
  STALL_MS,
  tvBloom,
  tvPhase,
} from "./phase";
import type { PhaseInputs } from "./phase";

const T0 = 1_000_000;

function at(over: Partial<PhaseInputs>): PhaseInputs {
  return {
    status: "ongoing",
    started: true,
    voteOpen: false,
    lastLetterAt: T0,
    finishSeenAt: null,
    now: T0,
    ...over,
  };
}

describe("tvPhase", () => {
  it("is the lobby until the first letter lands", () => {
    expect(tvPhase(at({ started: false, lastLetterAt: null }))).toBe("lobby");
  });

  it("is solving once a letter stands", () => {
    expect(tvPhase(at({}))).toBe("solving");
  });

  it("is the vote while a check vote is open, even through a long quiet", () => {
    expect(tvPhase(at({ voteOpen: true }))).toBe("vote");
    expect(tvPhase(at({ voteOpen: true, now: T0 + STALL_MS * 3 }))).toBe(
      "vote",
    );
  });

  it("stalls a minute after the last letter, and not a moment before", () => {
    expect(tvPhase(at({ now: T0 + STALL_MS - 1 }))).toBe("solving");
    expect(tvPhase(at({ now: T0 + STALL_MS }))).toBe("stall");
  });

  it("never stalls in the lobby: an empty room is waiting, not stuck", () => {
    expect(
      tvPhase(
        at({ started: false, lastLetterAt: null, now: T0 + STALL_MS * 5 }),
      ),
    ).toBe("lobby");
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
    expect(
      tvPhase(at({ status: "abandoned", started: false, lastLetterAt: null })),
    ).toBe("rest");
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
