// How the news is dealt. An ask's number (looks/pick.ts, `dealOf`) deals all of it, so friends in one room
// read the same paper and the next puzzle has another.
import { deal as shuffled } from "../deal";
import type { Step } from "../../look";
import { NEWS, STORIES } from "./lines";
import type { Story } from "./lines";

const NAMES = Object.keys(STORIES) as Story[];
/** The steps that can go on for a while, and share the quiet news out between them. */
const LONG: readonly Step[] = [
  "ahead",
  "finding",
  "placing",
  "writing",
  "checking",
];
/** How much a step says of itself before there is nothing new to say. */
const FIRST = 3;

/** The one story of a wait. */
export const storyOf = (deal: number): Story => NAMES[deal % NAMES.length]!;

/** Everything a step has to say, in its order: the story's next chapter, two lines of the step's own, and
 * then a quiet one between every two for as long as there are any. */
export function newsOf(step: Step, deal: number): readonly string[] {
  const own = [STORIES[storyOf(deal)][step], ...shuffled(NEWS[step], deal)];
  const share = LONG.indexOf(step);
  const quiet =
    share === -1
      ? []
      : shuffled(NEWS.quiet, deal).filter((_, i) => i % LONG.length === share);
  return own.flatMap((line, i) => {
    const between = i < FIRST ? undefined : quiet[i - FIRST];
    return between === undefined ? [line] : [between, line];
  });
}

/** What there is to say with room for one line, or time for one. */
export const headlineOf = (step: Step, deal: number): string =>
  newsOf(step, deal)[0]!;
