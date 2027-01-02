// Anvil: how a title arrives. It lands big over the dimmed board, overshoots a touch and stops
// dead, and the board flinches once; it holds at least a second, then settles into the caption
// band in at most 600 ms as the deed's squares light. Under Reduce Motion there is no drop and no
// flinch: the title is there big and crossfades into the band.
import { describe, expect, it } from "vitest";
import { BAND, SETTLE_BUDGET, poseAt, settleAt, stillAt } from "./anvil";
import { CAST, DAILY, SOLO, nameOf } from "./fixture.test-util";
import { TIMING, buildSequence } from "./sequence";

const seq = buildSequence({
  titles: DAILY,
  solo: false,
  beat: TIMING.beat,
  first: TIMING.liveFirst,
  closing: "We solved the puzzle.",
  cast: CAST,
  nameOf,
})!;
const reveals = seq.cards.filter((c) => c.kind === "reveal");

const titleAt = (card: (typeof reveals)[number]) =>
  card.steps.find((s) => s.step === "title")!.start - card.start;

describe("Anvil lands, holds and settles", () => {
  it("drops from above, overshoots the floor a touch and stops dead", () => {
    const card = reveals[0]!;
    const at = titleAt(card);
    const settle = settleAt(card, false)!;
    expect(poseAt(at, at, settle, false).drop).toBeLessThan(-0.5);
    const after = [0.36, 0.38, 0.4].map(
      (s) => poseAt(at + s, at, settle, false).drop,
    );
    expect(Math.max(...after)).toBeGreaterThan(0);
    expect(poseAt(at + stillAt + 0.01, at, settle, false).drop).toBe(0);
  });

  it("flinches the board once on impact", () => {
    const card = reveals[0]!;
    const at = titleAt(card);
    const settle = settleAt(card, false)!;
    const flinch: number[] = [];
    for (let s = 0; s < 1.5; s += 0.01)
      flinch.push(poseAt(at + s, at, settle, false).flinch);
    // One rise and fall: it never comes back once it has gone.
    const moving = flinch.map((f) => f > 0);
    const starts = moving.filter((m, i) => m && !moving[i - 1]).length;
    expect(starts).toBe(1);
    expect(Math.max(...flinch)).toBeGreaterThan(0);
  });

  it("holds at least a second, still, before it settles", () => {
    for (const card of reveals) {
      const at = titleAt(card);
      const settle = settleAt(card, false)!;
      expect(settle - (at + stillAt)).toBeGreaterThanOrEqual(1);
      const hold = poseAt(settle - 0.01, at, settle, false);
      expect(hold.big).toBe(1);
      expect(hold.drop).toBe(0);
    }
  });

  it("settles into the band in at most 600 ms, starting with the deed", () => {
    expect(SETTLE_BUDGET).toBeLessThanOrEqual(0.6);
    for (const card of reveals) {
      const deed = card.steps.find((s) => s.step === "deed")!;
      const settle = settleAt(card, false)!;
      expect(settle).toBeCloseTo(deed.start - card.start, 6);
      const at = titleAt(card);
      expect(poseAt(settle + 0.05, at, settle, false).big).toBeLessThan(1);
      expect(poseAt(settle + SETTLE_BUDGET, at, settle, false)).toEqual(BAND);
    }
  });

  it("alone, the title is the reveal and stays big", () => {
    const solo = buildSequence({
      titles: SOLO,
      solo: true,
      beat: TIMING.beat,
      first: TIMING.liveFirst,
      closing: "You solved the puzzle.",
      cast: ["ann"],
      nameOf,
    })!;
    for (const card of solo.cards.filter((c) => c.kind === "reveal"))
      expect(settleAt(card, true)).toBeNull();
  });
});

describe("Reduce Motion: no drop, no overshoot, no flinch; a crossfade from big to the band", () => {
  it("never moves, and crossfades over the settle", () => {
    for (const card of reveals) {
      const at = titleAt(card);
      const settle = settleAt(card, false)!;
      for (let s = 0; s < card.end - card.start; s += 0.02) {
        const p = poseAt(s, at, settle, true);
        expect(p.drop).toBe(0);
        expect(p.flinch).toBe(0);
        expect(p.sx).toBe(1);
        expect(p.sy).toBe(1);
      }
      expect(poseAt(at + 0.01, at, settle, true).cross).toBe(0);
      const mid = poseAt(settle + 0.2, at, settle, true).cross;
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(1);
      expect(poseAt(settle + SETTLE_BUDGET, at, settle, true).cross).toBe(1);
    }
  });
});
