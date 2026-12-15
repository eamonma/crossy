// Holds vectors/party/playback.json to the room playback types (PROTOCOL.md §9a). The step itself
// is not here: `stepPlayback` is the session's, and its reader runs the cases. This file checks
// that every case speaks the shapes these types name, exactly, so a vector and the types cannot
// drift apart before the step exists: a field the types lack, a missing one, or a notice that is
// not its state plus `via` and `nonce` fails here.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  PLAYBACK_FP_PATTERN,
  PLAYBACK_NONCE_PATTERN,
  PLAYBACK_SCRUB_MAX_PER_SECOND,
  PLAYBACK_TOUCH_MAX_PER_SECOND,
} from "./playback";
import type {
  MovePlaybackMessage,
  PlaybackNotice,
  PlaybackWord,
  RoomPlayback,
} from "./playback";
import type {
  PlaybackContext,
  PlaybackStepResult,
  PuzzleWords,
} from "./playback-step";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/party/playback.json");

interface PlaybackCase {
  readonly name: string;
  readonly intent: string;
  readonly given: { readonly playback: unknown };
  readonly when: readonly {
    readonly ctx: unknown;
    readonly command: unknown;
  }[];
  readonly then: {
    readonly steps: readonly unknown[];
    readonly playback: unknown;
  };
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as PlaybackCase[];

const keys = (x: unknown): string[] =>
  Object.keys(x as Record<string, unknown>).sort();

function expectWord(x: unknown): asserts x is PlaybackWord {
  expect(keys(x)).toEqual(["dir", "num"]);
  const w = x as PlaybackWord;
  expect(["across", "down"]).toContain(w.dir);
  expect(Number.isInteger(w.num) && w.num >= 1).toBe(true);
}

function expectRoomPlayback(x: unknown): asserts x is RoomPlayback {
  const base = ["by", "fp", "rev", "row", "state", "touchRev"];
  const p = x as RoomPlayback;
  // A word is absent when none is shown, never null, and only ever on a pause (§9a).
  if ("word" in p) {
    expect(keys(x)).toEqual([...base, "word"].sort());
    expectWord(p.word);
    expect(p.state).toBe("paused");
  } else {
    expect(keys(x)).toEqual(base);
  }
  expect(Number.isInteger(p.rev) && p.rev >= 1).toBe(true);
  expect(Number.isInteger(p.touchRev) && p.touchRev >= 1).toBe(true);
  expect(p.touchRev).toBeLessThanOrEqual(p.rev);
  expect(p.fp).toMatch(PLAYBACK_FP_PATTERN);
  expect(Number.isInteger(p.row) && p.row >= 0).toBe(true);
  expect(p.row).toBeLessThan(Number(p.fp.split("-")[0]));
  expect(["playing", "paused"]).toContain(p.state);
  expect(typeof p.by).toBe("string");
}

function expectPlayback(x: unknown): void {
  if (x !== null) expectRoomPlayback(x);
}

function expectWords(x: unknown): asserts x is PuzzleWords {
  expect(keys(x)).toEqual(["across", "down"]);
  const w = x as PuzzleWords;
  for (const nums of [w.across, w.down]) {
    for (const n of nums) expect(Number.isInteger(n) && n >= 1).toBe(true);
    expect([...nums].sort((a, b) => a - b)).toEqual(nums);
    expect(new Set(nums).size).toBe(nums.length);
  }
}

function expectContext(x: unknown): asserts x is PlaybackContext {
  expect(keys(x)).toEqual(["seatConnected", "sender", "status", "words"]);
  const c = x as PlaybackContext;
  expectWords(c.words);
  expect(["ongoing", "completed", "abandoned"]).toContain(c.status);
  expect(typeof c.seatConnected).toBe("boolean");
  if (c.sender.kind === "seat") {
    expect(keys(c.sender)).toEqual(["kind"]);
    expect(c.seatConnected).toBe(true);
  } else {
    expect(keys(c.sender)).toEqual(["kind", "mayDrive", "userId"]);
    expect(c.sender.kind).toBe("member");
    expect(typeof c.sender.userId).toBe("string");
    expect(typeof c.sender.mayDrive).toBe("boolean");
  }
}

function expectStepResult(x: unknown): asserts x is PlaybackStepResult {
  const r = x as PlaybackStepResult;
  if ("drop" in r) {
    expect(r).toEqual({ drop: true });
    return;
  }
  expect(keys(r)).toEqual(["next", "notice"]);
  expectRoomPlayback(r.next);
  const notice: PlaybackNotice = r.notice;
  expect(keys(notice)).toEqual(
    [
      "by",
      "fp",
      "nonce",
      "rev",
      "row",
      "state",
      "touchRev",
      "type",
      "via",
      ...("word" in r.next ? ["word"] : []),
    ].sort(),
  );
  const { type, via, nonce, ...state } = notice;
  expect(type).toBe("playback");
  expect(["press", "scrub", "release", "cue"]).toContain(via);
  expect(nonce).toMatch(PLAYBACK_NONCE_PATTERN);
  expect(state).toEqual(r.next);
  // A touch takes the new rev as its touchRev; only a cue leaves it behind (§9a).
  if (via !== "cue") expect(r.next.touchRev).toBe(r.next.rev);
  else expect(r.next.touchRev).toBeLessThan(r.next.rev);
}

describe("vectors/party/playback.json speaks the §9a types", () => {
  it("has cases, each with a unique name citing §9a", () => {
    expect(cases.length).toBeGreaterThan(0);
    const names = cases.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name.startsWith("§9a: ")).toBe(true);
  });

  for (const c of cases) {
    it(c.name, () => {
      expect(keys(c)).toEqual(["given", "intent", "name", "then", "when"]);
      expect(keys(c.given)).toEqual(["playback"]);
      expectPlayback(c.given.playback);
      expect(c.when.length).toBeGreaterThan(0);
      for (const w of c.when) {
        expect(keys(w)).toEqual(["command", "ctx"]);
        expectContext(w.ctx);
        expect((w.command as { type?: unknown }).type).toBe("movePlayback");
      }
      expect(keys(c.then)).toEqual(["playback", "steps"]);
      expect(c.then.steps).toHaveLength(c.when.length);
      c.then.steps.forEach((s, i) => {
        expectStepResult(s);
        if ("drop" in s) return;
        const command = c.when[i]!.command as MovePlaybackMessage;
        // A shown word came on a paused press and is one of the puzzle's words (§9a).
        if (s.next.word !== undefined) {
          const ctx = c.when[i]!.ctx as PlaybackContext;
          expect(command.via).toBe("press");
          expect(command.state).toBe("paused");
          expect(ctx.words?.[s.next.word.dir]).toContain(s.next.word.num);
        }
        // An accepted cue is a MovePlaybackCue: it paced a touch still current (§9a).
        if (command.via !== "cue") return;
        expect(Number.isInteger(command.since)).toBe(true);
        expect(command.since).toBeGreaterThanOrEqual(s.next.touchRev);
        expect(command.since).toBeLessThan(s.next.rev);
      });
      expectPlayback(c.then.playback);
    });
  }
});

