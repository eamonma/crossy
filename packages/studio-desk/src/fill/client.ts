// The page's side of the autofill worker. The worker starts, and the word list is fetched, on the
// first `ready` or the first question, which is when a puzzle opens.
import type {
  BuildResult,
  FillResult,
  FoundWords,
  StepAnswer,
  Survey,
} from "@crossy/fill";
import type { Ask, FromWorker, ToWorker } from "./messages";
import { FillError, type FillPort } from "../contracts/fill";

/** Enough of a Worker to run against, so tests can stand one in. */
export interface WorkerLike {
  postMessage(message: ToWorker): void;
  terminate(): void;
  onmessage: ((e: { readonly data: FromWorker }) => void) | null;
  onerror:
    ((e: { readonly message: string; preventDefault?(): void }) => void) | null;
  onmessageerror: (() => void) | null;
}

export interface FillClientOptions {
  spawn(): WorkerLike;
  listUrl: string;
}

export type FillStatus = "idle" | "loading" | "ready" | "failed";

export interface FillClient extends FillPort {
  readonly status: FillStatus;
  /** Called when the status changes, and with `restarted` when the worker stopped working and a
   * new one took its place. Returns how to stop listening. */
  watch(heard: (status: FillStatus, restarted: boolean) => void): () => void;
  /** Stop the worker and let go of the word list. */
  close(): void;
}

/** Give up after this many workers in a row stopped before finishing anything. */
const MOST_RESTARTS = 3;

/** The answers to one question, as they come. */
class Answers {
  private readonly items: unknown[] = [];
  private ended = false;
  private error: FillError | null = null;
  private wake: (() => void) | null = null;

  constructor(
    readonly requestId: string,
    /** What to answer if it is stopped before the worker has it. */
    readonly unheard: unknown[],
  ) {}

  say(items: unknown[]) {
    this.items.push(...items);
    this.wake?.();
  }
  end(error: FillError | null = null) {
    this.ended = true;
    this.error = error;
    this.wake?.();
  }
  get over() {
    return this.ended;
  }
  async *[Symbol.asyncIterator]() {
    for (;;) {
      if (this.items.length) yield this.items.shift();
      else if (this.error) throw this.error;
      else if (this.ended) return;
      else await new Promise<void>((done) => (this.wake = done));
    }
  }
}

