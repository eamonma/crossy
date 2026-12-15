// The milestone glance beyond its vectors: the board a room's snapshot brings between live fills,
// and the per-session memory that keeps each milestone to once per game.
import { describe, expect, it } from "vitest";
import { MilestoneWatch, spentMemory } from "./milestone";
import type { KeyValue } from "./milestone";

/** 5 by 3, one block at the end of the first row; 14 open squares, half is 7. */
const BOARD = { cols: 5, rows: 3, blocks: new Set([4]) };

function store(): KeyValue {
  const map = new Map<string, string>();
  return { get: (k) => map.get(k) ?? null, set: (k, v) => void map.set(k, v) };
}

describe("the milestone watch", () => {
  it("a snapshot that carries the room past half is no crossing; the next milestone still is", () => {
    const w = new MilestoneWatch(BOARD, []);
    w.step(0, true, false);
    // A reconnect's snapshot: nine squares now hold letters.
    w.reseed([0, 1, 2, 3, 5, 6, 7, 8, 9]);
    expect(w.step(10, true, false)).toBeNull();
    const beat = w.step(11, true, false);
    expect(beat?.milestone).toBe(0.75);
    expect(beat?.word.cells).toEqual([1, 6, 11]);
  });
});

describe("the per-session memory", () => {
  it("keeps the milestones played for a game, and only that game", () => {
    const s = store();
    const m = spentMemory(s);
    expect(m.read("g1")).toEqual([]);
    m.write("g1", [0.5]);
    expect(spentMemory(s).read("g1")).toEqual([0.5]);
    expect(spentMemory(s).read("g2")).toEqual([]);
  });

  it("with storage denied or garbled, remembers nothing and never throws", () => {
    const denied: KeyValue = {
      get: () => {
        throw new DOMException("denied", "SecurityError");
      },
      set: () => {
        throw new DOMException("denied", "SecurityError");
      },
    };
    const m = spentMemory(denied);
    expect(() => m.write("g1", [0.5])).not.toThrow();
    expect(m.read("g1")).toEqual([]);
    const s = store();
    s.set("crossy:milestones:g1", "{not json");
    expect(spentMemory(s).read("g1")).toEqual([]);
  });
});
