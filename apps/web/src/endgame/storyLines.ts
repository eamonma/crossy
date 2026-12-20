// Story's facts about one word, in words: when it started and finished, and how many squares,
// letters and people went into it, and how long its clue runs. One reader for the phone's word view (EndgameColumn) and the
// party TV's page (party/tv/WordPage.tsx, through the follower), so a word reads the same on both.
// Pure.
import { Copy } from "@crossy/copy/web";
import type { StoryParts } from "./player";
import { clockDigits } from "./sentences";

/** "First letter 0:42 · Finished 6:10", and "Last change 8:01" when touched after. */
export function storyTimes(parts: StoryParts): string[] {
  const s = parts.story;
  const out: string[] = [];
  if (s.firstAt !== null)
    out.push(Copy.endgame.word.firstLetter({ time: clockDigits(s.firstAt) }));
  if (s.finishedAt !== null)
    out.push(Copy.endgame.word.finishedAt({ time: clockDigits(s.finishedAt) }));
  if (s.changedAfterFinish && s.lastAt !== null)
    out.push(Copy.endgame.word.lastChange({ time: clockDigits(s.lastAt) }));
  return out;
}

/** "5 squares · 9 letters typed · 3 people". */
export function storyCounts(parts: StoryParts): string {
  return [
    Copy.endgame.word.squares({ count: parts.word.cells.length }),
    Copy.endgame.word.typed({ count: parts.story.typed }),
    Copy.endgame.word.people({ count: parts.story.people }),
  ].join(" · ");
}

/** How long a clue runs, for its title's step down the scale: none, `long` past 70 characters,
 * `longest` past 110. */
export function clueLength(text: string): "long" | "longest" | undefined {
  const n = text.length;
  return n > 110 ? "longest" : n > 70 ? "long" : undefined;
}