describe("§9a field patterns", () => {
  it("§9a: fp is the log rows' fingerprint, <n>-<8 lowercase hex>", () => {
    for (const ok of ["1-00000000", "212-4be1a09c", "999999999-ffffffff"]) {
      expect(ok).toMatch(PLAYBACK_FP_PATTERN);
    }
    for (const bad of [
      "",
      "0-0a1b2c3d",
      "012-0a1b2c3d",
      "12-0A1B2C3D",
      "12-a1b2c3d",
      "12-0a1b2c3d0",
      "-12-0a1b2c3d",
      "1000000000-0a1b2c3d",
      "12_0a1b2c3d",
    ]) {
      expect(bad).not.toMatch(PLAYBACK_FP_PATTERN);
    }
  });

  it("§9a: nonce is 1 to 64 ASCII letters, digits, underscore or hyphen", () => {
    for (const ok of [
      "n",
      "9b2f6a1e-3c4d-4e5f-8a6b-7c8d9e0f1a2b",
      "a".repeat(64),
    ]) {
      expect(ok).toMatch(PLAYBACK_NONCE_PATTERN);
    }
    for (const bad of ["", "a".repeat(65), "n 1", "né", "n.1"]) {
      expect(bad).not.toMatch(PLAYBACK_NONCE_PATTERN);
    }
  });

  it("§9a: scrubs have their own bucket, below the touches'", () => {
    expect(PLAYBACK_SCRUB_MAX_PER_SECOND).toBe(4);
    expect(PLAYBACK_TOUCH_MAX_PER_SECOND).toBe(10);
  });
});
