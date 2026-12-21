// The call button's hold and rest (design/solve/FLARE.md F3, F5, F6), over an explicit clock.
import { describe, expect, it } from "vitest";
import {
  FLARE_HOLD_MS,
  FLARE_REST_MS,
  HOLD_IDLE,
  holdStep,
  holdProgress,
} from "./hold";
import type { HoldState } from "./hold";

function run(
  events: readonly Parameters<typeof holdStep>[1][],
  from: HoldState = HOLD_IDLE,
) {
  let state = from;
  let sends = 0;
  let hints = 0;
  for (const e of events) {
    const out = holdStep(state, e);
    state = out.state;
    if (out.send) sends += 1;
    if (out.hint) hints += 1;
  }
  return { state, sends, hints };
}

describe("F3 hold to send", () => {
  it("F3: the timings are about half a second to send and eight seconds to rest", () => {
    expect(FLARE_HOLD_MS).toBe(500);
    expect(FLARE_REST_MS).toBe(8000);
  });

  it("F3: a plain tap sends nothing and shows the hold hint", () => {
    const r = run([
      { type: "press", at: 0 },
      { type: "release", at: 90 },
    ]);
    expect(r.sends).toBe(0);
    expect(r.hints).toBe(1);
    expect(r.state.kind).toBe("idle");
  });

  it("F3: a hold of 500 ms sends exactly one flare", () => {
    const r = run([
      { type: "press", at: 0 },
      { type: "elapsed", at: 500 },
      { type: "elapsed", at: 520 },
      { type: "release", at: 900 },
    ]);
    expect(r.sends).toBe(1);
    expect(r.hints).toBe(0);
    expect(r.state).toEqual({ kind: "resting", until: 500 + FLARE_REST_MS });
  });

  it("F3: an early release sends nothing, even after a long press", () => {
    const r = run([
      { type: "press", at: 0 },
      { type: "elapsed", at: 499 },
      { type: "release", at: 499 },
      { type: "elapsed", at: 600 },
    ]);
    expect(r.sends).toBe(0);
    expect(r.state.kind).toBe("idle");
  });

  it("F3: a cancelled hold (pointer lost, the button leaving) sends nothing and no hint", () => {
    const r = run([
      { type: "press", at: 0 },
      { type: "cancel", at: 200 },
      { type: "elapsed", at: 500 },
    ]);
    expect(r.sends).toBe(0);
    expect(r.hints).toBe(0);
  });

  it("F3: an assistive activation sends at once, with no hold", () => {
    const r = run([{ type: "activate", at: 0 }]);
    expect(r.sends).toBe(1);
    expect(r.state).toEqual({ kind: "resting", until: FLARE_REST_MS });
  });

  it("F3: the fill tracks the hold, 0 at the press to 1 at the send", () => {
    const holding: HoldState = { kind: "holding", since: 1000 };
    expect(holdProgress(holding, 1000)).toBe(0);
    expect(holdProgress(holding, 1250)).toBeCloseTo(0.5);
    expect(holdProgress(holding, 2000)).toBe(1);
    expect(holdProgress(HOLD_IDLE, 2000)).toBe(0);
  });
});

describe("F5 the rest after sending", () => {
  it("F5: no second send while resting, by hold or by activation", () => {
    const r = run([
      { type: "activate", at: 0 },
      { type: "press", at: 1000 },
      { type: "elapsed", at: 1600 },
      { type: "release", at: 1700 },
      { type: "activate", at: 7900 },
    ]);
    expect(r.sends).toBe(1);
    expect(r.hints).toBe(0);
  });

  it("F5: the rest ends after eight seconds and the button sends again", () => {
    const r = run([
      { type: "activate", at: 0 },
      { type: "elapsed", at: 8000 },
      { type: "press", at: 8100 },
      { type: "elapsed", at: 8600 },
    ]);
    expect(r.sends).toBe(2);
  });

  it("F5: a press held across the end of the rest does not send by itself", () => {
    const r = run([
      { type: "activate", at: 0 },
      { type: "press", at: 7800 },
      { type: "elapsed", at: 8000 },
      { type: "elapsed", at: 8400 },
    ]);
    expect(r.sends).toBe(1);
    expect(r.state.kind).toBe("idle");
  });
});
