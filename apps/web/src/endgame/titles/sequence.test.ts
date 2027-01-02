// The reveal's order and clock (design/post-game/ENDGAME.md section 5.9). Titles play in the order
// the server sends them, the rarest last, never re-sorted: people are never ranked
// (ENDGAME-SURFACE.md 2.8 rule 19), and every title gets the same steps. One title is a delayed
// reveal: its name, then its line (the deed) each for its reading time (0.5 s plus its words at 2.8
// a second, 1.6 to 4.5 s), a held beat (1 s; 0.4 s played again), then who it is for 1.5 s.
// Alone it flips: the line, the beat, then the name of the title. After the last title, the
// closing line. A room with no titles has no reveal.
import { describe, expect, it } from "vitest";
import { CAST, DAILY, SOLO, nameOf } from "./fixture.test-util";
import {
  SWELL,
  TIMING,
  buildSequence,
  cuesOf,
  positionAt,
  readFor,
} from "./sequence";
import type { Sequence } from "./sequence";

const daily = (beat: number = TIMING.beat): Sequence =>
  buildSequence({
    titles: DAILY,
    solo: false,
    beat,
    first: TIMING.liveFirst,
    closing: "We solved the puzzle.",
    cast: CAST,
    nameOf,
  })!;

const stepsOf = (seq: Sequence) =>
  seq.cards
    .filter((c) => c.kind === "reveal")
    .map((c) => c.steps.map((s) => s.step));

describe("the order is the server's (ENDGAME.md 5.9; rule 19, no ranking)", () => {
  it("plays every title in the order sent, never re-sorting by moment or person", () => {
    const seq = daily();
    expect(
      seq.cards.filter((c) => c.kind === "reveal").map((c) => c.title),
    ).toEqual(DAILY.map((t) => t.name));
  });

  it("ends on the closing line, naming the whole cast", () => {
    const last = daily().cards.at(-1)!;
    expect(last.kind).toBe("closing");
    expect(last.title).toBe("We solved the puzzle.");
    expect(last.userIds).toEqual(CAST);
  });

  it("a room with no titles has no reveal: the endgame is as it was", () => {
    expect(
      buildSequence({
        titles: [],
        solo: false,
        beat: TIMING.beat,
        first: TIMING.liveFirst,
        closing: "We solved the puzzle.",
        cast: CAST,
        nameOf,
      }),
    ).toBeNull();
  });
});

describe("nobody is asked to guess: the title, the deed, a neutral beat, then the name", () => {
  it("gives every title the same four steps in that order", () => {
    for (const steps of stepsOf(daily()))
      expect(steps).toEqual(["title", "deed", "beat", "name"]);
  });

  it("stands the title and the deed their reading time, the beat 1 s and the name 1.5 s", () => {
    const seq = daily();
    seq.cards
      .filter((c) => c.kind === "reveal")
      .forEach((card, i) => {
        const len = (step: string) => {
          const s = card.steps.find((x) => x.step === step)!;
          return s.end - s.start;
        };
        expect(len("title")).toBeCloseTo(readFor(DAILY[i]!.name), 5);
        expect(len("deed")).toBeCloseTo(readFor(DAILY[i]!.line), 5);
        expect(len("beat")).toBeCloseTo(1, 6);
        expect(len("name")).toBeCloseTo(1.5, 6);
      });
    expect(readFor("The hunt")).toBeCloseTo(1.6, 6);
    expect(readFor(DAILY[0]!.line)).toBeCloseTo(0.5 + 10 / 2.8, 6);
    expect(readFor(DAILY[3]!.line)).toBeCloseTo(4.5, 6);
  });

  it("starts the first title after the finish's bloom and a dimmed hold, and the next after a gap", () => {
    const seq = daily();
    expect(seq.cards[0]!.start).toBeCloseTo(TIMING.liveFirst, 6);
    expect(TIMING.liveFirst).toBeCloseTo(0.35 + 2.4 + 1.5, 6);
    for (let i = 1; i < seq.cards.length; i++)
      expect(seq.cards[i]!.start - seq.cards[i - 1]!.end).toBeCloseTo(
        TIMING.gap,
        6,
      );
    expect(seq.restAt).toBeCloseTo(seq.cards.at(-1)!.end + TIMING.gap, 6);
  });

  it("played again, the beat is 0.4 s", () => {
    for (const card of daily(TIMING.againBeat).cards.filter(
      (c) => c.kind === "reveal",
    )) {
      const beat = card.steps.find((s) => s.step === "beat")!;
      expect(beat.end - beat.start).toBeCloseTo(0.4, 6);
    }
  });
});

describe("solo flips it: the name is never in doubt, so the title is the reveal", () => {
  const seq = buildSequence({
    titles: SOLO,
    solo: true,
    beat: TIMING.beat,
    first: TIMING.liveFirst,
    closing: "You solved the puzzle.",
    cast: ["ann"],
    nameOf,
  })!;

  it("plays the deed, the beat, then the title, and no name step", () => {
    for (const steps of stepsOf(seq))
      expect(steps).toEqual(["deed", "beat", "title"]);
  });

  it("closes on the solver's own line", () => {
    expect(seq.cards.at(-1)!.title).toBe("You solved the puzzle.");
  });
});

describe("the clock", () => {
  const seq = daily();
  const card = seq.cards[1]!;

  it("reads a lead before the first title, each step in it, and the rest after the last", () => {
    expect(positionAt(seq, 0).phase).toBe("lead");
    const deed = card.steps.find((s) => s.step === "deed")!;
    const at = positionAt(seq, deed.start + 0.1);
    expect(at.phase).toBe("card");
    expect(at.card).toBe(card);
    expect(at.step).toBe("deed");
    expect(positionAt(seq, card.end + 0.1).phase).toBe("gap");
    expect(positionAt(seq, seq.restAt).phase).toBe("rest");
  });
});

describe("sound stays silent, its cue points kept", () => {
  it("rises into each name and lands on it, and closes on the closing line", () => {
    const seq = daily();
    const cues = cuesOf(seq);
    const reveals = seq.cards.filter((c) => c.kind === "reveal");
    expect(cues.filter((c) => c.cue === "land")).toHaveLength(reveals.length);
    reveals.forEach((card) => {
      const name = card.steps.find((s) => s.step === "name")!;
      expect(cues).toContainEqual(
        expect.objectContaining({ cue: "land", at: name.start }),
      );
      expect(
        cues.some(
          (c) =>
            c.cue === "rise" && Math.abs(c.at - (name.start - SWELL)) < 1e-6,
        ),
      ).toBe(true);
    });
    expect(cues.at(-1)!.cue).toBe("close");
  });
});
