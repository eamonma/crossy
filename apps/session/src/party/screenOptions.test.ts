// The session's side of screen options (PROTOCOL.md §9b): the per-socket limit in front of the
// step, and the room's state around it. The step itself is pinned by vectors/party/screen-options.json
// in packages/party.

import { describe, expect, it } from "vitest";
import type { ScreenOptionsContext } from "@crossy/protocol";
import { ScreenOptionsRateLimiter, ScreenOptionsRoom } from "./screenOptions";

describe("ScreenOptionsRateLimiter: per socket, in front of the step (PROTOCOL.md §9b)", () => {
  it("§9b: admits 10 inside one second, drops the 11th, and admits again once the window passes", () => {
    const limiter = new ScreenOptionsRateLimiter();
    const admitted = Array.from({ length: 11 }, (_, i) =>
      limiter.allow(i * 10),
    );
    expect(admitted.slice(0, 10).every(Boolean)).toBe(true);
    expect(admitted[10]).toBe(false);
    expect(limiter.allow(999)).toBe(false);
    expect(limiter.allow(1000)).toBe(true);
  });

  it("§9b: two sockets have two limiters", () => {
    const a = new ScreenOptionsRateLimiter();
    const b = new ScreenOptionsRateLimiter();
    for (let i = 0; i < 10; i++) a.allow(i);
    expect(a.allow(20)).toBe(false);
    expect(b.allow(20)).toBe(true);
  });
});

describe("ScreenOptionsRoom (PROTOCOL.md §9b)", () => {
  const ctx: ScreenOptionsContext = {
    status: "ongoing",
    sender: { kind: "member", userId: "u1" },
    inviteCode: "QX7RM2KD",
  };

  it("§9b: keeps what the step accepts and nothing it drops", () => {
    const room = new ScreenOptionsRoom();
    room.step({ type: "setScreenOptions", openClues: true }, ctx);
    room.step({ type: "setScreenOptions", joinCode: "yes" }, ctx);
    expect(room.current).toEqual({ openClues: true, joinCode: false });
    expect(room.snapshot("ongoing", "QX7RM2KD")).toEqual({
      openClues: true,
      joinCode: false,
    });
    expect(room.snapshot("completed", "QX7RM2KD")).toEqual({
      openClues: false,
      joinCode: false,
    });
  });
});
