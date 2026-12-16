// Holds vectors/party/follow.json to the follower's types (PROTOCOL.md §9a). The fold itself is
// not here: it is each platform's, and their readers run the cases. This file checks that every
// case speaks the shapes these types name, exactly, and the rules a reader can see without the
// fold: an input or effect the types lack fails, a send that is not a well-formed movePlayback
// with this device's fingerprint and the input's nonce fails, a move to a row the log lacks fails.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PLAYBACK_FP_PATTERN, PLAYBACK_NONCE_PATTERN } from "./playback";
import type { PlaybackWord, RoomPlayback } from "./playback";
import type {
  FollowConfig,
  FollowEffect,
  FollowInput,
  FollowState,
} from "./follow";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/party/follow.json");

interface FollowCase {
  readonly name: string;
  readonly intent: string;
  readonly given: { readonly config: unknown; readonly state: unknown };
  readonly when: readonly unknown[];
  readonly then: {
    readonly steps: readonly { readonly effects: readonly unknown[] }[];
    readonly state: unknown;
  };
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as FollowCase[];

const keys = (x: unknown): string[] =>
  Object.keys(x as Record<string, unknown>).sort();

const isRow = (x: unknown, n: number): boolean =>
  Number.isInteger(x) && (x as number) >= 0 && (x as number) < n;

function expectWord(x: unknown): asserts x is PlaybackWord {
  expect(keys(x)).toEqual(["dir", "num"]);
  const w = x as PlaybackWord;
  expect(["across", "down"]).toContain(w.dir);
  expect(Number.isInteger(w.num) && w.num >= 1).toBe(true);
}

function expectRoom(x: unknown): asserts x is RoomPlayback {
  const base = ["by", "fp", "rev", "row", "state", "touchRev"];
  const p = x as RoomPlayback;
  // A shown word is absent when none is up, never null, and only on a pause (§9a).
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
  expect(isRow(p.row, Number(p.fp.split("-")[0]))).toBe(true);
  expect(["playing", "paused"]).toContain(p.state);
  expect(typeof p.by).toBe("string");
}

function expectConfig(x: unknown): asserts x is FollowConfig {
  expect(keys(x)).toEqual(["log", "reduceMotion", "self"]);
  const c = x as FollowConfig;
  expect(typeof c.reduceMotion).toBe("boolean");
  if (c.self.kind === "screen") expect(keys(c.self)).toEqual(["kind"]);
  else {
    expect(keys(c.self)).toEqual(["kind", "userId"]);
    expect(c.self.kind).toBe("member");
    expect(typeof c.self.userId).toBe("string");
  }
  if (c.log === null) return;
  expect(keys(c.log)).toEqual(["fp", "rows"]);
  expect(c.log.fp).toMatch(PLAYBACK_FP_PATTERN);
  // The rows are the fingerprint's: n of them, the end row last and only last.
  expect(c.log.rows).toHaveLength(Number(c.log.fp.split("-")[0]));
  c.log.rows.forEach((kind, i) => {
    expect(["word", "pick", "end"]).toContain(kind);
    expect(kind === "end").toBe(i === c.log!.rows.length - 1);
  });
}

function expectState(x: unknown, c: FollowConfig): asserts x is FollowState {
  expect(keys(x)).toEqual([
    "at",
    "dragging",
    "holding",
    "lastRev",
    "mode",
    "myTouchRev",
    "paceLost",
    "peek",
    "pending",
    "room",
    "screens",
  ]);
  const s = x as FollowState;
  expect(["alone", "following", "out"]).toContain(s.mode);
  expect(Number.isInteger(s.screens) && s.screens >= 0).toBe(true);
  // §9a ordering: lastRev is the applied playback's rev, or 0 with none.
  if (s.room === null) expect(s.lastRev).toBe(0);
  else {
    expectRoom(s.room);
    expect(s.lastRev).toBe(s.room.rev);
  }
  for (const n of s.pending) expect(n).toMatch(PLAYBACK_NONCE_PATTERN);
  expect(new Set(s.pending).size).toBe(s.pending.length);
  if (s.myTouchRev !== null) {
    expect(Number.isInteger(s.myTouchRev) && s.myTouchRev >= 1).toBe(true);
  }
  expect(typeof s.dragging).toBe("boolean");
  expect(typeof s.paceLost).toBe("boolean");
  if (s.peek !== null) {
    expect(keys(s.peek)).toEqual(["moved"]);
    expect(typeof s.peek.moved).toBe("boolean");
  }
  if (c.log === null) {
    // No rows: nothing to follow or drive.
    expect(s.mode).toBe("alone");
    return;
  }
  const n = c.log.rows.length;
  expect(isRow(s.at, n)).toBe(true);
  if (s.holding !== null) {
    expect(c.log.rows[s.holding]).toBe("pick");
    expect(s.mode).toBe("following");
    // A lapsed pace holds nothing.
    expect(s.paceLost).toBe(false);
  }
  if (c.self.kind === "screen") {
    // A screen always follows and never touches.
    expect(s.mode).toBe("following");
    expect(s.pending).toEqual([]);
    expect(s.myTouchRev).toBeNull();
    expect(s.dragging).toBe(false);
    expect(s.peek).toBeNull();
  }
}

function expectInput(x: unknown): asserts x is FollowInput {
  const i = x as FollowInput;
  switch (i.type) {
    case "touch": {
      expect(keys(i)).toEqual(["nonce", "touch", "type"]);
      expect(i.nonce).toMatch(PLAYBACK_NONCE_PATTERN);
      const t = i.touch;
      const want: Record<string, string[]> = {
        press: ["kind", "row", "state"],
        scrub: ["kind", "row"],
        release: ["kind", "row", "state"],
        browse: ["kind", "row"],
        peekOpen: ["kind"],
        peekClose: ["kind"],
        showWord: ["kind", "word"],
        closeWord: ["kind"],
      };
      expect(Object.keys(want)).toContain(t.kind);
      expect(keys(t)).toEqual(want[t.kind]);
      if ("state" in t) expect(["playing", "paused"]).toContain(t.state);
      if ("word" in t) expectWord(t.word);
      return;
    }
    case "notice": {
      expect(keys(i)).toEqual(["notice", "type"]);
      const { type, via, nonce, ...state } = i.notice;
      expect(type).toBe("playback");
      expect(["press", "scrub", "release", "cue"]).toContain(via);
      expect(nonce).toMatch(PLAYBACK_NONCE_PATTERN);
      expectRoom(state);
      if (via === "cue") expect(state.touchRev).toBeLessThan(state.rev);
      else expect(state.touchRev).toBe(state.rev);
      return;
    }
    case "snapshot":
      expect(keys(i)).toEqual(["playback", "type"]);
      if (i.playback !== null) expectRoom(i.playback);
      return;
    case "reached":
      expect(keys(i)).toEqual(["nonce", "row", "type"]);
      expect(i.nonce).toMatch(PLAYBACK_NONCE_PATTERN);
      return;
    case "watching":
      expect(keys(i)).toEqual(["on", "type"]);
      expect(typeof i.on).toBe("boolean");
      return;
    case "pill":
      if (i.choice === "back") expect(keys(i)).toEqual(["choice", "type"]);
      else {
        expect(keys(i)).toEqual(["choice", "nonce", "row", "type"]);
        expect(i.choice).toBe("playFromHere");
        expect(i.nonce).toMatch(PLAYBACK_NONCE_PATTERN);
      }
      return;
    case "screens":
      expect(keys(i)).toEqual(["count", "type"]);
      expect(Number.isInteger(i.count) && i.count >= 0).toBe(true);
      return;
    case "echoLate":
      expect(keys(i)).toEqual(["nonce", "type"]);
      expect(i.nonce).toMatch(PLAYBACK_NONCE_PATTERN);
      return;
    case "holdLapsed":
      expect(keys(i)).toEqual(["row", "type"]);
      expect(Number.isInteger(i.row) && i.row >= 0).toBe(true);
      return;
    default:
      throw new Error(`unknown input ${JSON.stringify(x)}`);
  }
}

const EFFECT_KEYS = [
  ["glideTo", "then"],
  ["stepTo", "then"],
  ["holdAtPick"],
  ["releaseHold"],
  ["catchUpAfterFloor"],
  ["showPill"],
  ["hidePill"],
  ["nameMover"],
  ["send"],
  ["outOfDate"],
  ["showWord", "by"],
  ["hideWord"],
  ["wordShown", "by"],
  ["wordCleared"],
].map((k) => k.sort().join(","));

function expectEffect(
  x: unknown,
  c: FollowConfig,
  input: FollowInput,
): asserts x is FollowEffect {
  expect(EFFECT_KEYS).toContain(keys(x).join(","));
  const w = x as FollowEffect;
  // A word is the puzzle's, not the log's: any device hears of it, a screen by opening it and
  // a member by a line. A notice or snapshot brings it, or a member's own Show or Close, which
  // tells that member at once.
  const ownWordTouch = (kind: "showWord" | "closeWord"): boolean =>
    input.type === "touch" && input.touch.kind === kind;
  if ("showWord" in w || "wordShown" in w) {
    expectWord("showWord" in w ? w.showWord : w.wordShown);
    expect(typeof w.by).toBe("string");
    expect(c.self.kind).toBe("showWord" in w ? "screen" : "member");
    if (ownWordTouch("showWord")) {
      expect("wordShown" in w && c.self.kind === "member").toBe(true);
      if (c.self.kind === "member") expect(w.by).toBe(c.self.userId);
    } else expect(["notice", "snapshot"]).toContain(input.type);
    return;
  }
  if ("hideWord" in w || "wordCleared" in w) {
    expect("hideWord" in w ? w.hideWord : w.wordCleared).toBe(true);
    expect(c.self.kind).toBe("hideWord" in w ? "screen" : "member");
    if (!ownWordTouch("closeWord"))
      expect(["notice", "snapshot"]).toContain(input.type);
    return;
  }
  // A device with no rows has nothing to move or send.
  expect(c.log).not.toBeNull();
  const rows = c.log!.rows;
  const n = rows.length;
  const e = x as FollowEffect;
  const stopKind = (r: number) => rows[r] === "pick" || rows[r] === "end";
  if ("glideTo" in e) {
    expect(c.reduceMotion).toBe(false);
    expect(isRow(e.glideTo, n)).toBe(true);
    expect(["play", "pause"]).toContain(e.then);
  } else if ("stepTo" in e) {
    // Reduce Motion follows by pick: a step lands on a pick, the end, or the top.
    expect(c.reduceMotion).toBe(true);
    expect(isRow(e.stepTo, n)).toBe(true);
    expect(stopKind(e.stepTo) || e.stepTo === 0).toBe(true);
    expect(["play", "pause"]).toContain(e.then);
  } else if ("holdAtPick" in e) {
    expect(rows[e.holdAtPick]).toBe("pick");
  } else if ("releaseHold" in e) {
    expect(rows[e.releaseHold]).toBe("pick");
  } else if ("catchUpAfterFloor" in e) {
    // Cues come only at picks and the end, so a catch-up only ever reaches one.
    expect(stopKind(e.catchUpAfterFloor)).toBe(true);
  } else if ("showPill" in e) {
    expect(e.showPill).toBe(true);
    expect(c.self.kind).toBe("member");
  } else if ("hidePill" in e) {
    expect(e.hidePill).toBe(true);
    expect(c.self.kind).toBe("member");
  } else if ("nameMover" in e) {
    expect(typeof e.nameMover).toBe("string");
    if (c.self.kind === "member") expect(e.nameMover).not.toBe(c.self.userId);
  } else if ("send" in e) {
    const m = e.send;
    // Every send speaks this device's rows, with the nonce its input brought.
    expect(m.type).toBe("movePlayback");
    expect(m.fp).toBe(c.log!.fp);
    expect(isRow(m.row, n)).toBe(true);
    expect("nonce" in input && m.nonce === input.nonce).toBe(true);
    if (m.via === "cue") {
      expect(keys(m)).toEqual([
        "fp",
        "nonce",
        "row",
        "since",
        "state",
        "type",
        "via",
      ]);
      expect(input.type).toBe("reached");
      expect(m.state).toBe("playing");
      expect(Number.isInteger(m.since) && m.since >= 1).toBe(true);
      expect(stopKind(m.row)).toBe(true);
    } else if ("word" in m) {
      // Show on TV: a paused press carrying the word, from a member's showWord alone (§9a).
      expect(keys(m)).toEqual([
        "fp",
        "nonce",
        "row",
        "state",
        "type",
        "via",
        "word",
      ]);
      expect(m.via).toBe("press");
      expect(m.state).toBe("paused");
      expectWord(m.word);
      expect(input.type === "touch" && input.touch.kind === "showWord").toBe(
        true,
      );
      expect(c.self.kind).toBe("member");
    } else {
      expect(keys(m)).toEqual(["fp", "nonce", "row", "state", "type", "via"]);
      expect(["press", "scrub", "release"]).toContain(m.via);
      if (m.via === "scrub") expect(m.state).toBe("paused");
      // A screen never drives.
      expect(c.self.kind).toBe("member");
    }
  } else if ("outOfDate" in e) {
    expect(typeof e.outOfDate).toBe("boolean");
  }
}

describe("vectors/party/follow.json speaks the follower's types", () => {
  it("has cases, each with a unique name citing the follower", () => {
    expect(cases.length).toBeGreaterThan(0);
    const names = cases.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name.startsWith("follow: ")).toBe(true);
  });

  for (const c of cases) {
    it(c.name, () => {
      expect(keys(c)).toEqual(["given", "intent", "name", "then", "when"]);
      expect(keys(c.given)).toEqual(["config", "state"]);
      expectConfig(c.given.config);
      const config = c.given.config;
      expectState(c.given.state, config);
      expect(c.when.length).toBeGreaterThan(0);
      c.when.forEach(expectInput);
      expect(keys(c.then)).toEqual(["state", "steps"]);
      expect(c.then.steps).toHaveLength(c.when.length);
      c.then.steps.forEach((step, i) => {
        expect(keys(step)).toEqual(["effects"]);
        for (const e of step.effects) {
          expectEffect(e, config, c.when[i] as FollowInput);
        }
      });
      expectState(c.then.state, config);
    });
  }
});
