// Room playback in the session (PROTOCOL.md §9a): the room's playback slot, the per-socket rate
// limiter in front of the step, and the per-connection drive gate. Pure unit tests; the integration
// suite proves the same end to end over real sockets and Postgres.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type {
  GameStatus,
  PlaybackContext,
  RoomPlayback,
} from "@crossy/protocol";
import { cacheDriveGate, PlaybackRateLimiter, PlaybackRoom } from "./playback";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../../vectors/party/playback.json");

interface PlaybackCase {
  readonly name: string;
  readonly given: { readonly playback: RoomPlayback | null };
  readonly when: readonly {
    readonly ctx: PlaybackContext;
    readonly command: unknown;
  }[];
  readonly then: {
    readonly steps: readonly unknown[];
    readonly playback: RoomPlayback | null;
  };
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as PlaybackCase[];

const member = (userId: string, mayDrive = true): PlaybackContext => ({
  status: "completed",
  sender: { kind: "member", userId, mayDrive },
  seatConnected: false,
  words: { across: [1], down: [] },
});

const press = (row: number, nonce = "n1") => ({
  type: "movePlayback",
  fp: "12-0a1b2c3d",
  row,
  state: "playing",
  via: "press",
  nonce,
});

describe("PlaybackRoom: the room's playback runs stepPlayback and keeps what it accepts (PROTOCOL.md §9a)", () => {
  // The room adds nothing to the step: folding every vector through it lands on the vector's
  // steps and final playback. A room that re-implemented or bent a rule would fail a case here.
  for (const c of cases) {
    it(c.name, () => {
      const room = PlaybackRoom.restoring(c.given.playback);
      const steps = c.when.map(({ ctx, command }) => {
        const result = room.step(command, ctx);
        return "drop" in result ? { drop: true } : result;
      });
      expect(steps).toEqual(c.then.steps);
      expect(room.current).toEqual(c.then.playback);
    });
  }

  it("§9a: starts from null, so a fresh or restarted actor rests every screen on the board", () => {
    expect(new PlaybackRoom().current).toBeNull();
  });

  it("§9a: a drop names its reason for the debug log and leaves the state as it was", () => {
    const room = new PlaybackRoom();
    expect(room.step(press(3), member("u1", false))).toEqual({
      drop: true,
      reason: "sender",
    });
    expect(room.current).toBeNull();
    const accepted = room.step(press(3), member("u1"));
    expect(accepted).toMatchObject({ next: { rev: 1, row: 3, by: "u1" } });
    expect(room.step({ ...press(4), fp: "bad" }, member("u1"))).toEqual({
      drop: true,
      reason: "malformed",
    });
    expect(room.current).toMatchObject({ rev: 1, row: 3 });
  });

  it("§4/§9a: board.playback is null in every status but completed", () => {
    const room = new PlaybackRoom();
    room.step(press(5), member("u1"));
    const statuses: GameStatus[] = ["ongoing", "abandoned"];
    for (const status of statuses) expect(room.snapshot(status)).toBeNull();
    expect(room.snapshot("completed")).toEqual({
      rev: 1,
      touchRev: 1,
      fp: "12-0a1b2c3d",
      row: 5,
      state: "playing",
      by: "u1",
    });
  });
});

describe("PlaybackRateLimiter: per socket, in front of the step (PROTOCOL.md §9a)", () => {
  it("§9a: drops the 5th scrub inside one second and admits it once the window passes", () => {
    const limiter = new PlaybackRateLimiter();
    const admitted = [0, 100, 200, 300, 400].map((t) =>
      limiter.allow("scrub", t),
    );
    expect(admitted).toEqual([true, true, true, true, false]);
    expect(limiter.allow("scrub", 999)).toBe(false);
    expect(limiter.allow("scrub", 1000)).toBe(true);
  });

  it("§9a: press, release and cue share one bucket of 10 a second", () => {
    const limiter = new PlaybackRateLimiter();
    const vias = ["press", "release", "cue"] as const;
    const admitted = Array.from({ length: 11 }, (_, i) =>
      limiter.allow(vias[i % 3]!, i * 10),
    );
    expect(admitted.slice(0, 10).every(Boolean)).toBe(true);
    expect(admitted[10]).toBe(false);
    expect(limiter.allow("cue", 1000)).toBe(true);
  });

  it("§9a: a burst of scrubs never starves the release that ends it", () => {
    const limiter = new PlaybackRateLimiter();
    for (let i = 0; i < 40; i++) limiter.allow("scrub", i);
    expect(limiter.allow("scrub", 50)).toBe(false);
    expect(limiter.allow("release", 50)).toBe(true);
  });

  it("§9a: a burst of presses never starves a scrub either", () => {
    const limiter = new PlaybackRateLimiter();
    for (let i = 0; i < 40; i++) limiter.allow("press", i);
    expect(limiter.allow("press", 50)).toBe(false);
    expect(limiter.allow("scrub", 50)).toBe(true);
  });

  it("§9a: two sockets have two limiters, so one socket's burst never spends another's budget", () => {
    const a = new PlaybackRateLimiter();
    const b = new PlaybackRateLimiter();
    for (let i = 0; i < 10; i++) a.allow("press", i);
    expect(a.allow("press", 20)).toBe(false);
    expect(b.allow("press", 20)).toBe(true);
  });
});

describe("cacheDriveGate: whether a member may drive, read once per connection (PROTOCOL.md §9a)", () => {
  it("§9a: reads once and keeps the answer, yes or no, for the connection's life", async () => {
    for (const answer of [true, false]) {
      let reads = 0;
      const gate = cacheDriveGate(async () => {
        reads += 1;
        return answer;
      });
      expect(await gate()).toBe(answer);
      expect(await gate()).toBe(answer);
      expect(reads).toBe(1);
    }
  });

  it("§9a: a failed read is not kept, so the next command reads again", async () => {
    let reads = 0;
    const gate = cacheDriveGate(async () => {
      reads += 1;
      if (reads === 1) throw new Error("connection reset");
      return true;
    });
    await expect(gate()).rejects.toThrow("connection reset");
    expect(await gate()).toBe(true);
    expect(reads).toBe(2);
  });
});
