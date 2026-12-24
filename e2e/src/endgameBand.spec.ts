// The finished room's band above the board names the word the board lights. A clue too long for
// one line once wrapped and grew the band by a line, and on a desk the board under it moved down
// with it. The band has one height, the solving room's, so the board stands still whatever the
// clue. No backend: the built client's `?demo=endgame` lab, whose four room carries a short
// clue at 1-Across and a long one at 18-Across (demo/endgameFixtures.ts).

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

/** The solving room's band on a desk (apps/web/src/solveLayout/layout.ts, BAND): 3.25 text sizes. */
const SOLVE_BAND = 52;

interface Box {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

const rect = (page: Page, selector: string): Promise<Box> =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, left: r.left, width: r.width, height: r.height };
    });

/** Open a word from the clue list, as a person would, and wait for the band to name it. The list
 * stands beside the board where there is a side for it, and is a page of the column elsewhere. */
async function openWord(page: Page, name: string): Promise<void> {
  const list = page.getByRole("region", { name: "Clues" });
  const standing = await list.isVisible();
  if (!standing) await page.locator(".er-clues").click();
  await expect(list).toBeVisible();
  await list.getByRole("button", { name: new RegExp(`^${name}\\. `) }).click();
  if (!standing) await expect(list).toHaveCount(0);
  // The page has gone and the band has its new clue: measure once that has painted.
  await settle(page);
}

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 2200, height: 1200 },
  { width: 820, height: 1180 },
  { width: 960, height: 1000 },
  { width: 390, height: 844 },
];

for (const size of SIZES) {
  test(`at ${size.width} px a long clue in the band never moves the board`, async () => {
    const context = await browser.newContext({ ...PINNED, viewport: size });
    const page = await context.newPage();
    await page.goto(`${web.url}/?demo=endgame&room=four`);
    await expect(page.locator(".er-board")).toBeVisible();
    await settle(page);
    const desk = size.width >= 768;
    const band = desk
      ? "[data-part=clue-band]:not(.md\\:hidden)"
      : "[data-part=clue-band].md\\:hidden";

    await openWord(page, "1 Across");
    await expect(page.locator(band)).toContainText("Flat-topped rise");
    const short = await rect(page, ".er-board");
    const shortBand = await rect(page, band);
    await page.screenshot({
      path: `${process.env["BAND_SHOTS"] ?? "test-results"}/band-${size.width}-short.png`,
    });

    await openWord(page, "18 Across");
    await expect(page.locator(band)).toContainText("Charles and Ray");
    const long = await rect(page, ".er-board");
    const longBand = await rect(page, band);
    await page.screenshot({
      path: `${process.env["BAND_SHOTS"] ?? "test-results"}/band-${size.width}-long.png`,
    });

    expect(long, "the board's rect").toEqual(short);
    expect(longBand.height, "the band's height").toBeCloseTo(
      shortBand.height,
      1,
    );
    if (desk)
      expect(longBand.height, "the solving room's band").toBeCloseTo(
        SOLVE_BAND,
        1,
      );
    await context.close();
  });
}
