/**
 * Runs stepPlayback against vectors/party/playback.json, the golden written before this
 * package (CLAUDE.md; PROTOCOL.md section 9a).
 *
 * A narrow per-file reader, as packages/endgame/src/play-log.test.ts is for its family. Each
 * case folds its `when` in order: the first step's `prev` is `given.playback`, each later
 * step's `prev` is the last accepted `next`, unchanged by a drop. Every step's result and the
 * final playback are deep-equal to `then`, so a field the step should not set fails.
 *
 * Test files are exempt from the party-is-pure rule (.dependency-cruiser.cjs), so node:fs and
 * node:path are allowed here.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type {
  PlaybackContext,
  PlaybackStepResult,
  RoomPlayback,
} from "@crossy/protocol";
import { stepPlayback, stepPlaybackWithReason } from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/party/playback.json");

interface PlaybackCase {
  readonly name: string;
  readonly intent: string;
  readonly given: { readonly playback: RoomPlayback | null };
  readonly when: readonly {
    readonly ctx: PlaybackContext;
    readonly command: unknown;
  }[];
  readonly then: {
    readonly steps: readonly PlaybackStepResult[];
    readonly playback: RoomPlayback | null;
  };
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as PlaybackCase[];

describe("vectors/party/playback.json", () => {
  it("holds cases, each named once, with one step per command", () => {
    expect(cases.length).toBeGreaterThan(0);
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    for (const c of cases) {
      expect(c.then.steps, c.name).toHaveLength(c.when.length);
    }
  });

  for (const c of cases) {
    it(c.name, () => {
      let playback = c.given.playback;
      c.when.forEach((w, i) => {
        const result = stepPlayback(playback, w.command, w.ctx);
        expect(result, `${c.name}: step ${i}`).toStrictEqual(c.then.steps[i]);
        if ("next" in result) playback = result.next;
      });
      expect(playback, `${c.name}: final playback`).toStrictEqual(
        c.then.playback,
      );
    });
  }
});

describe("stepPlayback, beyond the vectors", () => {
  const member: PlaybackContext = {
    status: "completed",
    sender: { kind: "member", userId: "u1", mayDrive: true },
    seatConnected: false,
    words: { across: [1], down: [] },
  };
  const press = {
    type: "movePlayback",
    fp: "12-0a1b2c3d",
    row: 3,
    state: "playing",
    via: "press",
    nonce: "n1",
  };

  it("§9a: the step reads its inputs and never writes them", () => {
    const prev: RoomPlayback = Object.freeze({
      rev: 2,
      touchRev: 2,
      fp: "12-0a1b2c3d",
      row: 1,
      state: "paused" as const,
      by: "u2",
    });
    const command = Object.freeze({ ...press });
    const ctx = Object.freeze({ ...member });
    expect(() => stepPlayback(prev, command, ctx)).not.toThrow();
    expect(prev.rev).toBe(2);
  });

  it("§9a: a drop is exactly { drop: true }; the reason travels only on the logging twin", () => {
    const ongoing: PlaybackContext = { ...member, status: "ongoing" };
    expect(stepPlayback(null, press, ongoing)).toStrictEqual({ drop: true });
    expect(stepPlaybackWithReason(null, press, ongoing)).toStrictEqual({
      drop: true,
      reason: "not-completed",
    });
  });

  it("§9a: a command that is not an object is dropped as malformed", () => {
    for (const bad of [null, undefined, 7, "movePlayback", [press]]) {
      expect(stepPlaybackWithReason(null, bad, member)).toStrictEqual({
        drop: true,
        reason: "malformed",
      });
    }
  });

  it("§9a: a word the puzzle lacks drops with its own reason; a misplaced word is malformed", () => {
    const words = { across: [1, 4], down: [2] };
    const show = { ...press, state: "paused", word: { dir: "across", num: 2 } };
    expect(
      stepPlaybackWithReason(null, show, { ...member, words }),
    ).toStrictEqual({
      drop: true,
      reason: "no-such-word",
    });
    const playingShow = {
      ...show,
      state: "playing",
      word: { dir: "across", num: 4 },
    };
    expect(
      stepPlaybackWithReason(null, playingShow, { ...member, words }),
    ).toStrictEqual({ drop: true, reason: "malformed" });
  });

  it("§9a: the logging twin accepts exactly what stepPlayback accepts", () => {
    for (const c of cases) {
      let playback = c.given.playback;
      for (const w of c.when) {
        const plain = stepPlayback(playback, w.command, w.ctx);
        const twin = stepPlaybackWithReason(playback, w.command, w.ctx);
        expect("drop" in twin, c.name).toBe("drop" in plain);
        if ("next" in twin) {
          expect(twin, c.name).toStrictEqual(plain);
          playback = twin.next;
        }
      }
    }
  });
});
