// What a search did to the letters, step by step, as an app plays it: numbers end to end, from the step
// it has got to. A step is 1 for a word that left a crossing entry with nothing and else 0, the entry,
// how many squares changed, then a square and its letter's code (0: taken out) for each, then the length
// of the word that failed and its letters' codes, or 0.
import type { RunState, TraceChunk, TraceLog } from "../contracts";
import { FillStory } from "../fill/fillStory";
import { TraceCode } from "../fill/players";

export interface StoryTeller {
  tell(run: RunState, from: number): object | null;
}

export function createStoryTeller(): StoryTeller {
  let of: TraceLog["chunks"] | null = null;
  let story = new FillStory();
  let fed = 0;
  return {
    tell(run, from) {
      if (run.status === "idle" || run.kind !== "fill") return null;
      const { chunks } = run.trace;
      if (chunks !== of) {
        of = chunks;
        story = new FillStory();
        fed = 0;
      }
      for (; fed < chunks.length; fed += 1)
        story.feed(chunks[fed] as TraceChunk);
      const steps: number[] = [];
      for (let at = from; at < story.steps; at += 1) {
        const { code, slot, word } = story.stepAt(at);
        const isDead = code === TraceCode.Dead;
        const changes = story.changesAt(at);
        steps.push(isDead ? 1 : 0, slot, changes.length);
        for (const [square, letter] of changes)
          steps.push(square, letter === "" ? 0 : letter.charCodeAt(0));
        steps.push(isDead ? word.length : 0);
        if (isDead) for (const letter of word) steps.push(letter.charCodeAt(0));
      }
      return {
        steps,
        next: story.steps,
        /** The squares of each entry, by the number the steps call it. */
        entries: from === 0 ? story.slots.map(({ squares }) => squares) : null,
        /** By square: the step that gave it the letter it ended with, or -1. */
        settled:
          run.status === "ended"
            ? Array.from({ length: story.rows * story.cols }, (_, square) =>
                story.settledAt(square),
              )
            : null,
      };
    },
  };
}
