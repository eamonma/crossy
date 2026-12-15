// The screening's composition (screening.ts): when the TV screens the room's replay, and which of
// its three pictures it shows, from the follower's view and the player's own snapshot. Pure.
import { Copy } from "@crossy/copy/web";
import type { RoomPlayback } from "@crossy/protocol";
import { describe, expect, it } from "vitest";
import { moverWords, screeningShot } from "./screening";

const room = (p: Partial<RoomPlayback> = {}): RoomPlayback => ({
  rev: 1,
  touchRev: 1,
  fp: "9-00000000",
  row: 0,
  state: "playing",
  by: "ada",
  ...p,
});
const view = (r: RoomPlayback | null, outOfDate = false) => ({
  room: r,
  outOfDate,
});
const at = (atEnd: boolean) => ({ atEnd });

describe("screeningShot", () => {
  it("§9a: rests on the finished board until someone in the room presses play", () => {
    expect(screeningShot(view(null), at(true))).toBeNull();
  });

  it("plays with the room, and pauses with it", () => {
    expect(screeningShot(view(room()), at(false))).toBe("playing");
    expect(screeningShot(view(room({ state: "paused" })), at(false))).toBe(
      "paused",
    );
  });

  it("sees the room out at the end, whatever the room's state", () => {
    expect(screeningShot(view(room()), at(true))).toBe("end");
    expect(screeningShot(view(room({ state: "paused" })), at(true))).toBe(
      "end",
    );
  });

  it("does not screen a replay built differently from its own", () => {
    expect(screeningShot(view(room(), true), at(false))).toBeNull();
  });
});

describe("moverWords", () => {
  const nameOf = (id: string) => (id === "ada" ? "Ada" : null);
  it("names who moved the room, never the TV", () => {
    expect(
      moverWords({ userId: "ada", self: false, verb: "play" }, nameOf),
    ).toBe(Copy.remote.mover.them({ verb: "play", name: "Ada" }));
    expect(
      moverWords({ userId: "ada", self: false, verb: "moving" }, nameOf),
    ).toBe(Copy.remote.mover.them({ verb: "moving", name: "Ada" }));
  });

  it("says Someone for a member the room no longer lists", () => {
    expect(
      moverWords({ userId: "gone", self: false, verb: "pause" }, nameOf),
    ).toBe(
      Copy.remote.mover.them({ verb: "pause", name: Copy.remote.someone }),
    );
  });

  it("says nothing before anyone has moved it", () => {
    expect(moverWords(null, nameOf)).toBeNull();
  });
});
