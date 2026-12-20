// The party TV's screening as a Page (party/tv/ScreeningPage.tsx; owner ruling 2026-12-19), on the
// built client's `?demo=party-tv&screening=1` lab: the worst room the fixtures make, the synthetic
// 21 by 21 folded to six people with the longest name and the longest clue (demo/
// partyTvScreening.ts). No backend.
//
//   - a word three people fought over: Story's page beside the board, the rows a window of whole
//     rows that never cuts one at its edge, the cast key lit for the word's people with a ring on
//     whoever's go is playing; then the word at rest;
//   - a word of 32 rows scrolls by whole rows the whole way through;
//   - a two-letter word;
//   - the plain replay: the screening's side, the cast key lit for whoever typed lately.
//
// With TV_STILLS set to a folder, each state is captured at 1920 by 1080.

import { chromium, expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { serveWeb } from "./harness";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
const STILLS = process.env["TV_STILLS"];

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await chromium.launch({ args: ["--disable-audio-output"] });
});

test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

async function tv(query: string): Promise<Page> {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  await page.goto(`${web.url}/?demo=party-tv&screening=1&${query}`);
  await expect(page.locator(".tv-page")).toBeVisible({ timeout: 20_000 });
  return page;
}

async function still(page: Page, name: string): Promise<void> {
  if (STILLS === undefined) return;
  await page.screenshot({ path: `${STILLS}/${name}.png` });
}

/** Every row shown lies wholly inside the rows' window; at least one is shown. */
async function wholeRows(page: Page): Promise<number> {
  const cut = await page.evaluate(() => {
    const list = document.querySelector(".tv-page-list");
    if (list === null) return { shown: 0, cut: ["no list"] };
    const box = list.getBoundingClientRect();
    // What a sofa can see: a row not hidden and not faded out.
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>(".tv-page-row"),
    ).filter((r) => {
      const style = getComputedStyle(r);
      return style.visibility !== "hidden" && Number(style.opacity) > 0.01;
    });
    const cut = rows
      .map((r, i) => ({ i, r: r.getBoundingClientRect() }))
      .filter(({ r }) => r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5)
      .map(
        ({ i, r }) =>
          `row ${i}: ${r.top}-${r.bottom} in ${box.top}-${box.bottom}`,
      );
    return { shown: rows.length, cut };
  });
  expect(cut.cut).toEqual([]);
  expect(cut.shown).toBeGreaterThan(0);
  return cut.shown;
}

/** Let the rows' glide land before measuring them. */
const glide = (page: Page) => page.waitForTimeout(900);

test("a word three people fought over: Story's page beside the board, whole rows, the cast key lit for the word", async () => {
  test.setTimeout(90_000);
  const page = await tv("word=6D");
  const word = page.locator(".tv-page-word");
  await expect(word).not.toHaveAttribute("data-off", /.*/, { timeout: 10_000 });
  await expect(word.locator(".tv-word-label")).toHaveText("6 Down");
  await expect(page.locator(".tv-cast-who")).toHaveCount(6);
  await expect(page.locator(".tv-cast-name").first()).toBeVisible();

  // Mid-replay: a go playing, its typist ringed in the key.
  await expect(page.locator(".tv-page-row[data-state=now]")).toHaveCount(1, {
    timeout: 15_000,
  });
  await page.waitForTimeout(1500);
  await expect(page.locator(".tv-cast-who[data-playing]")).toHaveCount(1);
  const lit = await page.locator(".tv-cast-who[data-lit]").count();
  expect(lit).toBeGreaterThanOrEqual(2);
  expect(lit).toBeLessThan(6);
  await glide(page);
  await wholeRows(page);
  await still(page, "01-tv-word-mid-replay");

  // At rest: the word whole, no go playing, every row played.
  await expect(page.locator(".tv-lifted")).toHaveAttribute(
    "data-phase",
    "held",
    { timeout: 30_000 },
  );
  await expect(page.locator(".tv-cast-who[data-playing]")).toHaveCount(0);
  await glide(page);
  await wholeRows(page);
  await still(page, "02-tv-word-at-rest");
  await page.close();
});

test("a word of 32 rows scrolls by whole rows the whole way through", async () => {
  test.setTimeout(90_000);
  const page = await tv("word=40D");
  await expect(page.locator(".tv-page-row")).toHaveCount(32, {
    timeout: 10_000,
  });
  await expect(page.locator(".tv-page-row[data-state=now]")).toHaveCount(1, {
    timeout: 15_000,
  });
  for (let i = 0; i < 6; i += 1) {
    await wholeRows(page);
    await page.waitForTimeout(1300);
  }
  await expect(page.locator(".tv-lifted")).toHaveAttribute(
    "data-phase",
    "held",
    { timeout: 30_000 },
  );
  await glide(page);
  await wholeRows(page);
  await page.close();
});

test("a two-letter word", async () => {
  test.setTimeout(60_000);
  const page = await tv("word=48D");
  await expect(page.locator(".tv-page-word .tv-word-label")).toHaveText(
    "48 Down",
  );
  await expect(page.locator(".tv-lifted")).toHaveAttribute(
    "data-phase",
    "held",
    { timeout: 30_000 },
  );
  await glide(page);
  await wholeRows(page);
  await still(page, "03-tv-two-letter-word");
  await page.close();
});

test("the plain replay: the screening's side, the cast key lit for whoever typed lately", async () => {
  test.setTimeout(60_000);
  const page = await tv("play=1&at=0.3");
  await expect(page.locator(".tv")).toHaveAttribute(
    "data-screening",
    "playing",
  );
  await expect(page.locator(".tv-page-word")).toHaveCount(0);
  await expect(page.locator(".tv-screening-side")).toBeVisible();
  await expect(page.locator(".tv-cast-who")).toHaveCount(6);
  await expect(page.locator(".tv-cast-who[data-lit]").first()).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(1200);
  await still(page, "04-tv-plain-replay");
  await page.close();
});
