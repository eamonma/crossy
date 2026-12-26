import { describe, expect, it } from "vitest";
import { Push } from "./push";

/** Step for so many seconds, and what it said on the way. */
const run = (push: Push, seconds: number, opens = true): string[] => {
  const said: string[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    const one = push.step(1 / 60, opens, false);
    if (one !== null) said.push(one);
    if (one === "gives") break;
  }
  return said;
};

describe("a puzzle pressed in the hand", () => {
  it("gives when it is pressed long enough, and not before", () => {
    const push = new Push();
    push.by = "hold";
    expect(run(push, 0.6)).toEqual([]);
    expect(run(push, 0.4)).toEqual(["gives"]);
  });
  it("let go early it goes back to nothing, and then there is nothing to draw", () => {
    const push = new Push();
    push.by = "hold";
    run(push, 0.5);
    push.by = null;
    expect(run(push, 3)).toEqual([]);
    expect([push.effort, push.moves]).toEqual([0, false]);
  });
  it("kicked, however often, it does not open", () => {
    const push = new Push();
    for (let i = 0; i < 12; i += 1) {
      push.kick();
      expect(run(push, 0.1)).toEqual([]);
    }
    expect(push.effort).toBeGreaterThan(0.05);
  });
  it("one the reader has no seat in stops hard, once, and never opens", () => {
    const push = new Push();
    push.by = "hold";
    expect(run(push, 4, false)).toEqual(["stuck"]);
    expect(push.moves).toBe(false);
  });
});
