// Where the shell's rail rests: collapsed in a room, and beside a puzzle open in the Studio, whatever
// the stored preference, so the grid keeps the room; everywhere else the stored preference, expanded
// without one.
import { describe, expect, it } from "vitest";
import { railOpen } from "./railRest";

const ROOM = { kind: "game", gameId: "g" } as const;

describe("the rail in a room", () => {
  it("rests collapsed in a room even when the stored preference is expanded", () => {
    expect(railOpen({ route: ROOM, pref: "expanded", peek: false })).toBe(
      false,
    );
    expect(railOpen({ route: ROOM, pref: null, peek: false })).toBe(false);
  });

  it("opens in a room only while the person asked for it (⌘B, Show sidebar)", () => {
    expect(railOpen({ route: ROOM, pref: "collapsed", peek: true })).toBe(true);
  });

  it("outside a room nothing changes: the stored preference, expanded without one", () => {
    expect(railOpen({ route: { kind: "home" }, pref: null, peek: false })).toBe(
      true,
    );
    expect(
      railOpen({ route: { kind: "puzzles" }, pref: "collapsed", peek: true }),
    ).toBe(false);
    expect(
      railOpen({ route: { kind: "settings" }, pref: "expanded", peek: false }),
    ).toBe(true);
  });

  it("a puzzle open in the Studio is as a room, and the list of puzzles as any page", () => {
    const puzzle = { kind: "studio", puzzleId: "p" } as const;
    expect(railOpen({ route: puzzle, pref: "expanded", peek: false })).toBe(
      false,
    );
    expect(railOpen({ route: puzzle, pref: "collapsed", peek: true })).toBe(
      true,
    );
    const list = { kind: "studio" } as const;
    expect(railOpen({ route: list, pref: null, peek: false })).toBe(true);
    expect(railOpen({ route: list, pref: "collapsed", peek: true })).toBe(
      false,
    );
  });
});
