// The finish wake's beats: he lifts, one eye opens, he looks and holds about seven seconds, closes,
// settles. The owner's ruling of 2026-12-14 ("hold for 6 to 8 seconds"), on the live finish and the
// replay's alike. iOS (FinishWakeBeats, CrosstopherWake.swift) and Android (FinishWakeBeats,
// FinishWake.kt) carry the same numbers.
import { describe, expect, it } from "vitest";
import { WAKE_BEATS, WAKE_DONE_MS, wakePhaseAt } from "./wakeBeats";

const at = (phase: string): number =>
  WAKE_BEATS.finish.beats.find(([p]) => p === phase)?.[1] ?? NaN;

describe("the finish wake's beats", () => {
  it("he is awake about seven seconds, inside the owner's six to eight", () => {
    const awake = at("close") - at("waking");
    expect(awake).toBe(7000);
    expect(awake).toBeGreaterThanOrEqual(6000);
    expect(awake).toBeLessThanOrEqual(8000);
  });

  it("runs enter, waking, look, close, leave, in that order, then is done", () => {
    expect(wakePhaseAt(0)).toBe("enter");
    expect(wakePhaseAt(299)).toBe("enter");
    expect(wakePhaseAt(300)).toBe("waking");
    expect(wakePhaseAt(720)).toBe("look");
    expect(wakePhaseAt(7299)).toBe("look");
    expect(wakePhaseAt(7300)).toBe("close");
    expect(wakePhaseAt(7650)).toBe("leave");
    expect(WAKE_DONE_MS).toBe(7950);
    expect(WAKE_DONE_MS).toBeGreaterThan(at("leave"));
  });

  it("keeps the waking, the close and the settle as they were: only the look grew", () => {
    expect(at("look") - at("waking")).toBe(420);
    expect(at("leave") - at("close")).toBe(350);
    expect(WAKE_DONE_MS - at("leave")).toBe(300);
  });
});
