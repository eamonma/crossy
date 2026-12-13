// Story, the word view, ported from iOS (EndgameWordStory.swift and its tests; ENDGAME-SURFACE.md
// section 5): goes, merged rows, the Steady clock and the tape.
import { describe, expect, it } from "vitest";
import type { Keystroke } from "./wire";
import {
  STORY,
  SteadyClock,
  TapeLayout,
  WordStory,
  rowAtStep,
  storyRows,
} from "./wordStory";

const k = (
  cell: number,
  userId: string,
  value: string | null,
  atSeconds: number,
  correct = false,
): Keystroke => ({ cell, userId, value, atSeconds, correct, first: correct });

const story = (keys: Keystroke[], finishedAt: number | null = null) =>
  new WordStory(
    keys.filter((e) => [10, 11, 12].includes(e.cell)),
    [10, 11, 12],
    finishedAt,
  );

// Squares 10, 11, 12 are the word; 40 is elsewhere.
const mixed = () =>
  story(
    [
      k(10, "a", "A", 1, true),
      k(11, "a", "B", 1.3),
      k(40, "a", "Q", 1.4),
      k(12, "b", "X", 1.5),
      k(11, "a", null, 30),
      k(11, "a", "C", 30.4, true),
      k(12, "b", "D", 100, true),
    ],
    100,
  );

const merge = () =>
  story(
    [
      k(10, "a", "A", 1, true),
      k(11, "a", "C", 40, true),
      k(12, "b", "X", 50),
      k(12, "b", "D", 100, true),
      k(10, "b", "A", 130, true),
      k(11, "b", "C", 160, true),
    ],
    100,
  );

describe("Story's goes and rows (ENDGAME-SURFACE.md 5)", () => {
  it("the numbers are the spec's", () => {
    expect(STORY).toMatchObject({
      goGap: 20,
      wordStep: 0.25,
      goBeat: 0.25,
      wordCap: 12,
      wordFloor: 0.08,
    });
  });

  it("a go is one person's run, ended by another person or 20 s of quiet", () => {
    const s = mixed();
    expect(s.goes.map((g) => g.userId)).toEqual(["a", "b", "a", "b"]);
    expect(s.goes.map((g) => [g.from, g.to])).toEqual([
      [0, 2],
      [2, 3],
      [3, 5],
      [5, 6],
    ]);
    expect(s.goes.map((g) => g.at)).toEqual([1, 1.5, 30, 100]);
  });

  it("the word after each go: a go's letters typed, the rest standing, an erasure shown", () => {
    const s = mixed();
    expect(s.after[0]).toEqual([
      { k: "typed", letter: "A", correct: true },
      { k: "typed", letter: "B", correct: false },
      { k: "empty" },
    ]);
    expect(s.after[2]![1]).toEqual({ k: "typed", letter: "C", correct: true });
    expect(s.after[2]![2]).toEqual({
      k: "stands",
      letter: "X",
      correct: false,
      by: "b",
    });
    const erased = story([k(10, "a", "Z", 1), k(10, "b", null, 5)]);
    expect(erased.after[1]![0]).toEqual({ k: "erased", letter: "Z" });
  });

  it("back-to-back goes by one person merge unless a wrong letter appeared or was fixed", () => {
    const s = merge();
    expect(s.goes).toHaveLength(6);
    const rows = storyRows(s);
    expect(rows.map((r) => [r.goFrom, r.goTo])).toEqual([
      [0, 2],
      [2, 3],
      [3, 4],
      [4, 6],
    ]);
    expect(rows.map((r) => r.userId)).toEqual(["a", "b", "b", "b"]);
    expect(rows[0]).toMatchObject({ from: 0, to: 2, at: 1, last: 40 });
    expect(rows[3]).toMatchObject({ at: 130, last: 160 });
    expect(rows[3]!.marks[0]).toEqual({
      k: "typed",
      letter: "A",
      correct: true,
    });
    expect([0, 1, 2, 3, 4, 5, 6].map((st) => rowAtStep(rows, s, st))).toEqual([
      null,
      0,
      0,
      1,
      2,
      3,
      3,
    ]);
  });
});

