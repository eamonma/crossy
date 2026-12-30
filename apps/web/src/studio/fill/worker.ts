// The autofill worker: host.ts, on a thread of its own.
import { createHost } from "@crossy/studio-desk/filler";
import { loadWordList } from "./loadWordList";
import type { FromWorker, ToWorker } from "@crossy/studio-desk/filler";

// The page's types are in force here, so a worker's own `postMessage` is spelt out.
const scope = globalThis as unknown as {
  postMessage(message: FromWorker, transfer: ArrayBuffer[]): void;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
};

// A message to ourselves comes back after the ones already waiting, and sooner than a timer.
const channel = new MessageChannel();
let next: (() => void) | null = null;
channel.port1.onmessage = () => next?.();

const hear = createHost({
  post: (m, transfer) => scope.postMessage(m, transfer),
  load: loadWordList,
  clock: () => performance.now(),
  later: (run) => {
    next = run;
    channel.port2.postMessage(0);
  },
});
scope.onmessage = (e) => hear(e.data);
