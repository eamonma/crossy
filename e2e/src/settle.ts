// What the specs wait for when it is not an element. A spec never sleeps (eslint.config.js holds it to
// that): it waits for a page to settle, for a number of frames, for something to come to rest, or, where
// nothing may happen, it looks all the while.
//
// A box is measured once the page has stopped moving for a reason we can name:
//
// - its fonts have loaded (document.fonts.ready), so a face swap cannot move it after the read;
// - every finite animation running on the page has finished (an infinite one, the skeleton's
//   shimmer, never ends and never moves a box, so it is not waited on);
// - two animation frames have passed, so the layout those produced has been painted and any
//   layout-shift entry for it has been delivered to a PerformanceObserver.
//
// Time is pinned the same way: every context these specs open reads one timezone and one locale,
// and a spec whose page shows a clock freezes the page's Date (page.clock.setFixedTime) at the
// moment its fixtures are stamped from, so the clock reads the same on any day the spec runs.

import { setTimeout as delay } from "node:timers/promises";
import { expect } from "@playwright/test";
import type { BrowserContextOptions, Page } from "@playwright/test";

/** One timezone and one locale for every layout spec: nothing drawn depends on the machine. */
export const PINNED: BrowserContextOptions = {
  timezoneId: "UTC",
  locale: "en-US",
};

/** Wait until fonts are in, finite animations are done, and two frames have painted. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    // A finished animation can start another (a choreography's next beat), so look again,
    // a bounded number of times, until none is running.
    for (let pass = 0; pass < 10; pass++) {
      const finite = document
        .getAnimations()
        .filter(
          (a) =>
            a.playState === "running" &&
            a.effect?.getComputedTiming().endTime !== Infinity,
        );
      if (finite.length === 0) break;
      await Promise.all(finite.map((a) => a.finished.catch(() => undefined)));
    }
    await document.fonts.ready;
  });
  await frames(page, 2);
}

/** Wait for the page to draw this many frames. After two, what was asked of it is on the screen. */
export const frames = (page: Page, count = 2): Promise<void> =>
  page.evaluate(
    (n) =>
      new Promise<void>((done) => {
        let left = n;
        const next = (): void => {
          if (left-- > 0) requestAnimationFrame(next);
          else done();
        };
        next();
      }),
    count,
  );

type Seen = string | number | boolean | object | null | undefined;

/** Wait until something comes to a value, then look for `ms` milliseconds: it may not leave it. For what
 * must happen once, or never, where time is what is tested. */
export async function staysAt(
  look: () => Promise<Seen>,
  value: Seen,
  ms: number,
): Promise<void> {
  await expect.poll(look).toEqual(value);
  const until = performance.now() + ms;
  while (performance.now() < until) {
    await delay(50);
    expect(await look()).toEqual(value);
  }
}

/** Wait until something reads the same for ten frames together, and return it: a glide that no animation
 * of the page's names. */
export async function atRest<T>(
  page: Page,
  look: () => Promise<T>,
): Promise<T> {
  let last = await look();
  await expect
    .poll(async () => {
      await frames(page, 10);
      const was = last;
      last = await look();
      return JSON.stringify(last) === JSON.stringify(was);
    })
    .toBe(true);
  return last;
}

/** Let time go by, for a reason that no state of the page can say: how fast a person may act, or the
 * moment a picture for review is taken at. */
export const pauseFor = (ms: number, why: string): Promise<void> =>
  delay(ms).then(() => void why);
