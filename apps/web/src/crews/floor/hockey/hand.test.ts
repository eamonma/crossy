// A pointer and its mallet: a finger has it while it is down, and a mouse has it from the first move until the rink goes
// down, whether or not a button is held.
import { NUMBERS } from "@crossy/air-hockey";
import { describe, expect, it } from "vitest";
import { Hand, aheadOf } from "./hand";

const REST = NUMBERS.match.rests;

describe("how far ahead of the pointer its mallet is", () => {
  it("is 46 points for a finger, which would be over it, and nothing for what hides nothing", () => {
    expect(aheadOf("touch")).toBe(46);
    expect(aheadOf("mouse")).toBe(0);
    expect(aheadOf("pen")).toBe(0);
  });
});

describe("a mouse", () => {
  it("has the mallet from its first move, with no button held, and puts it down there and hits nothing on the way", () => {
    const hand = new Hand();
    expect(hand.moves(1, "mouse", 300, 500, 0)).toEqual({
      x: 300,
      y: 500,
      isFirst: true,
    });
    expect(hand.moves(1, "mouse", 310, 500, 0.01)).toEqual({
      x: 310,
      y: 500,
      isFirst: false,
    });
    expect(hand.isThere(0.02)).toBe(true);
  });

  it("goes on having it when a button is pressed and let go", () => {
    const hand = new Hand();
    hand.moves(1, "mouse", 300, 500, 0);
    expect(hand.comes(1, "mouse", 300, 500, 0.1)?.isFirst).toBe(false);
    hand.goes(1, "mouse");
    expect(hand.moves(1, "mouse", 320, 500, 0.2)?.isFirst).toBe(false);
    expect(hand.isThere(0.3)).toBe(true);
  });

  it("is no hand once it has left the window, and begins again where it comes back", () => {
    const hand = new Hand();
    hand.moves(1, "mouse", 300, 500, 0);
    hand.leaves();
    expect(hand.isThere(0.1)).toBe(false);
    expect(hand.moves(1, "mouse", 700, 100, 2)?.isFirst).toBe(true);
    expect(hand.isThere(2)).toBe(true);
  });

  it("is a hand for as long as it moves, and one that lies still is nobody's", () => {
    const hand = new Hand();
    hand.moves(1, "mouse", 300, 500, 0);
    expect(hand.isThere(0.4)).toBe(true);
    // The match itself waits its six seconds from here on.
    expect(hand.isThere(0.6)).toBe(false);
    hand.moves(1, "mouse", 301, 500, REST);
    expect(hand.isThere(REST)).toBe(true);
  });
});

describe("a finger", () => {
  it("has the mallet while it is down, and a second one has nothing", () => {
    const hand = new Hand();
    expect(hand.comes(5, "touch", 200, 600, 0)).toEqual({
      x: 200,
      y: 600 - 46,
      isFirst: true,
    });
    expect(hand.comes(6, "touch", 100, 300, 0.1)).toBeNull();
    expect(hand.moves(6, "touch", 110, 300, 0.2)).toBeNull();
    expect(hand.moves(5, "touch", 210, 600, 0.2)?.x).toBe(210);
    // However long it keeps still.
    expect(hand.isThere(60)).toBe(true);
    hand.goes(5, "touch");
    hand.goes(6, "touch");
    expect(hand.isThere(60)).toBe(false);
  });

  it("that was down already when the wall came up has it from its next move", () => {
    const hand = new Hand();
    hand.holds(5, "touch");
    expect(hand.isThere(1)).toBe(true);
    expect(hand.moves(5, "touch", 210, 600, 1)?.isFirst).toBe(false);
  });

  it("that rests beside one that plays keeps the match going when that one goes", () => {
    const hand = new Hand();
    hand.comes(5, "touch", 200, 600, 0);
    hand.comes(6, "touch", 100, 300, 0);
    hand.goes(5, "touch");
    expect(hand.isThere(1)).toBe(true);
    expect(hand.comes(7, "touch", 150, 600, 1)?.isFirst).toBe(true);
  });
});
