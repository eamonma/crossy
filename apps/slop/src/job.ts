// One puzzle, from where it was left to its end (design/slop/ARCHITECTURE.md section 1). What each step does
// is packages/slop's. This starts it, saves what it gives back, says what people may see of it, and stops
// when the job is no longer to be worked on.
import { ran, runStep } from "@crossy/slop";
import type {
  GridPort,
  ModelCall,
  ModelReply,
  Step,
  Tools,
  Work,
  WordsPort,
} from "@crossy/slop";
import type { Config } from "./config";
import { fault, note } from "./log";
import type { Model } from "./model";
import { patternOf, shownOf, stateAt } from "./shown";
import type { State } from "./shown";
import type { Held, Saved, Try } from "./tables";

export interface Making {
  readonly model: Model;
  readonly grids: GridPort;
  readonly words: WordsPort;
  readonly settings: Pick<Config, "models"> & {
    /** The most one puzzle may use of the model, in US dollars. */
    readonly puzzleUsd: number;
  };
}

/** A step that ends its maker each time would be tried by one after another. */
const MOST_TRIES = 2;
const RENEW_EVERY_MS = 5_000;
/** How often the patterns tried are written while a grid is being built. A screen asks every two seconds. */
const TRIES_EVERY_MS = 1_000;

const DROPPED = {
  ended: "dropped",
  text: "",
  tokensIn: 0,
  tokensCached: 0,
  tokensOut: 0,
  usd: 0,
} as const;

/** The same for one ask whoever makes it, so a step that is started again does the same thing. */
const seedOf = (askId: string): number => parseInt(askId.slice(0, 7), 16);

const isStep = (next: Work["next"]): next is Step =>
  next !== "done" && next !== "failed" && next !== "refused";

export interface Running {
  /** Resolves when nothing more will be written. Never rejects. */
  readonly ended: Promise<void>;
  /**
   * Leave the job for another maker, now. A build in hand is not waited for. `blameless`: the step in hand
   * was cut short by us, and does not count as started.
   */
  leave(how: { readonly blameless: boolean }): Promise<void>;
}

