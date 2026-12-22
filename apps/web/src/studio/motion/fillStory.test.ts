// What the letters do on the way in must be what the search did: these read recorded runs.
import { TraceCode, TracePlayer } from "../fill/players";
import { describe, expect, it } from "vitest";
import type { FillResult, TraceChunk } from "../contracts";
import { FillStory } from "./fillStory";
import { recordedRun } from "./recorded/runs.test-util";

const RUNS = ["small", "fifteen", "twentyOne"] as const;

function read(name: (typeof RUNS)[number]) {
  const run = recordedRun(name);
  const story = new FillStory();
  for (const { chunk } of run.chunks) story.feed(chunk as TraceChunk);
  return { run, story, result: run.result as FillResult };
}

describe.each(RUNS)("the story of a recorded fill: %s", (name) => {
  const { run, story, result } = read(name);

  it("ends on the letters autofill gave back", () => {
    const shown = new Map<number, string>();
    for (let step = 0; step < story.steps; step++)
      for (const [square, letter] of story.changesAt(step))
        if (letter === "") shown.delete(square);
        else shown.set(square, letter);
    expect(result.ending).toBe("filled");
    for (const [square, letter] of result.squares)
      expect(shown.get(square), `square ${square}`).toBe(letter);
  });

  it("holds the filler's own letters after every chunk", () => {
    const story = new FillStory();
    let player: TracePlayer | null = null;
    const shown = new Map<number, string>();
    let step = 0;
    for (const { chunk } of run.chunks as readonly { chunk: TraceChunk }[]) {
      if (chunk.open) player = new TracePlayer(chunk.open);
      player!.feed(chunk);
      story.feed(chunk);
      for (; step < story.steps; step++)
        for (const [square, letter] of story.changesAt(step))
          shown.set(square, letter);
      const { rows, cols } = story;
      for (let q = 0; q < rows * cols; q++)
        expect(shown.get(q) ?? "").toBe(player!.letterAt(q));
    }
  });

  it("knows the step at which each letter went in for good", () => {
    for (const [square] of result.squares) {
      const at = story.settledAt(square);
      expect(at).toBeGreaterThanOrEqual(0);
      let last = -1;
      for (let step = 0; step < story.steps; step++)
        if (story.changesAt(step).some(([q]) => q === square)) last = step;
      expect(at).toBe(last);
    }
  });

  it("names the word and the squares of each step", () => {
    for (let step = 0; step < story.steps; step++) {
      const { code, slot, word } = story.stepAt(step);
      if (code !== TraceCode.Try) continue;
      expect(word).toHaveLength(story.slots[slot]!.squares.length);
    }
  });
});

describe("the timing of a fill that is over", () => {
  const { story } = read("fifteen");

  it("plays every step, in order, and gives the time to the ones that lasted", () => {
    const times = story.schedule(0, 2000);
    expect(times).toHaveLength(story.steps);
    for (let i = 1; i < times.length; i++)
      expect(times[i]).toBeGreaterThanOrEqual(times[i - 1]!);
    expect(times[0]).toBeGreaterThanOrEqual(0);
    expect(times[times.length - 1]).toBeLessThanOrEqual(2000);
    const lasting = new Set(
      [...Array(story.rows * story.cols).keys()].map((q) => story.settledAt(q)),
    );
    let forLasting = 0;
    for (let i = 1; i < times.length; i++)
      if (lasting.has(i)) forLasting += times[i]! - times[i - 1]!;
    expect(forLasting).toBeGreaterThan(1000);
  });

  it("can be scheduled from part of the way in", () => {
    const from = Math.floor(story.steps / 2);
    const times = story.schedule(from, 1000);
    expect(times).toHaveLength(story.steps - from);
    expect(times[0]).toBeLessThan(200);
  });
});