export function createFillClient({
  spawn,
  listUrl,
}: FillClientOptions): FillClient {
  let worker: WorkerLike | null = null;
  let loaded: Promise<void> | null = null;
  let settle: { done(): void; fail(e: FillError): void } | null = null;
  let status: FillStatus = "idle";
  const hearing = new Set<(share: number) => void>();
  let crashes = 0;
  let calls = 0;
  const open = new Map<number, Answers>();
  const watchers = new Set<(s: FillStatus, restarted: boolean) => void>();

  const turnTo = (next: FillStatus, restarted = false) => {
    status = next;
    for (const heard of [...watchers]) heard(next, restarted);
  };

  function start(restarted = false): Promise<void> {
    const w = spawn();
    worker = w;
    loaded = new Promise<void>((done, fail) => (settle = { done, fail }));
    // Whoever asked hears of a failure. A restart may have nobody waiting.
    loaded.catch(() => {});
    w.onmessage = (e) => {
      if (w === worker) hear(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      if (w === worker) crashed(e.message);
    };
    w.onmessageerror = () => {
      if (w === worker) crashed("An answer could not be read.");
    };
    w.postMessage({ type: "load", url: listUrl });
    turnTo("loading", restarted);
    return loaded;
  }

  function drop() {
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
    worker = null;
    loaded = null;
  }

  function endAll(error: FillError) {
    const all = [...open.values()];
    open.clear();
    for (const a of all) a.end(error);
  }

  function crashed(detail: string) {
    const waiting = settle;
    settle = null;
    drop();
    crashes++;
    const again = crashes < MOST_RESTARTS;
    const error = new FillError(again ? "restarted" : "unavailable", detail);
    if (again) {
      const next = start(true);
      // The word list was still on its way, so no question had been sent: they wait for the new
      // one, and nothing is lost.
      if (waiting) return void next.then(waiting.done, waiting.fail);
    } else {
      waiting?.fail(error);
      turnTo("failed");
    }
    endAll(error);
  }

  function hear(m: FromWorker) {
    switch (m.type) {
      case "loading":
        for (const heard of [...hearing]) heard(m.share);
        return;
      case "ready":
        settle?.done();
        settle = null;
        return turnTo("ready");
      case "loadFailed": {
        const waiting = settle;
        settle = null;
        drop();
        waiting?.fail(new FillError("wordListUnavailable", m.detail));
        return turnTo("failed");
      }
      case "said":
        return open.get(m.call)?.say(m.items);
      case "done":
        crashes = 0;
        open.get(m.call)?.end();
        open.delete(m.call);
        return;
      case "failed":
        open.get(m.call)?.end(new FillError(m.code, m.detail));
        open.delete(m.call);
    }
  }

  function ready(heard?: (share: number) => void): Promise<void> {
    // A person asking again is a fresh start.
    if (!loaded) crashes = 0;
    const loading = loaded ?? start();
    if (heard === undefined) return loading;
    hearing.add(heard);
    return loading.finally(() => hearing.delete(heard));
  }

  async function* ask(
    requestId: string,
    question: Ask,
    unheard: unknown[] = [],
  ): AsyncGenerator<unknown> {
    const call = ++calls;
    const answers = new Answers(requestId, unheard);
    open.set(call, answers);
    try {
      await ready();
      // It may have been stopped, or its worker lost, while the word list was on its way.
      if (!answers.over)
        worker!.postMessage({ type: "ask", call, ask: question });
      yield* answers;
    } finally {
      if (open.delete(call))
        worker?.postMessage({ type: "stop", call, quietly: true });
    }
  }
  const typed = <T>(it: AsyncGenerator<unknown>) => it as AsyncGenerator<T>;

  /** A question with one answer. */
  async function once<T>(requestId: string, question: Ask): Promise<T> {
    for await (const answer of typed<T>(ask(requestId, question)))
      return answer;
    throw new FillError("badRequest", "Stopped before it was answered.");
  }

  const stoppedFill = (requestId: string): FillResult => ({
    type: "result",
    requestId,
    ending: "stopped",
    squares: [],
    filled: 0,
    entries: 0,
    trouble: null,
    hardest: [],
    ms: 0,
  });

  return {
    get status() {
      return status;
    },
    watch(heard) {
      watchers.add(heard);
      return () => void watchers.delete(heard);
    },
    ready,
    survey: (request) =>
      once<Survey>(request.requestId, { op: "survey", request }),
    findWords: (request) =>
      once<FoundWords>(request.requestId, { op: "words", request }),
    scores: (words) => once("scores", { op: "scores", words }),
    explainStep: (request) =>
      once<StepAnswer>(request.requestId, { op: "step", request }),
    candidates: (request) =>
      typed(ask(request.requestId, { op: "candidates", request })),
    autofill: (request) =>
      typed(
        ask(request.requestId, { op: "autofill", request }, [
          stoppedFill(request.requestId),
        ]),
      ),
    resume: (requestId, budgetMs) =>
      typed(
        ask(requestId, { op: "resume", requestId, budgetMs }, [
          stoppedFill(requestId),
        ]),
      ),
    suggestFixes: (request) =>
      typed(ask(request.requestId, { op: "fixes", request })),
    buildAround: (request) =>
      typed(
        ask(request.requestId, { op: "build", request }, [
          {
            type: "result",
            requestId: request.requestId,
            symmetry: request.symmetry,
            ending: "stopped",
            pattern: null,
            places: null,
            arrangements: 0,
            patterns: 0,
            ms: 0,
          } satisfies BuildResult,
        ]),
      ),
    cancel(requestId) {
      for (const [call, answers] of open) {
        if (answers.requestId !== requestId) continue;
        if (status === "ready")
          worker!.postMessage({ type: "stop", call, quietly: false });
        else {
          answers.say(answers.unheard);
          answers.end();
          open.delete(call);
        }
      }
    },
    close() {
      settle?.fail(new FillError("unavailable", "Closed."));
      settle = null;
      drop();
      endAll(new FillError("unavailable", "Closed."));
      crashes = 0;
      turnTo("idle");
    },
  };
}
