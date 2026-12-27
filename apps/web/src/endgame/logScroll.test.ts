// The log and what follows it as one long page (ENDGAME.md 5.10): where Finished
// board stands at rest, and how far a finger or a wheel has moved, in pixels, against the row it is on.
import { describe, expect, it } from "vitest";
import { TailScroll, pastOf, restLine, rowAt, travelOf } from "./logScroll";

describe("where Finished board stands at rest", () => {
  const desk = { height: 820, foot: 76, head: 0, pitch: 52, line: 395 };
  const phone = { height: 465, foot: 68, head: 49, pitch: 48, line: 232 };

  it("is one row down from the top, with a one-line row before it whole", () => {
    expect(restLine({ ...desk, before: 52 })).toBe(52 + 26);
    expect(restLine({ ...phone, before: 48 })).toBe(49 + 48 + 24);
  });

  it("shows more of a taller row before it where there is room, and never less than a row", () => {
    expect(restLine({ ...desk, before: 140 })).toBe(140 + 26);
    const at = restLine({ ...phone, before: 140 });
    expect(at).toBeGreaterThan(49 + 48 + 24);
    expect(at).toBeLessThan(49 + 140 + 24);
    expect(restLine({ ...phone, height: 210, before: 140 })).toBe(121);
  });

  it("is never under the line the log is read on", () => {
    expect(restLine({ ...phone, line: 100, before: 48 })).toBe(100);
  });
});

describe("the row under a finger", () => {
  const track = { centres: [26, 78, 170, 250], rise: 200 };

  it("rises only over the last row, so the log above it is read where it always was", () => {
    expect(travelOf(track, 2)).toBe(170);
    expect(travelOf(track, 2.5)).toBe(210 + 100);
    expect(travelOf(track, 3)).toBe(450);
  });

  it("goes there and back, so the page keeps to the finger", () => {
    for (const y of [-0.3, 0, 0.4, 1.7, 2.2, 2.9, 3])
      expect(rowAt(track, travelOf(track, y))).toBeCloseTo(y, 6);
  });

  it("holds with one row, and with none", () => {
    const one = { centres: [26], rise: 200 };
    expect(rowAt(one, travelOf(one, 0))).toBeCloseTo(0, 6);
    expect(rowAt({ centres: [], rise: 0 }, 40)).toBe(0);
  });
});

describe("past Finished board", () => {
  it("goes as far as what follows needs, and nowhere when all of it is in sight", () => {
    const room = { height: 465, foot: 68, rest: 121 };
    expect(pastOf({ ...room, bottom: 200 })).toBe(0);
    expect(pastOf({ ...room, bottom: 400 })).toBe(121 + 400 - (465 - 68));
  });

  it("a wheel scrolls what follows, and only what is left over reaches the log", () => {
    const s = new TailScroll();
    expect(s.by(60, 100)).toBe(0);
    expect(s.by(60, 100)).toBe(0);
    expect(s.past).toBe(100);
    expect(s.by(-130, 100)).toBe(-30);
    expect(s.past).toBe(0);
  });

  it("a finger pulls less and less past the end, and what it pulled comes back", () => {
    const s = new TailScroll();
    s.hold(150, 100);
    expect(s.past).toBeGreaterThan(100);
    expect(s.past).toBeLessThan(150);
    s.let(0);
    for (let i = 0; i < 90; i++) s.frame(1 / 60, 100);
    expect(s.past).toBe(100);
  });

  it("a throw runs on and stops at Finished board, never into the log", () => {
    const s = new TailScroll();
    s.hold(80, 400);
    s.let(1.2);
    s.frame(1 / 60, 400);
    expect(s.past).toBeGreaterThan(80);
    s.let(-6);
    for (let i = 0; i < 90; i++) s.frame(1 / 60, 400);
    expect(s.past).toBe(0);
  });

  it("comes to the finger again where it stands, and shortens with what follows", () => {
    const s = new TailScroll();
    s.hold(300, 400);
    s.let(0);
    for (let i = 0; i < 90; i++) s.frame(1 / 60, 120);
    expect(s.past).toBe(120);
  });
});
