// Asking the account for something until it answers. A call that got no answer goes again, later and
// later, and at once when there is a reason to think it would work now. Only for calls that can be
// repeated.
import type { NoAnswer } from "../contracts";
import type { Later } from "./runSync";

const FIRST_MS = 2_000;
const LAST_MS = 60_000;
/** How long to wait after this many failures in a row. */
export const waitAfter = (failures: number, askedFor = 0): number =>
  Math.max(Math.min(FIRST_MS * 2 ** failures, LAST_MS), askedFor);

export interface Asking {
  /** Null when `stop` came first. */
  ask<T extends { readonly status: string }>(
    call: () => Promise<T | NoAnswer>,
  ): Promise<T | null>;
  /** Why there is no answer yet. */
  trouble(): NoAnswer["status"] | null;
  /** Ask again now. */
  wake(): void;
  stop(): void;
}

export function createAsking({
  after,
  changed,
}: {
  after: Later;
  /** `trouble` says something else now. */
  changed: () => void;
}): Asking {
  let stopped = false;
  const waiting = new Map<() => void, NoAnswer["status"]>();
  const wake = (): void => {
    for (const go of [...waiting.keys()]) go();
  };
  /** Until the time is up, or someone wakes it. A sign-in has no time. */
  const wait = (why: NoAnswer, failures: number): Promise<void> =>
    new Promise((resolve) => {
      const cancel =
        why.status === "offline"
          ? after(waitAfter(failures, why.retryAfterMs), () => go())
          : () => {};
      const go = (): void => {
        cancel();
        waiting.delete(go);
        changed();
        resolve();
      };
      waiting.set(go, why.status);
      changed();
    });
  return {
    async ask<T extends { readonly status: string }>(
      call: () => Promise<T | NoAnswer>,
    ) {
      for (let failures = 0; !stopped; failures += 1) {
        const answer = await call();
        if (stopped) break;
        if (answer.status !== "offline" && answer.status !== "notSignedIn")
          return answer as T;
        await wait(answer as NoAnswer, failures);
      }
      return null;
    },
    trouble: () => [...waiting.values()][0] ?? null,
    wake,
    stop() {
      stopped = true;
      wake();
    },
  };
}
