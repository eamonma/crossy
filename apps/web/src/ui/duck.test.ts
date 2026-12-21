// The board's duck (design/solve/FLARE.md F9, F17): a state of the board any feature can ask for.
// A request names the squares that stay forward and how long; one duck runs at a time and a newer
// request replaces the one running. Pure, over an explicit clock.
import { describe, expect, it } from "vitest";
import {
  DUCK_DOWN_MS,
  DUCK_HOLD_MS,
  DUCK_UP_MS,
  duckDeadline,
  duckForward,
  duckPhase,
  startDuck,
} from "./duck";

const keep = new Set([7, 8, 9]);

describe("F9 the duck's timing", () => {
  it("F9: about 150 ms down, 600 ms held, 250 ms back", () => {
    expect([DUCK_DOWN_MS, DUCK_HOLD_MS, DUCK_UP_MS]).toEqual([150, 600, 250]);
    const d = startDuck(null, { keep }, 1000);
    expect(duckPhase(d, 1000)).toBe("down");
    expect(duckPhase(d, 1149)).toBe("down");
    expect(duckPhase(d, 1150)).toBe("held");
    expect(duckPhase(d, 1749)).toBe("held");
    expect(duckPhase(d, 1750)).toBe("up");
    expect(duckPhase(d, 1999)).toBe("up");
    expect(duckPhase(d, 2000)).toBeNull();
  });

  it("F9: a request may hold longer than the default", () => {
    const d = startDuck(null, { keep, holdMs: 2000 }, 0);
    expect(duckPhase(d, 2100)).toBe("held");
    expect(duckPhase(d, 2150)).toBe("up");
  });

  it("F9: the board wakes at each change of phase, then rests", () => {
    const d = startDuck(null, { keep }, 0);
    expect(duckDeadline(d, 0)).toBe(150);
    expect(duckDeadline(d, 150)).toBe(750);
    expect(duckDeadline(d, 800)).toBe(1000);
    expect(duckDeadline(d, 1000)).toBeNull();
  });
});

describe("F9 one duck at a time", () => {
  it("F9: a newer request replaces the one running and starts down again", () => {
    const a = startDuck(null, { keep }, 0);
    const b = startDuck(a, { keep: new Set([15, 16]) }, 500);
    expect(b.id).not.toBe(a.id);
    expect(duckPhase(b, 500)).toBe("down");
    expect([...b.keep]).toEqual([15, 16]);
  });
});

describe("F9 what stays forward", () => {
  it("F9: the requested squares and the viewer's own word and square, nothing else", () => {
    const d = startDuck(null, { keep }, 0);
    const forward = duckForward(d.keep, { cells: [15, 16, 17], cell: 16 });
    expect([...forward].sort((x, y) => x - y)).toEqual([7, 8, 9, 15, 16, 17]);
  });

  it("F9: a viewer with no word keeps only the requested squares", () => {
    const d = startDuck(null, { keep }, 0);
    expect([...duckForward(d.keep, null)]).toEqual([7, 8, 9]);
  });
});