describe("the Steady clock (ENDGAME-SURFACE.md 5)", () => {
  it("every keystroke takes one step, a change of go one beat, nothing else pauses", () => {
    const clock = new SteadyClock(mixed());
    expect(clock.step).toBe(0.25);
    const lands = clock.lands(0);
    [0.25, 0.5, 1.0, 1.5, 1.75, 2.25].forEach((t, i) =>
      expect(lands[i]).toBeCloseTo(t, 9),
    );
    expect(clock.duration(0)).toBeCloseTo(2.5, 9);
  });

  it("a replay past the 12 s cap takes a shorter step for all of it, down to the floor", () => {
    const of = (n: number) =>
      new SteadyClock(
        story(
          Array.from({ length: n }, (_, i) => k(10 + (i % 3), "a", "A", i)),
        ),
      );
    expect(of(100).step).toBeCloseTo(0.12, 9);
    expect(of(400).step).toBeCloseTo(0.08, 9);
    expect(of(40).step).toBeCloseTo(0.25, 9);
  });

  it("the playhead travels between landings", () => {
    const clock = new SteadyClock(mixed());
    expect(clock.position(0, 0)).toBeCloseTo(0, 9);
    expect(clock.position(0.125, 0)).toBeCloseTo(0.5, 9);
    expect(clock.position(0.75, 0)).toBeCloseTo(2.5, 9);
    expect(clock.position(99, 0)).toBeCloseTo(6, 9);
  });
});

describe("the tape (ENDGAME-SURFACE.md 5)", () => {
  it("one tick a keystroke, a gap between goes, and the playhead can reach the end of the last bar", () => {
    const s = mixed();
    const tape = new TapeLayout(s, 300, STORY.goBeat / STORY.wordStep);
    expect(tape.ticks).toHaveLength(6);
    // Goes are separated by a gap wider than the ticks' own spacing.
    const t = tape.ticks;
    expect(t[2]!.x - t[1]!.x).toBeGreaterThan(t[1]!.x - t[0]!.x);
    // A tick lights when the playhead reaches its leading edge.
    expect(tape.stepAt(t[2]!.x)).toBe(3);
    expect(tape.stepAt(t[2]!.x - 0.01)).toBe(2);
    // The last keystroke lands as the playhead reaches the last bar's leading edge; the closing
    // step carries it across the bar, so at the end it stands on the bar's trailing edge.
    expect(tape.x(6)).toBeCloseTo(t[5]!.x, 6);
    const end = tape.x(7);
    expect(end).toBeCloseTo(t[5]!.x + t[5]!.width, 6);
    expect(end).toBeLessThanOrEqual(tape.width + 1e-6);
    expect(tape.stepAt(end)).toBe(6);
    const clock = new SteadyClock(s);
    expect(clock.head(clock.duration(0), 0)).toBeCloseTo(7, 9);
    expect(clock.head(clock.lands(0)[5]!, 0)).toBeCloseTo(6, 9);
  });
});

describe("the tape's ticks and where its playhead parks (round 2)", () => {
  it("draws each keystroke as a fine tick, never a block, however few the keystrokes", () => {
    const tape = new TapeLayout(mixed(), 360, STORY.goBeat / STORY.wordStep);
    for (const t of tape.ticks) expect(t.width).toBeLessThanOrEqual(3);
    // Spread along the tape rather than crowded at its start.
    const last = tape.ticks[tape.ticks.length - 1]!;
    expect(last.x).toBeGreaterThan(360 / 3);
  });

  it("keeps a tick visible when keystrokes are many", () => {
    const keys = Array.from({ length: 400 }, (_, i) =>
      k(10 + (i % 3), "a", "A", i * 0.5, true),
    );
    const tape = new TapeLayout(story(keys), 200, 1);
    for (const t of tape.ticks) expect(t.width).toBeGreaterThanOrEqual(0.8);
  });

  it("parks at the end of the last bar when the word rests whole", () => {
    const s = mixed();
    const tape = new TapeLayout(s, 300, 1);
    const last = tape.ticks[5]!;
    expect(
      tape.head({ position: s.keys.length, rest: true, held: false }),
    ).toBeCloseTo(last.x + last.width, 6);
  });

  it("parks at the end of a tapped go's last bar, not its leading edge", () => {
    const s = mixed();
    const tape = new TapeLayout(s, 300, 1);
    const bar = tape.ticks[2]!;
    expect(tape.head({ position: 3, rest: true, held: true })).toBeCloseTo(
      bar.x + bar.width,
      6,
    );
  });

  it("follows a thumb exactly, within the tape", () => {
    const tape = new TapeLayout(mixed(), 300, 1);
    expect(
      tape.head({ position: 2, rest: true, held: false, thumb: 41.5 }),
    ).toBe(41.5);
    expect(
      tape.head({ position: 2, rest: true, held: false, thumb: 9999 }),
    ).toBeCloseTo(tape.width, 6);
  });
});
