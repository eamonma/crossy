// A clock the test drives, for what the server does after a while: a silent socket let go, a seat read
// again, a room's grace run out. Timers and Date stand still until `advance`, so a machine that is slow
// between two lines of a test is not taken for a client that was slow between two frames.
//
// Sockets and Postgres stay real, and what they carry arrives when it arrives. So wait for that first
// (`until`, or a client's `handled`) and only then let time go by.
import { onTestFinished, vi } from "vitest";

const setRealTimeout = globalThis.setTimeout;
const breath = (): Promise<void> =>
  new Promise((resolve) => void setRealTimeout(resolve, 5));

export interface Clock {
  /** Let this much time go by, with everything that comes due in it. */
  advance(ms: number): Promise<void>;
  /** Wait until something is so. No time goes by meanwhile, or `every` milliseconds at each look. */
  until(is: () => boolean, every?: number): Promise<void>;
}

/** Stop the clock for the rest of the test. Whatever is to run by it has to be started after this. */
export function standingClock(): Clock {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "Date",
    ],
    // The pool hands out connections whose idle timers were set before the clock stood still.
    shouldClearNativeTimers: true,
  });
  onTestFinished(() => void vi.useRealTimers());
  return {
    async advance(ms) {
      await vi.advanceTimersByTimeAsync(ms);
    },
    async until(is, every = 0) {
      while (!is()) {
        if (every > 0) await vi.advanceTimersByTimeAsync(every);
        await breath();
      }
    },
  };
}
