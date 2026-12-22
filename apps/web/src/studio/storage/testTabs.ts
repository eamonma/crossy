// For tests: several tabs of one browser, sharing locks and a channel.
import type { TabChannel, TabMessage } from "./changes";
import type { Locks } from "./editLock";

/** A row of tabs that hear each other. */
export function tabRow(): () => TabChannel {
  const tabs = new Set<(message: TabMessage) => void>();
  return () => {
    const mine = new Set<(message: TabMessage) => void>();
    const hear = (message: TabMessage) => mine.forEach((l) => l(message));
    tabs.add(hear);
    return {
      send: (message) =>
        tabs.forEach((tab) => {
          if (tab !== hear) tab(message);
        }),
      listen: (listener) => {
        mine.add(listener);
        return () => mine.delete(listener);
      },
      close: () => tabs.delete(hear),
    };
  };
}

/** The browser's locks: one holder a name, the rest in line, with `ifAvailable`, `steal` and
 * `signal` as the Web Locks standard has them. Only exclusive locks. */
export function fakeLocks(): Locks {
  interface Ask {
    grant(): void;
    fail(error: unknown): void;
  }
  const holding = new Map<string, Ask>();
  const line = new Map<string, Ask[]>();
  const aborted = (): Error =>
    Object.assign(new Error("aborted"), { name: "AbortError" });

  const request = (
    name: string,
    options: LockOptions,
    callback: (lock: Lock | null) => unknown,
  ): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const next = (): void => {
        holding.delete(name);
        line.get(name)?.shift()?.grant();
      };
      const ask: Ask = {
        fail: reject,
        grant() {
          holding.set(name, ask);
          void Promise.resolve(
            callback({ name, mode: "exclusive" } as Lock),
          ).then((value) => {
            if (holding.get(name) === ask) next();
            resolve(value);
          }, reject);
        },
      };
      if (options.ifAvailable === true && holding.has(name)) {
        void Promise.resolve(callback(null)).then(resolve, reject);
        return;
      }
      if (options.steal === true) holding.get(name)?.fail(aborted());
      if (options.steal === true || !holding.has(name)) return ask.grant();
      const waiting = line.get(name) ?? [];
      line.set(name, waiting);
      waiting.push(ask);
      options.signal?.addEventListener("abort", () => {
        const at = waiting.indexOf(ask);
        if (at < 0) return;
        waiting.splice(at, 1);
        reject(aborted());
      });
    });
  return { request } as Locks;
}
