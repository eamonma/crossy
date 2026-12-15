// Where the shell's rail rests: collapsed in a room whatever the stored preference, so the
// board keeps the room; everywhere else the stored preference, expanded without one.
import { describe, expect, it } from "vitest";
import { railOpen } from "./railRest";

describe("the rail in a room", () => {
  it("rests collapsed in a room even when the stored preference is expanded", () => {
    expect(railOpen({ routeKind: "game", pref: "expanded", peek: false })).toBe(
      false,
    );
    expect(railOpen({ routeKind: "game", pref: null, peek: false })).toBe(
      false,
    );
  });

  it("opens in a room only while the person asked for it (⌘B, Show sidebar)", () => {
    expect(railOpen({ routeKind: "game", pref: "collapsed", peek: true })).toBe(
      true,
    );
  });

  it("outside a room nothing changes: the stored preference, expanded without one", () => {
    expect(railOpen({ routeKind: "home", pref: null, peek: false })).toBe(true);
    expect(
      railOpen({ routeKind: "puzzles", pref: "collapsed", peek: true }),
    ).toBe(false);
    expect(
      railOpen({ routeKind: "settings", pref: "expanded", peek: false }),
    ).toBe(true);
  });
});
