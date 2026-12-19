// The titles at rest, read without playing anything (ENDGAME.md 5.9, "Watching them again"): the
// clue list opens on the room's titles in the order they played, each its name, its line and who,
// in their colours. The room's moment names nobody. Nothing says who before the reveal is over on
// this device, and a room with no titles has no section and no control to play them again.
import { describe, expect, it } from "vitest";
import { restingCredits } from "./credits";
import { DAILY, colorOf, nameOf } from "./fixture.test-util";

describe("the titles at rest", () => {
  it("lists every title in the order it played: its name, its line and who, in their colours", () => {
    const credits = restingCredits(DAILY, false, nameOf, colorOf)!;
    expect(credits.map((c) => c.name)).toEqual(DAILY.map((t) => t.name));
    expect(credits.map((c) => c.line)).toEqual(DAILY.map((t) => t.line));
    expect(credits[1]!.people).toEqual([
      { id: "bo", name: "Bo", color: "colour-of-bo" },
      { id: "cy", name: "Cy", color: "colour-of-cy" },
    ]);
  });

  it("names nobody for the room's moment", () => {
    const credits = restingCredits(DAILY, false, nameOf, colorOf)!;
    const room = DAILY.findIndex((t) => t.userIds.length === 0);
    expect(credits[room]!.people).toEqual([]);
  });

  it("says nothing while the reveal plays, so nothing says who before it is over", () => {
    expect(restingCredits(DAILY, true, nameOf, colorOf)).toBeNull();
  });

  it("is nothing for a room with no titles: no section and no control", () => {
    expect(restingCredits([], false, nameOf, colorOf)).toBeNull();
  });
});
