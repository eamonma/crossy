// One building thread. It holds the word list, and works down a list of builds until it is told to stop or
// its time is up.
import { parentPort, workerData } from "node:worker_threads";
import { BuildJob, Lexicon } from "@crossy/fill";
import type { BuildResult } from "@crossy/fill";
import type { GridSet, GridTask } from "../grids";
import type { PackedWords } from "./wordStore";

export interface ThreadWork {
  readonly search: number;
  readonly size: number;
  readonly mostBlack: number;
  readonly sets: readonly GridSet[];
  readonly tasks: readonly GridTask[];
  readonly ms: number;
}
export type ThreadSays =
  | {
      readonly search: number;
      readonly set: number;
      readonly rows: readonly string[];
    }
  | { readonly search: number; readonly done: true };

const { letters, lengths, scores, crude } = workerData as PackedWords;
const lexicon = Lexicon.fromSorted(letters, lengths, scores, crude);
const clock = (): number => performance.now();

parentPort!.on("message", (work: ThreadWork) => {
  const until = clock() + work.ms;
  for (const { set, minScore, seed, budgetMs } of work.tasks) {
    const left = until - clock();
    if (left < 50) break;
    const { entries, leaveOut } = work.sets[set]!;
    const job = new BuildJob(
      lexicon,
      {
        requestId: String(work.search),
        size: work.size,
        themeEntries: entries,
        symmetry: "rotational",
        wordLists: [],
        minScore,
        excluded: leaveOut,
        ownWords: 0,
        maxBlackSquares: work.mostBlack,
        budgetMs: Math.min(budgetMs, left),
        seed,
      },
      clock,
    );
    while (!job.done)
      for (const said of job.step(200)) {
        const rows = (said as BuildResult).pattern;
        if (rows)
          parentPort!.postMessage({
            search: work.search,
            set,
            rows,
          } satisfies ThreadSays);
      }
  }
  parentPort!.postMessage({
    search: work.search,
    done: true,
  } satisfies ThreadSays);
});
