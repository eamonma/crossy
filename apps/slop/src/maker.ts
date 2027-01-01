// The loop (design/slop/ARCHITECTURE.md section 1). It looks for an ask every second, works on two at once,
// and says every ten seconds that it is running. When nobody is waiting for a puzzle it looks for one that is
// done and has no ending yet (section 2a). Told to stop, it takes nothing new and gives back what it
// holds, so another maker carries on from the last step saved.
import { SLOP_LIMITS } from "@crossy/protocol";
import { runEnding } from "./endingJob";
import type { Endings } from "./endings";
import { runJob } from "./job";
import type { Making, Running } from "./job";
import { fault, note } from "./log";
import type { Tables } from "./tables";

const LOOK_EVERY_MS = 1_000;
const BEAT_EVERY_MS = 10_000;
/** Words that were erased leave what was made of them behind for this long at most. */
const TIDY_EVERY_MS = 60_000;
/** What was spent is looked at this often, to be told of. */
const NEWS_EVERY_MS = 60_000;

export interface Maker {
  /** When the database last took its word that it is running. Null before the first. */
  readonly beatAt: Date | null;
  /** Resolves once every job is given back. `blameless`: as `Running.leave` has it. */
  stop(how?: { readonly blameless: boolean }): Promise<void>;
}

export function startMaker(
  tables: Tables,
  endings: Endings,
  making: Making,
  { lookEveryMs = LOOK_EVERY_MS }: { readonly lookEveryMs?: number } = {},
): Maker {
  const running = new Set<Running>();
  const staging = new Set<Running>();
  let stopping = false;
  let beatAt: Date | null = null;

  const look = async (): Promise<void> => {
    for (const ask of await tables.failOld())
      note("failed", { ask, why: "outOfTime" });
    while (running.size < SLOP_LIMITS.atOnce && !stopping) {
      const held = await tables.claim();
      if (held === null) return lookForEndings();
      note("taken up", { ask: held.askId, at: held.work.next });
      const job = runJob(held, making);
      running.add(job);
      void job.ended.then(() => running.delete(job));
    }
  };

  /** Asked for only while a place for a puzzle is free and nobody wants it: puzzles go first. */
  const lookForEndings = async (): Promise<void> => {
    for (const ask of await endings.finishOld())
      note("ending given up", { ask, why: "outOfTime" });
    while (staging.size < SLOP_LIMITS.endingsAtOnce && !stopping) {
      const held = await endings.claim();
      if (held === null) return;
      note("ending taken up", { ask: held.askId, at: held.work.next });
      const ending = runEnding(held, making);
      staging.add(ending);
      void ending.ended.then(() => staging.delete(ending));
    }
  };

  const loops = [
    repeat("beat", BEAT_EVERY_MS, async () => {
      await tables.beat();
      beatAt = new Date();
    }),
    repeat("look", lookEveryMs, look),
    repeat("tidy", TIDY_EVERY_MS, async () => {
      await tables.tidy();
      await endings.tidy();
    }),
    repeat("spending", NEWS_EVERY_MS, async () => {
      for (const news of await tables.news()) note("spending", news);
    }),
  ];

  return {
    get beatAt() {
      return beatAt;
    },
    async stop(how = { blameless: true }) {
      stopping = true;
      // A look that has just taken something up adds it before it ends, so it is given back with the rest.
      await Promise.all(loops.map((end) => end()));
      const left = await Promise.allSettled(
        [...running, ...staging].map((job) => job.leave(how)),
      );
      for (const one of left)
        if (one.status === "rejected") fault("stop", one.reason);
    },
  };
}

/** Do this now, and again that long after each time it is done. Gives back how to end it. */
function repeat(
  what: string,
  ms: number,
  act: () => Promise<void>,
): () => Promise<void> {
  let over = false;
  let timer: NodeJS.Timeout | undefined;
  /** One line for an outage, however long it lasts. */
  let failing = false;
  const once = async (): Promise<void> => {
    try {
      await act();
      failing = false;
    } catch (error) {
      if (!failing) fault(what, error);
      failing = true;
    }
    if (!over) timer = setTimeout(() => (doing = once()), ms);
  };
  let doing = once();
  return () => {
    over = true;
    clearTimeout(timer);
    return doing;
  };
}
