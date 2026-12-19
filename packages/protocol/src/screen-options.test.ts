// Holds vectors/party/screen-options.json to the screen options types (PROTOCOL.md §9b). The step
// itself is not here: `stepScreenOptions` is the session's, through packages/party, and its reader
// runs the cases. This file checks that every case speaks the shapes these types name, exactly:
// a field the types lack, a missing one, or a notice that is not its flags plus `type` (and the
// invite code exactly while the join code is on) fails here.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  SCREEN_OPTIONS_MAX_PER_SECOND,
  SCREEN_OPTIONS_OFF,
} from "./screen-options";
import type { ScreenOptions } from "./screen-options";
import type {
  ScreenOptionsContext,
  ScreenOptionsStepResult,
} from "./screen-options-step";
import { PLAYBACK_TOUCH_MAX_PER_SECOND } from "./playback";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/party/screen-options.json");

interface OptionsCase {
  readonly name: string;
  readonly intent: string;
  readonly given: { readonly options: unknown };
  readonly when: readonly {
    readonly ctx: unknown;
    readonly command: unknown;
  }[];
  readonly then: {
    readonly steps: readonly unknown[];
    readonly options: unknown;
  };
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as OptionsCase[];

const keys = (x: unknown): string[] =>
  Object.keys(x as Record<string, unknown>).sort();

function expectOptions(x: unknown): asserts x is ScreenOptions {
  expect(keys(x)).toEqual(["joinCode", "openClues"]);
  const o = x as ScreenOptions;
  expect(typeof o.openClues).toBe("boolean");
  expect(typeof o.joinCode).toBe("boolean");
}

function expectContext(x: unknown): asserts x is ScreenOptionsContext {
  expect(keys(x)).toEqual(["inviteCode", "sender", "status"]);
  const c = x as ScreenOptionsContext;
  expect(["ongoing", "completed", "abandoned"]).toContain(c.status);
  expect(c.inviteCode).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
  if (c.sender.kind === "seat") expect(keys(c.sender)).toEqual(["kind"]);
  else {
    expect(keys(c.sender)).toEqual(["kind", "userId"]);
    expect(typeof c.sender.userId).toBe("string");
  }
}

function expectStepResult(
  x: unknown,
  ctx: ScreenOptionsContext,
): asserts x is ScreenOptionsStepResult {
  const r = x as ScreenOptionsStepResult;
  if ("drop" in r) {
    expect(r).toEqual({ drop: true });
    return;
  }
  expect(keys(r)).toEqual(["next", "notice"]);
  expectOptions(r.next);
  const { type, inviteCode, ...flags } = r.notice;
  expect(type).toBe("screenOptions");
  expect(flags).toEqual(r.next);
  // The code travels exactly while the join code is on (§9b).
  if (r.next.joinCode) expect(inviteCode).toBe(ctx.inviteCode);
  else expect("inviteCode" in r.notice).toBe(false);
}

describe("vectors/party/screen-options.json speaks the §9b types", () => {
  it("has cases, each with a unique name citing §9b", () => {
    expect(cases.length).toBeGreaterThan(0);
    const names = cases.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name.startsWith("§9b: ")).toBe(true);
  });

  for (const c of cases) {
    it(c.name, () => {
      expect(keys(c)).toEqual(["given", "intent", "name", "then", "when"]);
      expect(keys(c.given)).toEqual(["options"]);
      expectOptions(c.given.options);
      expect(c.when.length).toBeGreaterThan(0);
      for (const w of c.when) {
        expect(keys(w)).toEqual(["command", "ctx"]);
        expectContext(w.ctx);
      }
      expect(keys(c.then)).toEqual(["options", "steps"]);
      expect(c.then.steps).toHaveLength(c.when.length);
      c.then.steps.forEach((s, i) => {
        const w = c.when[i]!;
        expectStepResult(s, w.ctx as ScreenOptionsContext);
        if ("drop" in s) return;
        // Accepted only in an ongoing game, from a member (§9b).
        const ctx = w.ctx as ScreenOptionsContext;
        expect(ctx.status).toBe("ongoing");
        expect(ctx.sender.kind).toBe("member");
        expect((w.command as { type?: unknown }).type).toBe("setScreenOptions");
      });
      expectOptions(c.then.options);
    });
  }
});

describe("§9b constants", () => {
  it("§9b: a room starts with both switches off", () => {
    expect(SCREEN_OPTIONS_OFF).toEqual({ openClues: false, joinCode: false });
  });

  it("§9b: rate-limited like playback's touches, 10 a second per socket", () => {
    expect(SCREEN_OPTIONS_MAX_PER_SECOND).toBe(10);
    expect(SCREEN_OPTIONS_MAX_PER_SECOND).toBe(PLAYBACK_TOUCH_MAX_PER_SECOND);
  });
});
