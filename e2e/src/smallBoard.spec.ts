// A finished room on a small phone: the board yields space, never the controls. The board keeps
// the solve's rect (15 px squares at least) and once stood at its full height, so on a 320 px
// phone a 21 by 21 pushed the bar (replay, the clue page's circle) and the column under it out of
// the viewport, and squares past the right edge were clipped with no way to reach them. Every
// control of the finished room is in the viewport and tappable, and every square is in reach by
// scrolling the board's stage, for a 15 by 15 and a 21 by 21 at 320 and 375 px. No backend: the
// built client's `?demo=endgame` lab (four is 15 by 15, big is 21 by 21).

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
});

test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

/** The finished room's standing controls: the band's (previous, the clue, next), the bar's
 * (react, replay and its steps, the clue page's circle) and the column header's. The log's rows
 * are buttons too, but they scroll in the column by design. */
const CONTROLS = [
  "[data-testid=endgame] [data-part=clue-band] button:visible",
  "[data-testid=endgame] .er-bar button:visible",
  "[data-testid=endgame] .ec-header button:visible",
].join(", ");

/** Each control must sit inside the viewport and be the element a tap at its centre reaches. */
async function outOfReach(page: Page): Promise<string[]> {
  return page.locator(CONTROLS).evaluateAll((els) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const out: string[] = [];
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const name =
        el.getAttribute("aria-label") ?? el.textContent ?? el.className;
      if (
        r.left < -0.5 ||
        r.top < -0.5 ||
        r.right > vw + 0.5 ||
        r.bottom > vh + 0.5
      ) {
        out.push(
          `${name}: outside the viewport (${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)})`,
        );
        continue;
      }
      const hit = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + r.height / 2,
      );
      if (!hit || !(el === hit || el.contains(hit)))
        out.push(`${name}: covered at its centre`);
    }
    return out;
  });
}

/** Scroll the stage to its end both ways: is the board's far corner then inside the stage and
 * the viewport? A stage that clips without scrolling leaves it out. */
async function farCornerInReach(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".er-stage")!;
    stage.scrollTo(stage.scrollWidth, stage.scrollHeight);
    const s = stage.getBoundingClientRect();
    const b = document.querySelector(".er-board")!.getBoundingClientRect();
    const fits = (x: number, y: number) =>
      x >= s.left - 0.5 &&
      x <= s.right + 0.5 &&
      y >= s.top - 0.5 &&
      y <= s.bottom + 0.5 &&
      x <= window.innerWidth + 0.5 &&
      y <= window.innerHeight + 0.5;
    const ok = fits(b.right, b.bottom);
    stage.scrollTo(0, 0);
    return ok;
  });
}

const ROOMS = [
  { room: "four", size: "15 by 15" },
  { room: "big", size: "21 by 21" },
];
const PHONES = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
];

for (const { room, size } of ROOMS) {
  for (const phone of PHONES) {
    test(`at ${phone.width} by ${phone.height} a finished ${size} room keeps every control in reach`, async () => {
      const context = await browser.newContext({
        ...PINNED,
        viewport: phone,
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      await page.goto(`${web.url}/?demo=endgame&room=${room}&prose=1`);
      await expect(page.locator(".er-board")).toBeVisible();
      await expect(page.locator(".er-clues")).toBeVisible();
      await settle(page);
      await page.screenshot({
        path: `${process.env["SMALL_SHOTS"] ?? "test-results"}/small-${room}-${phone.width}.png`,
      });
      // The board's stage stands in the viewport, and every square is in reach: scrolled to
      // its far corner, the board's last square is inside the stage and the viewport.
      await expect(page.locator(".er-stage")).toBeInViewport({ ratio: 1 });
      expect(await farCornerInReach(page)).toBe(true);
      // Replay and the clue page's circle are the bar's: wholly in the viewport.
      await expect(page.locator(".er-clues")).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".er-play")).toBeInViewport({ ratio: 1 });
      expect(await outOfReach(page)).toEqual([]);
      // The clue page opens in reach, too.
      await page.locator(".er-clues").tap();
      const list = page.getByRole("region", { name: "Clues" });
      await expect(list).toBeVisible();
      await settle(page);
      await expect(list.getByRole("button").first()).toBeInViewport();
      await context.close();
    });
  }
}
