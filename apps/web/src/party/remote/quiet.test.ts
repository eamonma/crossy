// A quiet phone while a TV plays (ENDGAME-SURFACE.md 2.8, "The TV stages, the phones glance"):
// when the room is on a TV and this phone follows it while it plays, the phone shows the board and
// the one-line strip; moments are told big on the TV. Its controls stay.
import { describe, expect, it } from "vitest";
import type { RoomPlayback } from "@crossy/protocol";
import type { FollowerView } from "../follower/follower";
import { quietWhile } from "./quiet";

const room = (state: "playing" | "paused"): RoomPlayback => ({
  rev: 1,
  touchRev: 1,
  fp: "13-7e5f9a01",
  row: 3,
  state,
  by: "u2",
});

const view = (o: Partial<FollowerView>): FollowerView => ({
  mode: "following",
  outOfDate: false,
  pill: false,
  room: room("playing"),
  screens: 1,
  holding: false,
  line: null,
  named: 0,
  shown: null,
  mayShow: true,
  ...o,
});

describe("a quiet phone while a TV plays", () => {
  it("following a room that plays on a TV: quiet", () => {
    expect(quietWhile(view({}))).toBe(true);
    // Held at a moment for the TV's cue is still the room playing.
    expect(quietWhile(view({ holding: true }))).toBe(true);
  });

  it("the room paused or waiting for its first press: the page is the phone's", () => {
    expect(quietWhile(view({ room: room("paused") }))).toBe(false);
    expect(quietWhile(view({ room: null }))).toBe(false);
  });

  it("no TV in the room, Together off, or stepped out: never quiet", () => {
    expect(quietWhile(view({ screens: 0 }))).toBe(false);
    expect(quietWhile(view({ mode: "alone" }))).toBe(false);
    expect(quietWhile(view({ mode: "out" }))).toBe(false);
    expect(quietWhile(view({ mode: "out", outOfDate: true }))).toBe(false);
  });

  it("no follower yet: never quiet", () => {
    expect(quietWhile(null)).toBe(false);
  });
});
