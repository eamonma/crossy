/**
 * Runs stepScreenOptions against vectors/party/screen-options.json, the golden written before this
 * code (CLAUDE.md; PROTOCOL.md section 9b), the same fold as step.test.ts runs for playback: the
 * first step's `prev` is `given.options`, each later one the last accepted `next`, unchanged by a
 * drop. Every result and the final flags are deep-equal to `then`.
 *
 * Test files are exempt from the party-is-pure rule (.dependency-cruiser.cjs).
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type {
  ScreenOptions,
  ScreenOptionsContext,
  ScreenOptionsStepResult,
} from "@crossy/protocol";
import {
  screenOptionsBoard,
  stepScreenOptions,
  stepScreenOptionsWithReason,
} from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/party/screen-options.json");

interface OptionsCase {
  readonly name: string;
  readonly given: { readonly options: ScreenOptions };
  readonly when: readonly {
    readonly ctx: ScreenOptionsContext;
    readonly command: unknown;
  }[];
  readonly then: {
    readonly steps: readonly ScreenOptionsStepResult[];
    readonly options: ScreenOptions;
  };
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as OptionsCase[];

describe("vectors/party/screen-options.json", () => {
  it("holds cases, each named once, with one step per command", () => {
    expect(cases.length).toBeGreaterThan(0);
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    for (const c of cases)
      expect(c.then.steps, c.name).toHaveLength(c.when.length);
  });

  for (const c of cases) {
    it(c.name, () => {
      let options = c.given.options;
      c.when.forEach((w, i) => {
        const result = stepScreenOptions(options, w.command, w.ctx);
        expect(result, `${c.name}: step ${i}`).toStrictEqual(c.then.steps[i]);
        if ("next" in result) options = result.next;
      });
      expect(options, `${c.name}: final options`).toStrictEqual(c.then.options);
    });
  }
});

describe("stepScreenOptions, beyond the vectors", () => {
  const ctx: ScreenOptionsContext = {
    status: "ongoing",
    sender: { kind: "member", userId: "u1" },
    inviteCode: "QX7RM2KD",
  };
  const off: ScreenOptions = { openClues: false, joinCode: false };

  it("§9b: the step reads its inputs and never writes them", () => {
    const prev = Object.freeze({ ...off });
    const command = Object.freeze({ type: "setScreenOptions", joinCode: true });
    expect(() =>
      stepScreenOptions(prev, command, Object.freeze({ ...ctx })),
    ).not.toThrow();
    expect(prev).toEqual(off);
  });

  it("§9b: a frame of another type is malformed", () => {
    expect(
      stepScreenOptionsWithReason(
        off,
        { type: "movePlayback", openClues: true },
        ctx,
      ),
    ).toStrictEqual({ drop: true, reason: "malformed" });
  });

  it("§9b: a drop is exactly { drop: true }; the reason travels only on the logging twin", () => {
    const done: ScreenOptionsContext = { ...ctx, status: "completed" };
    const command = { type: "setScreenOptions", openClues: true };
    expect(stepScreenOptions(off, command, done)).toStrictEqual({ drop: true });
    expect(stepScreenOptionsWithReason(off, command, done)).toStrictEqual({
      drop: true,
      reason: "not-ongoing",
    });
    expect(
      stepScreenOptionsWithReason(off, command, {
        ...ctx,
        sender: { kind: "seat" },
      }),
    ).toStrictEqual({ drop: true, reason: "sender" });
  });

  it("§9b: the logging twin accepts exactly what stepScreenOptions accepts", () => {
    for (const c of cases) {
      let options = c.given.options;
      for (const w of c.when) {
        const plain = stepScreenOptions(options, w.command, w.ctx);
        const twin = stepScreenOptionsWithReason(options, w.command, w.ctx);
        expect("drop" in twin, c.name).toBe("drop" in plain);
        if ("next" in twin) {
          expect(twin, c.name).toStrictEqual(plain);
          options = twin.next;
        }
      }
    }
  });
});

describe("screenOptionsBoard: board.screenOptions (PROTOCOL.md §4, §9b)", () => {
  const code = "QX7RM2KD";

  it("§9b: the code rides with the join code while the game is ongoing", () => {
    expect(
      screenOptionsBoard({ openClues: true, joinCode: true }, "ongoing", code),
    ).toStrictEqual({ openClues: true, joinCode: true, inviteCode: code });
    expect(
      screenOptionsBoard({ openClues: true, joinCode: false }, "ongoing", code),
    ).toStrictEqual({ openClues: true, joinCode: false });
  });

  it("§9b: a game that is not ongoing reports both off and no code, whatever the actor holds", () => {
    for (const status of ["completed", "abandoned"] as const) {
      expect(
        screenOptionsBoard({ openClues: true, joinCode: true }, status, code),
      ).toStrictEqual({ openClues: false, joinCode: false });
    }
  });
});
