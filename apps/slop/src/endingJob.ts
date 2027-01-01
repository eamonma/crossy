// One ending, from where it was left to its end (design/slop/ARCHITECTURE.md section 2a). What each step does is
// packages/slop's. Nothing that goes wrong here is told to anybody: a puzzle without an ending is a puzzle.
import { runEndingStep } from "@crossy/slop";
import type { EndingWork } from "@crossy/slop";
import type { HeldEnding } from "./endings";
import { usedBy } from "./endings";
import { RENEW_EVERY_MS } from "./job";
import type { Making, Running } from "./job";
import { fault, note } from "./log";
import { payingModel } from "./paying";

/** A step that ends its maker each time would be tried by one after another. */
const MOST_TRIES = 2;

export function runEnding(held: HeldEnding, making: Making): Running {
  const left = new AbortController();
  const until = performance.now() + held.leftMs;
  const deadline = AbortSignal.timeout(Math.max(0, Math.ceil(held.leftMs) + 5));
  const stopped = AbortSignal.any([left.signal, held.over]);
  const callable = AbortSignal.any([stopped, deadline]);
  const calls = new Set<Promise<unknown>>();
  let starts = held.tries;
  let startsBefore = held.tries;
  const { askId: ask, subject } = held;

  const renewing = setInterval(() => {
    held.renew().catch((error: unknown) => fault("renew", error));
  }, RENEW_EVERY_MS);

  /** With the best there is, which may be nothing. */
  const give = (work: EndingWork, missed: string): EndingWork => ({
    ...work,
    next: "done",
    missed,
  });
  const work = async (): Promise<void> => {
    let { work } = held;
    while (work.next !== "done") {
      const step = work.next;
      const tries = (starts[step] ?? 0) + 1;
      const why =
        subject === null
          ? "noPuzzle"
          : tries > MOST_TRIES
            ? "tooOften"
            : performance.now() >= until
              ? "outOfTime"
              : null;
      if (subject === null || why !== null) {
        work = give(work, why!);
        note("ending given up", { ask, step, why: why! });
        await held.save(work);
        return;
      }
      if (!(await held.begin(step, tries))) return;
      startsBefore = starts;
      starts = { [step]: tries };
      const from = performance.now();
      const done = await runEndingStep(subject, work, {
        model: payingModel(held, step, {
          ...{ model: making.model, models: making.settings.models },
          ...{ callable, calls },
        }),
        stills: making.stills,
        clock: () => performance.now(),
        limits: {
          // The time is the ending's own, so what a maker that died spent of it counts.
          ms:
            work.clock.reduce((sum, { ms }) => sum + ms, 0) +
            Math.max(0, until - performance.now()),
          usd: making.settings.endingUsd - held.lostUsd,
        },
      });
      if (stopped.aborted) return;
      work = done;
      if (!(await held.save(work))) return;
      starts = startsBefore = {};
      note("ending step", {
        ...{ ask, step, next: work.next },
        ms: Math.round(performance.now() - from),
        ...(work.missed !== null && { why: work.missed }),
        ...(work.next === "done" && {
          events: work.show?.events.length ?? 0,
          cents: Math.round(usedBy(work) * 100),
        }),
      });
    }
  };

  const ended = work()
    .catch((error: unknown) => fault("ending", error))
    .then(() => Promise.allSettled(calls))
    .then(() => (left.signal.aborted ? undefined : held.release()))
    .catch((error: unknown) => fault("release", error))
    .finally(() => clearInterval(renewing));

  return {
    ended,
    async leave({ blameless }) {
      left.abort();
      await Promise.allSettled(calls);
      await held.release(blameless ? startsBefore : undefined);
    },
  };
}
