/**
 * Runs replayReactions against vectors/reactions/replay.json, written before this function
 * (CLAUDE.md house rule; PROTOCOL.md section 12, DESIGN.md D34), then covers what the vectors
 * do not reach: agreement with playLog's clock, purity, and that the input is not reordered.
 *
 * Test files are exempt from the endgame-is-pure rule (.dependency-cruiser.cjs), so node:fs
 * and node:path are allowed here.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SolveEvent } from "@crossy/engine";
import { CURTAIN_GAP_MS, playLog, replayReactions } from "./index";
import type { ReactionRecord, ReplayReaction } from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/reactions/replay.json");

interface ReplayCase {
  readonly name: string;
  readonly intent: string;
  readonly given: {
    readonly events: SolveEvent[];
    readonly records: ReactionRecord[];
  };
  readonly then: ReplayReaction[];
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as ReplayCase[];

describe("vectors/reactions/replay.json", () => {
  it("holds cases, each named once", () => {
    expect(cases.length).toBeGreaterThan(0);
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
  });

  for (const c of cases) {
    it(c.name, () => {
      expect(replayReactions(c.given.events, c.given.records)).toStrictEqual(
        c.then,
      );
    });
  }
});

describe("replayReactions beyond the vectors", () => {
  const events: SolveEvent[] = [
    { seq: 1, cell: 0, userId: "u1", value: "A", at: 5000 },
    { seq: 2, cell: 1, userId: "u2", value: "B", at: 6400 },
    { seq: 3, cell: 2, userId: "u1", value: "C", at: 9000 },
  ];
  const record = (
    id: number,
    afterSeq: number,
    at: number,
  ): ReactionRecord => ({
    id,
    afterSeq,
    at,
    userId: "u1",
    emoji: "🔥",
    cell: 0,
    count: 1,
  });

  it("pins the curtain call's longest silence at 2 s (PROTOCOL.md section 12)", () => {
    expect(CURTAIN_GAP_MS).toBe(2000);
  });

  it("starts every reaction from playLog's own clock", () => {
    const log = playLog(events, new Map(), []);
    const out = replayReactions(events, [
      record(1, 1, 5000),
      record(2, 3, 9000),
    ]);
    expect(out[0]!.atSeconds).toBe(log.events[0]!.atSeconds);
    expect(out[1]!.atSeconds).toBe(log.durationSeconds);
  });

  it("is pure: it neither mutates nor reorders its input", () => {
    const records = [record(2, 3, 9100), record(1, 1, 5100)];
    const before = JSON.stringify(records);
    replayReactions(events, records);
    expect(JSON.stringify(records)).toBe(before);
  });

  it("reads keystrokes out of seq order the way playLog does", () => {
    const shuffled = [events[2]!, events[0]!, events[1]!];
    const records = [record(1, 2, 7000)];
    expect(replayReactions(shuffled, records)).toStrictEqual(
      replayReactions(events, records),
    );
  });

  it("places nothing when there are no keystrokes, at 0 before the first", () => {
    expect(replayReactions([], [record(1, 0, 1000)])).toStrictEqual([
      {
        afterEvent: -1,
        atSeconds: 0,
        userId: "u1",
        emoji: "🔥",
        cell: 0,
        count: 1,
      },
    ]);
  });
});
