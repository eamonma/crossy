// The recorded reactions' cue (PROTOCOL.md sections 9 and 12; D34): where each plays on the
// board's axis, that play passing over one plays it once, that a jump, a boost or anything but
// play skips it and never piles it up, and the curtain call after the finish, on the wall clock at
// the replay's speed.
import { describe, expect, it } from "vitest";
import {
  CUE_FRAME_GAP_MS,
  ReplayCue,
  reactionPosition,
} from "./replayReactions";
import type { CueFrame, CueLog } from "./replayReactions";
import type { WireReaction } from "./wire";

// Four keystrokes at 0, 1.4, 4 and 7 on the solve clock.
const LOG: CueLog = {
  events: [
    { atSeconds: 0 },
    { atSeconds: 1.4 },
    { atSeconds: 4 },
    { atSeconds: 7 },
  ],
  durationSeconds: 7,
};

const r = (
  afterEvent: number,
  atSeconds: number,
  emoji = "🔥",
): WireReaction => ({
  afterEvent,
  atSeconds,
  userId: "u1",
  emoji,
  cell: 0,
  count: 1,
});

const play = (pos: number, rest: Partial<CueFrame> = {}): CueFrame => ({
  pos,
  playing: true,
  boosted: false,
  finish: false,
  rate: 1,
  ...rest,
});

/** Run frames 16 ms apart and collect what plays, by emoji. */
function run(cue: ReplayCue, frames: CueFrame[], start = 0): string[] {
  const out: string[] = [];
  frames.forEach((f, i) => {
    for (const x of cue.step(f, start + i * 16)) out.push(x.emoji);
  });
  return out;
}

describe("a reaction's place on the board's axis", () => {
  it("follows its keystroke, as far into the step as it was into the gap", () => {
    // After keystroke 1 (lands at 2), 0.6 s into the 2.6 s gap to keystroke 2.
    expect(reactionPosition(LOG, r(1, 2))).toBeCloseTo(2 + 0.6 / 2.6, 9);
  });

  it("plays before the next keystroke even at its time, and halfway into the first step before any", () => {
    expect(reactionPosition(LOG, r(1, 4))).toBeLessThan(3);
    expect(reactionPosition(LOG, r(-1, 0))).toBe(0.5);
  });

  it("sits on its keystroke when the next shares its time", () => {
    const tie: CueLog = {
      events: [{ atSeconds: 0 }, { atSeconds: 0 }],
      durationSeconds: 0,
    };
    expect(reactionPosition(tie, r(0, 0))).toBe(1);
  });
});

describe("the replay cue", () => {
  it("plays each reaction once as forward play passes it", () => {
    const cue = new ReplayCue(LOG, [r(-1, 0, "a"), r(1, 2, "b"), r(2, 5, "c")]);
    const frames = Array.from({ length: 40 }, (_, i) => play(i * 0.1));
    expect(run(cue, frames)).toEqual(["a", "b", "c"]);
  });

  it("skips what a jump passes over: a scrub, a step, a tab back from the background", () => {
    const cue = new ReplayCue(LOG, [r(1, 2, "b"), r(2, 5, "c")]);
    // Play to 1.5, then the board is dragged (not play), then play resumes at 3.5.
    const out = run(cue, [
      play(1.4),
      play(1.5),
      play(1.5, { playing: false }),
      play(3.5),
      play(3.6),
    ]);
    expect(out).toEqual([]);
    // A frame after a long wall gap passes nothing either.
    const later = new ReplayCue(LOG, [r(1, 2, "b")]);
    expect(later.step(play(1.9), 0)).toEqual([]);
    expect(later.step(play(2.5), CUE_FRAME_GAP_MS + 1)).toEqual([]);
  });

  it("skips while play is held at double speed, and plays again once let go", () => {
    const cue = new ReplayCue(LOG, [r(1, 2, "b"), r(2, 5, "c")]);
    const out = run(cue, [
      play(2.0),
      play(2.4, { boosted: true }),
      play(2.8, { boosted: true }),
      play(3.0),
      play(3.4),
    ]);
    expect(out).toEqual(["c"]);
  });

  it("a step back plays nothing, and running the stretch again plays it again, as live", () => {
    const cue = new ReplayCue(LOG, [r(1, 2, "b")]);
    expect(run(cue, [play(2.0), play(2.5), play(1.0)])).toEqual(["b"]);
    expect(run(cue, [play(2.5)], 48)).toEqual(["b"]);
  });
});

describe("the curtain call", () => {
  const curtain = [r(3, 7.5, "x"), r(3, 9.5, "y"), r(3, 10.5, "z")];

  it("plays after the finish lands, at its seconds past the end over the replay's speed", () => {
    const cue = new ReplayCue(LOG, curtain);
    const fired: [string, number][] = [];
    const at = (f: CueFrame, ms: number) => {
      for (const x of cue.step(f, ms)) fired.push([x.emoji, ms]);
    };
    at(play(3.9, { rate: 2 }), 0);
    at(play(4, { rate: 2 }), 16); // the finish lands
    // Then the board rests on the finish the play arrived at; frames keep coming.
    for (let ms = 32; ms <= 2000; ms += 16)
      at(play(4, { playing: false, finish: true, rate: 2 }), ms);
    // At 2x: 0.5 s, 2.5 s and 3.5 s past the end are 250, 1250 and 1750 ms of wall time.
    expect(fired.map(([e]) => e)).toEqual(["x", "y", "z"]);
    expect(fired[0]![1] - 16).toBeGreaterThanOrEqual(250);
    expect(fired[0]![1] - 16).toBeLessThan(250 + 16);
    expect(fired[2]![1] - 16).toBeGreaterThanOrEqual(1750);
  });

  it("stops when the room leaves the finish, and never plays on a room opened already finished", () => {
    const opened = new ReplayCue(LOG, curtain);
    const quiet: string[] = [];
    for (let ms = 0; ms < 3000; ms += 16)
      for (const x of opened.step(
        play(4, { playing: false, finish: false }),
        ms,
      ))
        quiet.push(x.emoji);
    expect(quiet).toEqual([]);

    const cue = new ReplayCue(LOG, curtain);
    const out: string[] = [];
    cue.step(play(3.9), 0);
    for (const x of cue.step(play(4), 16)) out.push(x.emoji);
    for (let ms = 32; ms < 600; ms += 16)
      for (const x of cue.step(play(4, { playing: false, finish: true }), ms))
        out.push(x.emoji);
    // A scrub back into the log: the rest of the curtain call is dropped.
    for (let ms = 600; ms < 5000; ms += 16)
      for (const x of cue.step(play(2, { playing: false }), ms))
        out.push(x.emoji);
    expect(out).toEqual(["x"]);
  });

  it("does not pile up a curtain call the tab slept through", () => {
    const cue = new ReplayCue(LOG, curtain);
    cue.step(play(3.9), 0);
    cue.step(play(4), 16);
    // The tab sleeps for ten seconds, then frames resume at rest on the finish.
    expect(cue.step(play(4, { playing: false, finish: true }), 10_016)).toEqual(
      [],
    );
    expect(cue.step(play(4, { playing: false, finish: true }), 10_032)).toEqual(
      [],
    );
  });
});
