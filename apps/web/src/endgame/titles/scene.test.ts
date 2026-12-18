// Where the reveal plays and how (design/post-game/ENDGAME-SURFACE.md 2.8 rules 14 and 17, ENDGAME.md
// 5.9 "Where it shows"). A room with a TV: the TV plays it big and the phones stay quiet, but for
// their owner's buzz in the beat and their colour at their name. Together remotely: each screen is
// its own stage, on the same clock from the finish. Later, alone: the same sequence the first time
// the room is opened, with a shorter beat and no buzz. No titles, or a room opened again: nothing.
import { describe, expect, it } from "vitest";
import { CAST, DAILY, nameOf } from "./fixture.test-util";
import { buzzOf, sceneFor } from "./scene";
import { TIMING, buildSequence, positionAt } from "./sequence";

describe("which screen stages the reveal", () => {
  it("the TV stages a finish it saw land, and nothing for a room it opened finished", () => {
    expect(
      sceneFor({
        surface: "tv",
        live: true,
        tvInRoom: true,
        seen: false,
        solo: false,
      }),
    ).toEqual({
      role: "stage",
      beat: TIMING.beat,
      first: TIMING.liveFirst,
      buzz: false,
    });
    expect(
      sceneFor({
        surface: "tv",
        live: false,
        tvInRoom: true,
        seen: false,
        solo: false,
      }),
    ).toBeNull();
  });

  it("a phone in a room with a TV stays quiet, with its owner's buzz", () => {
    expect(
      sceneFor({
        surface: "page",
        live: true,
        tvInRoom: true,
        seen: false,
        solo: false,
      }),
    ).toEqual({
      role: "quiet",
      beat: TIMING.beat,
      first: TIMING.liveFirst,
      buzz: true,
    });
  });

  it("together remotely, every page is its own stage on the finish's clock", () => {
    expect(
      sceneFor({
        surface: "page",
        live: true,
        tvInRoom: false,
        seen: false,
        solo: false,
      }),
    ).toEqual({
      role: "stage",
      beat: TIMING.beat,
      first: TIMING.liveFirst,
      buzz: true,
    });
  });

  it("later, alone: the first opening plays it with a shorter beat and no buzz; after that, nothing", () => {
    expect(
      sceneFor({
        surface: "page",
        live: false,
        tvInRoom: false,
        seen: false,
        solo: false,
      }),
    ).toEqual({
      role: "stage",
      beat: TIMING.laterBeat,
      first: TIMING.laterFirst,
      buzz: false,
    });
    expect(
      sceneFor({
        surface: "page",
        live: false,
        tvInRoom: true,
        seen: true,
        solo: false,
      }),
    ).toBeNull();
  });

  it("solo stages it with no buzz: there was never anyone to keep it from", () => {
    expect(
      sceneFor({
        surface: "page",
        live: true,
        tvInRoom: false,
        seen: false,
        solo: true,
      })?.buzz,
    ).toBe(false);
  });
});

describe("the buzz", () => {
  const seq = buildSequence({
    titles: DAILY,
    solo: false,
    beat: TIMING.beat,
    first: TIMING.liveFirst,
    closing: "We solved it.",
    cast: CAST,
    nameOf,
  })!;

  it("taps only the named person's phone, in the beat, before anyone else knows", () => {
    const feat = seq.cards[0]!;
    const beat = feat.steps.find((s) => s.step === "beat")!;
    const mid = positionAt(seq, (beat.start + beat.end) / 2);
    expect(buzzOf(mid, "ann")).toBe(true);
    expect(buzzOf(mid, "bo")).toBe(false);
    const name = feat.steps.find((s) => s.step === "name")!;
    expect(buzzOf(positionAt(seq, name.start + 0.1), "ann")).toBe(false);
  });

  it("the room's moment buzzes nobody", () => {
    const room = seq.cards[3]!;
    const beat = room.steps.find((s) => s.step === "beat")!;
    const mid = positionAt(seq, (beat.start + beat.end) / 2);
    for (const self of CAST) expect(buzzOf(mid, self)).toBe(false);
  });
});
