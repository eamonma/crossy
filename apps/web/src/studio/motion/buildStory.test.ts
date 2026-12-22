import { BuildTracePlayer } from "../fill/players";
import { describe, expect, it } from "vitest";
import type { BuildResult, BuildTraceChunk } from "../contracts";
import { BuildStory } from "./buildStory";
import { FillStory } from "./fillStory";
import { recordedRun } from "./recorded/runs.test-util";

const RUNS = ["buildEleven", "buildFifteen"] as const;

describe.each(RUNS)("the story of a recorded build: %s", (name) => {
  const run = recordedRun(name);
  const chunks = run.chunks.map(({ chunk }) => chunk as BuildTraceChunk);
  const result = run.result as BuildResult;
  const story = new BuildStory();
  for (const chunk of chunks) story.feed(chunk);
  const size = run.pattern.length;

  it("ends on the grid that was chosen, with every theme entry in its place", () => {
    const chosen = story.chosen!;
    const black = [...result.pattern!.join("")].flatMap((c, i) =>
      c === "#" ? [i] : [],
    );
    expect([...story.lasting()].flat().sort((a, b) => a - b)).toEqual(black);
    chosen.places.forEach((place, i) => {
      const { row, col, dir } = result.places![i]!;
      expect(place).toEqual({ square: row * size + col, dir });
    });
  });

  it("puts the black squares that lasted in the order they went in, partners together", () => {
    const order = story.lasting();
    // Reading the records again: the last time each square went in.
    const player = new BuildTracePlayer(chunks[0]!.open!);
    const last = new Map<number, number>();
    let record = 0;
    for (const { records } of chunks)
      for (let i = 0; i < records.length; record++) {
        i = player.apply(records, i);
        for (const q of player.last.added) last.set(q, record);
      }
    const times = order.map((group) => group.map((q) => last.get(q)!));
    for (const group of times) expect(new Set(group).size).toBe(1);
    const firsts = times.map(([at]) => at!);
    expect(firsts).toEqual([...firsts].sort((a, b) => a - b));
    // The grid is symmetric, so a group holds its squares' partners.
    for (const group of order)
      for (const q of group) expect(group).toContain(size * size - 1 - q);
  });

  it("keeps only arrangements that were held, each with every entry placed", () => {
    expect(story.arrangements.length).toBeGreaterThan(0);
    for (const { places } of story.arrangements)
      expect(places.every((p) => p !== null)).toBe(true);
  });

  it("carries the letters of the grid that was chosen", () => {
    const fill = new FillStory();
    fill.feed(story.fill!);
    const letters = [...result.pattern!.join("")];
    for (let step = 0; step < fill.steps; step++)
      for (const [square, letter] of fill.changesAt(step))
        if (fill.settledAt(square) === step)
          expect(letter).toBe(letters[square]);
  });

  it("knows the black squares an arrangement was tried with, step by step", () => {
    const one = story.arrangements.at(-1)!;
    const black = new Set(one.before);
    for (const { added, removed } of story.squaresOf(one)) {
      for (const q of added) black.add(q);
      for (const q of removed) black.delete(q);
    }
    expect(black.size).toBeGreaterThan(0);
  });
});

describe("a build with no theme entries", () => {
  it("still has the black squares that lasted, and the try they came from", () => {
    const story = new BuildStory();
    story.feed({
      open: { size: 3, themeEntries: [] },
      records: new Int32Array(),
    });
    // Clear the grid; two go in and one comes out; the filler takes it and fills it.
    story.feed({
      records: Int32Array.from([1, 4, 2, 0, 0, 8, 4, 0, 1, 0, 5, 8]),
    });
    expect(story.lasting()).toEqual([[8]]);
    expect(story.chosen).toBe(story.arrangements.at(-1));
  });
});

describe("why an arrangement was given up", () => {
  it("is the last reason the build gave", () => {
    const story = new BuildStory();
    story.feed({
      open: { size: 4, themeEntries: ["ABC"] },
      // It goes in at the first square, is given up, and goes somewhere else.
      records: Int32Array.from([1, 2, 0, 0, 0, 6, 3, -1, -1, 3, 0, 2, 0, 4, 0]),
    });
    expect(story.arrangements.map(({ why }) => why)).toEqual([3, 0]);
  });
});
