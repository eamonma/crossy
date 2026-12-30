// A step of a run, in one plain sentence (copy/studioMotion.yaml).
import { Copy } from "@crossy/copy/studio";
import { Copy as Shared } from "@crossy/copy/web";
import { GaveUp, TraceCode } from "@crossy/studio-desk";
import type { FillStory } from "@crossy/studio-desk";
import type { Arrangement, BuildStory } from "./buildStory";

const words = Copy.studioMotion;

/** "51 Down", by the numbers of the grid the run was on. */
export function entryName(story: FillStory, slot: number): string {
  return Shared.solve.clueName({
    number: story.numberOf(slot),
    direction: story.slots[slot]!.dir,
  });
}

/** What a step of the fill did. Null for one that says nothing new: ruling out a word that has just
 * come out. */
export function sayStep(story: FillStory, step: number): string | null {
  const { code, slot, word, count, dead, status } = story.stepAt(step);
  const entry = slot < 0 ? "" : entryName(story, slot);
  switch (code) {
    case TraceCode.Pick:
      return words.step.next({ entry, count });
    case TraceCode.Try:
      return words.step.goesIn({ word, entry });
    case TraceCode.Dead:
      return dead < 0 || dead === slot
        ? words.step.wordFails({ word, entry })
        : words.step.deadEnd({ word, entry, crossing: entryName(story, dead) });
    case TraceCode.Undo:
      return words.step.comesOut({ word, entry });
    case TraceCode.Spent:
      return words.step.noneLeft({ entry });
    case TraceCode.Restart:
      return words.step.startsAgain;
    case TraceCode.End:
      return [
        words.step.filled,
        words.step.cannotBeFilled,
        words.step.outOfTime,
      ][status]!;
  }
  return null;
}

/** What changed from one arrangement of the theme entries to the next, and why the last was given
 * up. */
export function sayArrangement(
  story: BuildStory,
  was: Arrangement | null,
  now: Arrangement,
): string {
  // With no theme entry to place, all that changes is the black squares.
  if (story.themeEntries.length === 0)
    return [was && WHY_PATTERN[was.why], words.build.squaresGoIn]
      .filter(Boolean)
      .join(" ");
  if (was === null) return words.build.start;
  const moved = now.places.flatMap(({ square, dir }, i) => {
    const before = was.places[i]!;
    return before.square === square && before.dir === dir ? [] : [i];
  });
  const change =
    moved.length === 1
      ? words.build.moves({ word: story.themeEntries[moved[0]!]! })
      : moved.length > 1
        ? words.build.rearranged
        : "";
  return [WHY[was.why], change].filter(Boolean).join(" ");
}
const WHY_PATTERN: Record<number, string> = {
  [GaveUp.CannotBeFilled]: words.build.cannotBeFilled,
  [GaveUp.OutOfTime]: words.build.patternTooLong,
};
const WHY: Record<number, string> = {
  [GaveUp.CannotBeFilled]: words.build.cannotBeFilled,
  [GaveUp.OutOfTime]: words.build.tooLong,
  [GaveUp.NoPattern]: words.build.noBlackSquares,
  [GaveUp.MovedOn]: words.build.tooLong,
};
