// Deterministic waits for the layout and fit specs. A box is measured once the page has stopped
// moving for a reason we can name, never after a fixed sleep:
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
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
  });
}
