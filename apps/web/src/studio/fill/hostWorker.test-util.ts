// The real filler for a test, on this thread: the worker's side joined to the page's by copied
// messages, as a real worker's are.
import { Lexicon } from "@crossy/fill";
import { createFillClient } from "./client";
import type { FillClient, WorkerLike } from "./client";
import { createHost } from "./host";
import type { HostOptions } from "./host";
import type { FromWorker, ToWorker } from "./messages";

/** A worker made of host.ts, on this thread. */
export class HostWorker implements WorkerLike {
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  terminated = false;
  readonly heard: ToWorker[] = [];
  private readonly hear: (m: ToWorker) => void;

  constructor(load: HostOptions["load"]) {
    this.hear = createHost({
      post: (m, transfer) => {
        const data = structuredClone(m, { transfer });
        setTimeout(() => {
          if (!this.terminated)
            this.onmessage?.({ data } as MessageEvent<FromWorker>);
        });
      },
      load,
      clock: () => performance.now(),
      later: (run) => void setTimeout(() => !this.terminated && run()),
    });
  }
  postMessage(m: ToWorker) {
    const data = structuredClone(m);
    this.heard.push(data);
    setTimeout(() => !this.terminated && this.hear(data));
  }
  terminate() {
    this.terminated = true;
  }
  crash() {
    this.onerror?.({ message: "out of memory" } as ErrorEvent);
  }
}

/** Autofill that knows only these words, at score 60 unless one is given. */
export function smallFill(
  words: readonly (string | readonly [string, number])[],
  crude: readonly string[] = [],
): FillClient {
  const lexicon = Lexicon.fromEntries(
    words.map((word) => (typeof word === "string" ? [word, 60] : word)),
    new Set(crude),
  );
  return createFillClient({
    spawn: () => new HostWorker(() => Promise.resolve(lexicon)),
    listUrl: "/words",
  });
}
