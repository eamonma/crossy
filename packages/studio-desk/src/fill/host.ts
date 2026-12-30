// The worker's side, without the worker: it takes messages, runs what they ask for in short slices,
// and posts what comes of it. Between slices the thread is free, so a stop or another question is
// heard within one slice.
import {
  AutofillJob,
  BuildJob,
  CandidatesJob,
  explainStep,
  FixesJob,
  findWords,
  scoresOf,
  survey,
  type Job,
  type Lexicon,
} from "@crossy/fill";
import type { Ask, FromWorker, ToWorker } from "./messages";
import { FillError } from "../contracts/fill";

/** Short enough that a stop feels like one. */
const SLICE_MS = 8;

export interface HostOptions {
  post(message: FromWorker, transfer: ArrayBuffer[]): void;
  /** Fetch and index a word list, saying how much of it has come, 0 to 1. */
  load(url: string, heard: (share: number) => void): Promise<Lexicon>;
  clock(): number;
  /** Run this after any waiting message has been heard. */
  later(run: () => void): void;
}

export function createHost({ post, load, clock, later }: HostOptions) {
  let lexicon: Lexicon | null = null;
  const jobs = new Map<number, Job<unknown>>();
  /** The last autofill, which `resume` goes on with. */
  let last: { requestId: string; job: AutofillJob } | null = null;
  let waiting = false;

  const say = (call: number, items: unknown[]) => {
    if (items.length) post({ type: "said", call, items }, buffersIn(items));
  };
  const finish = (call: number) => {
    jobs.delete(call);
    post({ type: "done", call }, []);
  };
  const fail = (call: number, e: unknown) => {
    jobs.delete(call);
    post(
      {
        type: "failed",
        call,
        code: "badRequest",
        detail: e instanceof Error ? e.message : String(e),
      },
      [],
    );
  };

  /** Questions answered at once. Null for one that takes time. */
  function answer(ask: Ask, lex: Lexicon): unknown {
    switch (ask.op) {
      case "survey":
        return survey(lex, ask.request);
      case "words":
        return findWords(lex, ask.request);
      case "scores":
        return scoresOf(lex, ask.words);
      case "step":
        return explainStep(lex, ask.request);
      default:
        return null;
    }
  }

  function begin(ask: Ask, lex: Lexicon) {
    switch (ask.op) {
      case "candidates":
        return new CandidatesJob(lex, ask.request, clock);
      case "autofill": {
        const job = new AutofillJob(lex, ask.request, clock);
        last = { requestId: ask.request.requestId, job };
        return job;
      }
      case "resume":
        if (last?.requestId !== ask.requestId || !last.job.resume(ask.budgetMs))
          throw new FillError("badRequest", "Nothing to go on with.");
        return last.job;
      case "fixes":
        return new FixesJob(lex, ask.request, clock);
      case "build":
        return new BuildJob(lex, ask.request, clock);
      default:
        throw new FillError("badRequest", `Answered already: ${ask.op}`);
    }
  }

  // One slice of each job in turn, then listen.
  function turn() {
    waiting = false;
    for (const [call, job] of [...jobs]) {
      if (!jobs.has(call)) continue;
      try {
        say(call, job.done ? [] : job.step(SLICE_MS));
        if (job.done) finish(call);
      } catch (e) {
        fail(call, e);
      }
    }
    goOn();
  }
  function goOn() {
    if (waiting || !jobs.size) return;
    waiting = true;
    later(turn);
  }

  return function hear(m: ToWorker): void {
    if (m.type === "load") {
      load(m.url, (share) => post({ type: "loading", share }, [])).then(
        (l) => {
          lexicon = l;
          post({ type: "ready" }, []);
        },
        (e: unknown) => post({ type: "loadFailed", detail: String(e) }, []),
      );
      return;
    }
    if (m.type === "stop") {
      const job = jobs.get(m.call);
      if (!job) return;
      const items = job.stop();
      if (!m.quietly) say(m.call, items);
      finish(m.call);
      return;
    }
    try {
      if (!lexicon) throw new FillError("badRequest", "No word list yet.");
      const answered = answer(m.ask, lexicon);
      if (answered !== null) {
        say(m.call, [answered]);
        finish(m.call);
        return;
      }
      jobs.set(m.call, begin(m.ask, lexicon));
      goOn();
    } catch (e) {
      fail(m.call, e);
    }
  };
}

/** The traces in these answers, which can be handed over rather than copied. */
function buffersIn(items: unknown[]): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const item of items) {
    const trace = (
      item as {
        trace?: { records: Int32Array; fill?: { records: Int32Array } };
      }
    ).trace;
    if (!trace) continue;
    for (const r of [trace.records, trace.fill?.records])
      if (r?.length) out.push(r.buffer as ArrayBuffer);
  }
  return out;
}