export function runJob(held: Held, making: Making): Running {
  const left = new AbortController();
  const until = performance.now() + held.leftMs;
  // A little after `until`, so a call that is cut short by this is seen to have run out of time.
  const deadline = AbortSignal.timeout(Math.max(0, Math.ceil(held.leftMs) + 5));
  const stopped = AbortSignal.any([left.signal, held.over]);
  const callable = AbortSignal.any([stopped, deadline]);
  const calls = new Set<Promise<unknown>>();
  /** How often the step in hand was started, and how often before this maker started it. */
  let starts = held.tries;
  let startsBefore = held.tries;
  let tried = held.tried;

  const renewing = setInterval(() => {
    held.renew().catch((error: unknown) => fault("renew", error));
  }, RENEW_EVERY_MS);

  const work = async (): Promise<void> => {
    let { work, state } = held;
    while (isStep(work.next)) {
      const step = work.next;
      const tries = (starts[step] ?? 0) + 1;
      if (tries > MOST_TRIES || performance.now() >= until) {
        note("failed", {
          ask: held.askId,
          step,
          why: tries > MOST_TRIES ? "tooOften" : "outOfTime",
        });
        await held.save(saveOf(held, work, unfinished));
        return;
      }
      if (!(await held.begin(step, tries))) return;
      startsBefore = starts;
      starts = { [step]: tries };
      const from = performance.now();
      const done = await stepOf(work);
      if (stopped.aborted) return;
      work = done;
      if (isStep(work.next)) state = stateAt(work.next, state);
      if (!(await held.save(saveOf(held, work, endOf(work, state))))) return;
      starts = startsBefore = {};
      note("step", {
        ask: held.askId,
        step,
        ms: Math.round(performance.now() - from),
        next: work.next,
        ...(step === "grid" && { grids: work.grids.length }),
        ...(step === "pick" && {
          grids: work.grids.length,
          ...work.passedOver,
        }),
        ...(work.failure !== null && { why: work.failure.because }),
      });
    }
  };

  /** One call, on the count before it is made. One that cannot be written down is not made. */
  const askAndPay = async (
    call: ModelCall,
    step: Step,
  ): Promise<ModelReply> => {
    const { model, settings } = making;
    const { name } = settings.models[call.model];
    const from = performance.now();
    const written = await held
      .pay(step, name, model.most(call))
      .catch((error: unknown) => {
        fault("pay", error);
        return "over" as const;
      });
    if (written === "monthFull") note("spending", { code: written });
    if (typeof written === "string") return DROPPED;
    const reply = await model.ask(call, callable);
    const { ended, tokensIn, tokensCached, tokensOut, usd } = reply;
    // Not corrected, it stays at its most.
    await held
      .paid(written.id, {
        step,
        task: call.task,
        model: call.model,
        tokensIn,
        tokensCached,
        tokensOut,
        usd,
        ended,
        ms: Math.round(performance.now() - from),
      })
      .catch((error: unknown) => fault("paid", error));
    return reply;
  };

  const stepOf = async (work: Work): Promise<Work> => {
    const tries = triesTo(held, () => (tried += 1));
    const { model, grids, words, settings } = making;
    const tools: Tools = {
      model: {
        most: (call) => model.most(call),
        async ask(call) {
          if (callable.aborted) return DROPPED;
          const asked = askAndPay(call, work.next as Step);
          calls.add(asked);
          try {
            return await asked;
          } finally {
            calls.delete(asked);
          }
        },
      },
      grids,
      words,
      clock: () => performance.now(),
      now: () => new Date().toISOString(),
      seed: seedOf(held.askId),
      // The time is the ask's, so what was spent in the line and by a maker that died counts.
      limits: {
        ms: ran(work) + Math.max(0, until - performance.now()),
        usd: settings.puzzleUsd - held.lostUsd,
      },
      tried: tries.add,
    };
    try {
      return await runStep(held.asked, work, tools);
    } finally {
      await tries.end();
    }
  };

  const ended = work()
    .catch((error: unknown) => fault("job", error))
    .then(() => Promise.allSettled(calls))
    // Given back however it ended, but by `leave` when we left. A step that threw has been counted, so it
    // is tried once more at most.
    .then(() => (left.signal.aborted ? undefined : held.release()))
    .catch((error: unknown) => fault("release", error))
    .finally(() => clearInterval(renewing));

  return {
    ended,
    async leave({ blameless }) {
      left.abort();
      // A call that is let go comes back at once, and what it had cost is written before the lease goes.
      await Promise.allSettled(calls);
      await held.release(blameless ? startsBefore : undefined);
    },
  };
}

const unfinished: Saved["end"] = { state: "failed", failed: "unfinished" };

function endOf(work: Work, state: State): Saved["end"] {
  switch (work.next) {
    case "done":
      return { state: "done", document: work.document };
    case "refused":
      return { state: "failed", failed: "refused" };
    case "failed":
      return { state: "failed", failed: work.failure!.why };
    default:
      return { state };
  }
}

const saveOf = (held: Held, work: Work, end: Saved["end"]): Saved => ({
  ...shownOf(work, held.asked.size),
  work,
  end,
});

/** The patterns tried in one step, written a few at a time while it runs. */
function triesTo(
  held: Held,
  number: () => number,
): {
  readonly add: (rows: readonly string[]) => void;
  end(): Promise<void>;
} {
  let waiting: Try[] = [];
  const write = async (): Promise<void> => {
    if (waiting.length === 0) return;
    const tries = waiting;
    waiting = [];
    await held.addTries(tries);
  };
  const writing = setInterval(() => {
    write().catch((error: unknown) => fault("tries", error));
  }, TRIES_EVERY_MS);
  return {
    add(rows) {
      const mask = patternOf(rows, held.asked.size);
      if (mask !== null) waiting.push({ n: number(), mask });
    },
    async end() {
      clearInterval(writing);
      await write();
    },
  };
}
