// The arrival screens' pure rules (docs/design/brand.md, 2026-12-14): the empty rooms list's wake
// and the Lost Plinth's quiet glances, each with its Reduce Motion branch. His body never moves;
// these pick only his expression, his gaze and the gold beside him.
import { describe, expect, it } from "vitest";
import {
  LOST_KINDS,
  alcoveView,
  lostKind,
  lostView,
  nextEmptyPhase,
} from "./arrivals";

describe("the empty rooms list's wake (Quiet Alcove)", () => {
  it("rests asleep beside the lit gold seat, following nothing", () => {
    const view = alcoveView("sleeping", false);
    expect(view.expression).toBe("asleep");
    expect(view.lamp).toBe("on");
    expect(view.followPointer).toBe(false);
    expect(view.gaze).toBeNull();
  });

  it("peeks while New game is hovered or focused, and sleeps again when it is left", () => {
    const peek = nextEmptyPhase("sleeping", "intent", false);
    expect(peek).toBe("peeking");
    expect(alcoveView(peek, false).expression).toBe("peek");
    expect(nextEmptyPhase(peek, "blur", false)).toBe("sleeping");
  });

  it("wakes on start, then settles awake on the gold, which flares", () => {
    const waking = nextEmptyPhase("peeking", "start", false);
    expect(waking).toBe("waking");
    expect(alcoveView(waking, false).expression).toBe("waking");
    const awake = nextEmptyPhase(waking, "settled", false);
    expect(awake).toBe("awake");
    const view = alcoveView(awake, false);
    expect(view.expression).toBe("watching");
    expect(view.lamp).toBe("bright");
    expect(view.gaze).not.toBeNull();
  });

  it("starts once: a second start while waking or awake changes nothing", () => {
    expect(nextEmptyPhase("waking", "start", false)).toBe("waking");
    expect(nextEmptyPhase("awake", "start", false)).toBe("awake");
    expect(nextEmptyPhase("awake", "intent", false)).toBe("awake");
    expect(nextEmptyPhase("waking", "blur", false)).toBe("waking");
  });

  it("under Reduce Motion never peeks, and a start goes straight to awake with his own gaze", () => {
    expect(nextEmptyPhase("sleeping", "intent", true)).toBe("sleeping");
    expect(nextEmptyPhase("sleeping", "start", true)).toBe("awake");
    const view = alcoveView("awake", true);
    expect(view.expression).toBe("watching");
    expect(view.followPointer).toBe(false);
    expect(view.gaze).toBeNull();
  });
});

describe("the Lost Plinth's glances", () => {
  it("names the failure: offline, a failure that may pass, or nothing there", () => {
    expect(lostKind({ retryable: true, offline: true })).toBe("offline");
    expect(lostKind({ retryable: true, offline: false })).toBe("error");
    expect(lostKind({ retryable: false, offline: false })).toBe("notFound");
    // Nothing to retry is nothing there, connection or not.
    expect(lostKind({ retryable: false, offline: true })).toBe("notFound");
  });

  it("always shows no cell beside him and follows nothing", () => {
    for (const kind of LOST_KINDS) {
      for (const reduce of [false, true]) {
        for (const beat of [0, 1, 2, 3, 7]) {
          const view = lostView({ kind, beat, intent: false, reduce });
          expect(view.lamp).toBe("gone");
          expect(view.followPointer).toBe(false);
        }
      }
    }
  });

  it("looks about between beats when motion is allowed, cycling back to where it began", () => {
    for (const kind of LOST_KINDS) {
      const first = lostView({ kind, beat: 0, intent: false, reduce: false });
      const next = lostView({ kind, beat: 1, intent: false, reduce: false });
      expect([next.expression, next.gaze]).not.toEqual([
        first.expression,
        first.gaze,
      ]);
    }
    expect(
      lostView({ kind: "notFound", beat: 0, intent: false, reduce: false }),
    ).toEqual(
      lostView({ kind: "notFound", beat: 4, intent: false, reduce: false }),
    );
  });

  it("perks up toward the button under a hover or focus", () => {
    const view = lostView({
      kind: "error",
      beat: 1,
      intent: true,
      reduce: false,
    });
    expect(view.expression).toBe("watching");
    expect(view.gaze).not.toBeNull();
  });

  it("under Reduce Motion holds one still look per failure, whatever the beat or hover", () => {
    for (const kind of LOST_KINDS) {
      const still = lostView({ kind, beat: 0, intent: false, reduce: true });
      for (const beat of [1, 2, 3]) {
        for (const intent of [false, true]) {
          expect(lostView({ kind, beat, intent, reduce: true })).toEqual(still);
        }
      }
    }
  });
});
