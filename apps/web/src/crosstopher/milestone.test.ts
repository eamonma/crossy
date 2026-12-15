// The milestone glance beyond its vectors: the board a room's snapshot brings between live fills,
// and the per-session memory that keeps each milestone to once per game.
import { describe, expect, it } from "vitest";
import { FLAT } from "./camera";
import { MilestoneWatch, glanceAt, spentMemory } from "./milestone";
import { plateSet } from "./plates";
import { aimedTarget, eyeShape } from "./rig";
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

describe("where the glance looks, on screen", () => {
  // 5 by 5, blocks top left and bottom right; 5-across is the row under the top-left block.
  const board = { cols: 5, rows: 5, blocks: new Set([0, 24]) };
  const word = { direction: "across" as const, cells: [5, 6, 7, 8, 9] };

  it("a block at (0,0) glancing at a word below and right looks down and right", () => {
    const g = glanceAt(board, word, 0.5);
    expect(g?.block).toBe(0);
    // Gaze vectors are x right, z up: down and right is x > 0, z < 0.
    expect(g!.gaze[0]).toBeGreaterThan(0);
    expect(g!.gaze[1]).toBeLessThan(0);
  });

  it("his pupils land down and right of each eye's centre on the tile and on the flat face", () => {
    const g = glanceAt(board, word, 0.5)!;
    for (const [name, frames] of [
      ["tile", plateSet("tile")!.frames],
      ["flat", FLAT],
    ] as const) {
      for (const side of ["L", "R"] as const) {
        const p = eyeShape(
          aimedTarget("watching", side, g.gaze),
          side,
          0,
        ).pupil;
        const f = frames[side];
        // A point (x, z) on an eye lands at o + x * ex + z * ez, in plate fractions, y down.
        const dx = p.x * f.ex[0] + p.z * f.ez[0];
        const dy = p.x * f.ex[1] + p.z * f.ez[1];
        expect(dx, `${name} ${side} right`).toBeGreaterThan(0);
        expect(dy, `${name} ${side} down`).toBeGreaterThan(0);
      }
    }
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
