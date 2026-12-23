// How the patterns tried are played: at the screen's pace, each once and in order, with every black square
// keeping its identity from one pattern to the next.
import { describe, expect, it } from "vitest";
import type { SlopAsk } from "@crossy/protocol";
import { hasNext, heard, moved, step } from "./patterns";
import type { Block, Played } from "./patterns";

const A = ["#..", "...", "..#"];
const B = [".#.", "...", ".#."];
const C = ["...", ".#.", "..."];
const ask = (over: Partial<SlopAsk>): SlopAsk =>
  ({ askId: "a1", tries: [], mask: null, ...over }) as SlopAsk;
const drawn = (blocks: readonly Block[]): string[] => {
  const rows = Array.from({ length: 3 }, () => [".", ".", "."]);
  for (const { row, col, on } of blocks) if (on) rows[row]![col] = "#";
  return rows.map((row) => row.join(""));
};
const all = (played: Played): (readonly string[])[] => {
  const seen = [played.mask!];
  for (let now = played; hasNext(now); seen.push(now.mask!)) now = step(now);
  return seen;
};

describe("black squares moving", () => {
  it("draws exactly the pattern it was given, and moves the nearest square to each place", () => {
    const first = moved([], A);
    const next = moved(first, B);
    expect(drawn(first)).toEqual(A);
    expect(drawn(next)).toEqual(B);
    expect(next).toHaveLength(2);
    expect(next[0]).toMatchObject({ row: 0, col: 1 });
  });

  it("puts away a square with nowhere to go, and brings it back when there is a place", () => {
    const fewer = moved(moved([], A), C);
    expect(drawn(fewer)).toEqual(C);
    expect(fewer.filter(({ on }) => !on)).toHaveLength(1);
    const more = moved(fewer, B);
    expect(more).toHaveLength(2);
    expect(drawn(more)).toEqual(B);
  });
});

describe("the tries, played", () => {
  it("shows the first at once and each of the others once, though every answer repeats the last eight", () => {
    const tries = [A, B, C].map((mask, i) => ({ n: i + 1, mask }));
    const one = heard(null, ask({ tries: tries.slice(0, 2) }));
    expect(one).toMatchObject({ mask: A, n: 1, settled: false });
    const two = heard(one, ask({ tries }));
    expect(all(two)).toEqual([A, B, C]);
    expect(heard(two, ask({ tries }))).toBe(two);
  });

  it("does not make anyone wait through old tries once the pattern is settled", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ n: i + 1, mask: A }));
    const played = heard(heard(null, ask({ tries: many })), ask({ mask: B }));
    expect(played.settled).toBe(false);
    expect(all(played)).toEqual([A, A, B]);
  });

  it("has nothing to play for somebody who comes in after", () => {
    const played = heard(null, ask({ mask: B }));
    expect(played).toMatchObject({ settled: true, mask: B, n: null });
    expect(hasNext(played)).toBe(false);
  });

  it("starts again with a new ask", () => {
    const old = heard(null, ask({ mask: B }));
    expect(heard(old, ask({ askId: "a2" })).mask).toBeNull();
  });
});
