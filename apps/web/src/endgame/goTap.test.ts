// A tap on a Story row plays that go (owner decision 2026-12-12, new on the web with the room prototype): the board
// jumps to the go's before-state, plays it forward at Story's pace capped about 2 s a go, and
// pauses at the go's end. Play continues from there to the word's end. The same row tapped while
// its go plays skips to its end; tapped again at rest replays the go. Another row starts that go.
// Reduced motion lands at the go's end with no animation.
import { describe, expect, it } from "vitest";
import type { Keystroke } from "./wire";
import {
  GO_CAP,
  goPlan,
  markedRow,
  pause,
  play,
  settle,
  stepOf,
  tapRow,
} from "./goTap";
import type { Replay } from "./goTap";
import { SteadyClock, WordStory, rowAtStep, storyRows } from "./wordStory";

const k = (
  cell: number,
  userId: string,
  value: string | null,
  atSeconds: number,
  correct = false,
): Keystroke => ({ cell, userId, value, atSeconds, correct, first: correct });

// a types two, b types a wrong letter, a fixes, b finishes; then c types 14 letters in one go.
const s = new WordStory(
  [
    k(10, "a", "A", 1, true),
    k(11, "a", "B", 1.3),
    k(12, "b", "X", 1.5),
    k(11, "a", null, 30),
    k(11, "a", "C", 30.4, true),
    k(12, "b", "D", 100, true),
    ...Array.from({ length: 14 }, (_, i) =>
      k(10 + (i % 3), "c", "Z", 200 + i, false),
    ),
  ],
  [10, 11, 12],
  100,
);
const rows = storyRows(s);
const clock = new SteadyClock(s);
const ctx = { rows, clock, count: s.keys.length, reduced: false };
const rest: Replay = { kind: "rest", step: s.keys.length, held: null };

describe("a tap on a Story row plays its go", () => {
  it("starts the go from its before-state", () => {
    const r = tapRow(rest, 1, 10, ctx);
    expect(r.kind).toBe("go");
    expect(stepOf(r, 10, clock)).toBe(rows[1]!.from);
  });

  it("plays at Story's pace when the go is short, then pauses at the go's end", () => {
    const plan = goPlan(rows[1]!, clock);
    expect(plan.step).toBeCloseTo(clock.step, 9);
    const r = tapRow(rest, 1, 10, ctx);
    const end = 10 + plan.duration;
    expect(stepOf(r, end - 1e-6, clock)).toBeLessThan(rows[1]!.to);
    const after = settle(r, end + 0.01, clock, ctx.count);
    expect(after).toEqual({ kind: "rest", step: rows[1]!.to, held: 1 });
  });

  it("caps a long go at about two seconds", () => {
    const last = rows.length - 1;
    expect(rows[last]!.to - rows[last]!.from).toBe(14);
    const plan = goPlan(rows[last]!, clock);
    expect(plan.duration).toBeLessThanOrEqual(GO_CAP + 1e-9);
    expect(plan.step).toBeLessThan(clock.step);
  });

  it("the same row tapped while its go plays skips to its end", () => {
    const r = tapRow(rest, 2, 10, ctx);
    const skipped = tapRow(r, 2, 10.05, ctx);
    expect(skipped).toEqual({ kind: "rest", step: rows[2]!.to, held: 2 });
  });

  it("the same row tapped again at rest replays the go", () => {
    const held: Replay = { kind: "rest", step: rows[2]!.to, held: 2 };
    const again = tapRow(held, 2, 20, ctx);
    expect(again.kind).toBe("go");
    expect(stepOf(again, 20, clock)).toBe(rows[2]!.from);
  });

  it("another row starts that go, even mid-go", () => {
    const r = tapRow(rest, 2, 10, ctx);
    const other = tapRow(r, 0, 10.05, ctx);
    expect(other.kind).toBe("go");
    expect(stepOf(other, 10.05, clock)).toBe(rows[0]!.from);
  });

  it("a row tapped while the word's own replay is inside it skips to that row's end", () => {
    const running: Replay = { kind: "word", from: 0, t0: 0 };
    const at = clock.lands(0)[rows[1]!.from]! + 0.01;
    const r = tapRow(running, 1, at, ctx);
    expect(r).toEqual({ kind: "rest", step: rows[1]!.to, held: 1 });
  });

  it("Play after a go continues from the go's end to the word's end at the steady pace", () => {
    const held: Replay = { kind: "rest", step: rows[1]!.to, held: 1 };
    const r = play(held, 50, ctx.count);
    expect(r).toEqual({ kind: "word", from: rows[1]!.to, t0: 50 });
    const first = clock.lands(rows[1]!.to)[0]!;
    expect(stepOf(r, 50 + first, clock)).toBe(rows[1]!.to + 1);
    expect(
      settle(r, 50 + clock.duration(rows[1]!.to) + 0.01, clock, ctx.count),
    ).toEqual({
      kind: "rest",
      step: ctx.count,
      held: null,
    });
  });

  it("Play on the whole word runs it from the top; pause holds the step", () => {
    expect(play(rest, 3, ctx.count)).toEqual({ kind: "word", from: 0, t0: 3 });
    const r = play({ kind: "rest", step: 0, held: null }, 0, ctx.count);
    const held = pause(r, clock.lands(0)[2]! + 0.01, clock);
    expect(held).toEqual({ kind: "rest", step: 3, held: null });
  });

  it("reduced motion lands at the go's end with no animation", () => {
    const r = tapRow(rest, 1, 10, { ...ctx, reduced: true });
    expect(r).toEqual({ kind: "rest", step: rows[1]!.to, held: 1 });
  });
});

describe("the row a tapped go marks", () => {
  it("is the tapped row from the go's first frame, never the row above it", () => {
    // At the go's start the playhead stands on the step that ends the previous go, so the step
    // alone names the row above. The go names its own row.
    const r = tapRow(rest, 2, 10, ctx);
    const step = stepOf(r, 10, clock);
    expect(rowAtStep(rows, s, step)).toBe(1);
    expect(markedRow(r, step, rows, s)).toBe(2);
  });

  it("is the clicked row at the go's start, mid-go and at its pause, first and last rows too", () => {
    for (const n of rows.keys()) {
      const row = rows[n]!;
      const r = tapRow(rest, n, 10, ctx);
      const lands = goPlan(row, clock);
      const mid = 10 + lands.duration / 2;
      const end = 10 + lands.duration + 0.01;
      expect(markedRow(r, stepOf(r, 10, clock), rows, s)).toBe(n);
      expect(markedRow(r, stepOf(r, mid, clock), rows, s)).toBe(n);
      const held = settle(r, end, clock, ctx.count);
      expect(held.kind).toBe("rest");
      expect(markedRow(held, stepOf(held, end, clock), rows, s)).toBe(n);
    }
  });

  it("stays the tapped row while its go holds at its end", () => {
    const r = settle(tapRow(rest, 1, 10, ctx), 100, clock, ctx.count);
    expect(markedRow(r, stepOf(r, 100, clock), rows, s)).toBe(1);
  });

  it("is the playhead's row during the word's own replay", () => {
    const r = play({ kind: "rest", step: 0, held: null }, 0, ctx.count);
    const step = stepOf(r, clock.lands(0)[3]! + 0.01, clock);
    expect(markedRow(r, step, rows, s)).toBe(rowAtStep(rows, s, step));
  });
});
