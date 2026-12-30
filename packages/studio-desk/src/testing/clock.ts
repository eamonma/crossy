// Time and ids for tests: the same every run, or the machine's own.
import type { Clock } from "../contracts";

export function newIds(): () => string {
  let made = 0;
  return () => `id-${++made}`;
}

/** The machine's timers, with a date that stands still. */
export const testClock = (now: () => number = () => 0): Clock => ({
  now,
  elapsed: () => 0,
  after(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
});
