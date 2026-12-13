// The collision rule as a seam (design/post-game/ENDGAME-WEB-ROOM-PROTO.md, "Promoted"): what
// the play does when a caption is due while the last one is still being read. The web's rule
// today holds the board; the rule is one function, so another can be swapped in at seams.ts.
import { describe, expect, it } from "vitest";
import { holdTheBoard } from "./collision";
import type { Knots } from "./collision";

/** A straight run of knots, one keystroke a play second, that records the holds put in it. */
function knots(): Knots & { held: [number, number][] } {
  const held: [number, number][] = [];
  let shift = 0;
  let at = Infinity;
  return {
    held,
    uFirst: (p) => (p > at ? p + shift : p),
    uLast: (p) => (p >= at ? p + shift : p),
    hold: (p, d) => {
      held.push([p, d]);
      at = p;
      shift += d;
      return p;
    },
  };
}

describe("holdTheBoard, the web's collision rule today", () => {
  it("lets a caption that is due after the last read arrive on time, holding nothing", () => {
    const k = knots();
    const out = holdTheBoard(
      { pos: 10, arrive: 10, readEnd: 8, reached: 6 },
      k,
    );
    expect(out).toEqual({ arrive: 10, hold: null });
    expect(k.held).toEqual([]);
  });

  it("holds the board on the keystroke before the caption's own for the rest of the read", () => {
    const k = knots();
    const out = holdTheBoard(
      { pos: 10, arrive: 10, readEnd: 13, reached: 6 },
      k,
    );
    // Held at keystroke 9 for the 3 s left of the read; the caption arrives once it ends.
    expect(k.held).toEqual([[9, 3]]);
    expect(out.hold).toEqual({ u0: 9, u1: 12 });
    expect(out.arrive).toBe(13);
  });

  it("holds where the board already stands when it has reached the caption's position", () => {
    const k = knots();
    const out = holdTheBoard(
      { pos: 10, arrive: 10, readEnd: 12, reached: 10 },
      k,
    );
    expect(k.held).toEqual([[10, 2]]);
    expect(out).toEqual({ arrive: 12, hold: { u0: 10, u1: 12 } });
  });
});
