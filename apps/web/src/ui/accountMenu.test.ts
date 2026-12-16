// What the shell's account menu offers. In a room the rail's avatar opens it, so it is part of the
// room's chrome, and the room's chrome carries no theme toggle: the theme lives in Settings and the
// command menu.
import { describe, expect, it } from "vitest";
import { accountMenuEntries } from "./accountMenu";

describe("the account menu", () => {
  it("in a room: Settings and Sign out, no theme toggle", () => {
    expect(accountMenuEntries("game")).toEqual(["settings", "signOut"]);
  });

  it("outside a room it keeps the theme toggle between Settings and Sign out", () => {
    for (const kind of ["home", "puzzles", "settings", "create"] as const)
      expect(accountMenuEntries(kind), kind).toEqual([
        "settings",
        "theme",
        "signOut",
      ]);
  });
});
