// The session's reader of `vectors/reactions/record.json` (PROTOCOL.md §9, DESIGN.md D34): the
// window, the playback exclusion, coalescing and the caps, run through the recorder the actor
// holds. Each `take` is exact: the records taken, in the order they opened.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  REACTION_LIMITS,
  ReactionRecorder,
  type ReactionInput,
  type RecordLimits,
  type RoomFacts,
} from "./recorder";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../../vectors/reactions/record.json");

type Step =
  | { readonly react: ReactionInput; readonly room: RoomFacts }
  | { readonly take: number | "all"; readonly records: ReactionInput[] };

interface RecordCase {
  readonly name: string;
  readonly given: {
    readonly limits?: RecordLimits;
    readonly recorded?: {
      readonly rows: number;
      readonly byUser: Readonly<Record<string, number>>;
    };
  };
  readonly steps: readonly Step[];
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as RecordCase[];

describe("vectors/reactions/record.json", () => {
  it("holds cases, each named once, each with a take", () => {
    expect(cases.length).toBeGreaterThan(0);
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    for (const c of cases) expect(c.steps.some((s) => "take" in s)).toBe(true);
  });

  for (const c of cases) {
    it(c.name, () => {
      const recorder = new ReactionRecorder(
        c.given.limits ?? REACTION_LIMITS,
        c.given.recorded,
      );
      for (const step of c.steps) {
        if ("react" in step) {
          recorder.react(step.react, step.room);
        } else {
          expect(recorder.take(step.take)).toStrictEqual(step.records);
        }
      }
    });
  }
});

describe("the recorder beyond the vectors", () => {
  const ongoing: RoomFacts = {
    status: "ongoing",
    completedAt: null,
    playing: false,
  };
  const tap = (at: number, cell = 3): ReactionInput => ({
    userId: "u1",
    emoji: "🔥",
    cell,
    count: 1,
    afterSeq: 4,
    at,
  });

  it("ships the caps PROTOCOL.md section 9 names: 2,000 a game, 300 a person", () => {
    expect(REACTION_LIMITS).toStrictEqual({ gameRows: 2000, personRows: 300 });
  });

  it("reports whether a reaction was recorded and how many records are open", () => {
    const recorder = new ReactionRecorder();
    expect(recorder.react(tap(1000), ongoing)).toBe(true);
    expect(recorder.react(tap(1100), ongoing)).toBe(true);
    expect(recorder.react(tap(1200, 4), ongoing)).toBe(true);
    expect(recorder.openCount).toBe(2);
    expect(recorder.react(tap(1300), { ...ongoing, status: "abandoned" })).toBe(
      false,
    );
    recorder.take("all");
    expect(recorder.openCount).toBe(0);
  });

  it("never hands out the caller's objects, so a taken record cannot change under it", () => {
    const recorder = new ReactionRecorder();
    const input = tap(1000);
    recorder.react(input, ongoing);
    const [taken] = recorder.take("all");
    expect(taken).toStrictEqual(input);
    expect(taken).not.toBe(input);
  });
});
