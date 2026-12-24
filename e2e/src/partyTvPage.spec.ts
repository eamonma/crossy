// The party TV's screening as a Page (party/tv/ScreeningPage.tsx; owner ruling 2026-12-19), on the
// built client's `?demo=party-tv&screening=1` lab: the worst room the fixtures make, the synthetic
// 21 by 21 folded to six people with the longest name and the longest clue (demo/
// partyTvScreening.ts). No backend.
//
//   - a word three people fought over: Story's page beside the board, the rows on a track that at
//     rest never cuts one at its edge, the cast key lit for the word's people with a ring on
//     whoever's go is playing; then the word at rest;
//   - a word of 32 rows glides the whole way through without a blink, and rests on whole rows;
//   - a two-letter word;
//   - the plain replay: the screening's side, the cast key lit for whoever typed lately;
//   - a word's goes never blink: a row inside the rows' box is always seen while the word plays;
//   - a word shown and closed in a room resting on its end row keeps the page and its cast key:
//     the TV never swaps to the finish and back around a word.
//
// With TV_STILLS set to a folder, each state is captured at 1920 by 1080.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
const STILLS = process.env["TV_STILLS"];

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser(["--disable-audio-output"]);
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

/** At rest, every row the rows' box shows lies wholly inside it, none cut at its edge; at least
 * one is shown. Measured on a frame where the track stands where it is going (pageRows.ts). */
async function wholeRows(page: Page): Promise<number> {
  const cut = await page.evaluate(
    () =>
      new Promise<{ shown: number; cut: string[] }>((done) => {
        const t0 = performance.now();
        const frame = () => {
          const list = document.querySelector(".tv-page-list");
          const track = document.querySelector<HTMLElement>(".tv-page-rows");
          if (list === null || track === null)
            return done({ shown: 0, cut: ["no list"] });
          const going = new DOMMatrix(track.style.transform || "none").m42;
          const at = new DOMMatrix(getComputedStyle(track).transform).m42;
          if (Math.abs(going - at) > 0.5 && performance.now() - t0 < 4_000)
            return void requestAnimationFrame(frame);
          const box = list.getBoundingClientRect();
          const rows = Array.from(
            document.querySelectorAll<HTMLElement>(".tv-page-row"),
          )
            .map((r, i) => ({ i, r: r.getBoundingClientRect() }))
            .filter(
              ({ r }) => r.bottom > box.top + 0.5 && r.top < box.bottom - 0.5,
            );
          const cut = rows
            .filter(
              ({ r }) => r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5,
            )
            .map(
              ({ i, r }) =>
                `row ${i}: ${r.top}-${r.bottom} in ${box.top}-${box.bottom}`,
            );
          done({ shown: rows.length, cut });
        };
        requestAnimationFrame(frame);
      }),
  );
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

test("a word of 32 rows glides the whole way through without a blink, and rests on whole rows", async () => {
  test.setTimeout(90_000);
  const page = await tv("word=40D");
  await expect(page.locator(".tv-page-row")).toHaveCount(32, {
    timeout: 10_000,
  });
  await expect(page.locator(".tv-page-row[data-state=now]")).toHaveCount(1, {
    timeout: 15_000,
  });
  expect(await blinks(page, 6_000)).toEqual([]);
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

/** Every frame for `ms`: the go rows lying wholly inside the rows' box that a sofa cannot see. */
async function blinks(page: Page, ms: number): Promise<string[]> {
  return page.evaluate(
    (ms) =>
      new Promise<string[]>((done) => {
        const out: string[] = [];
        const t0 = performance.now();
        const frame = () => {
          const list = document.querySelector(".tv-page-list");
          if (list !== null) {
            const box = list.getBoundingClientRect();
            document
              .querySelectorAll<HTMLElement>(".tv-page-row")
              .forEach((r, i) => {
                const b = r.getBoundingClientRect();
                if (b.top < box.top - 0.5 || b.bottom > box.bottom + 0.5)
                  return;
                const style = getComputedStyle(r);
                if (
                  style.visibility === "hidden" ||
                  Number(style.opacity) < 0.3
                )
                  out.push(
                    `${Math.round(performance.now() - t0)} ms: row ${i} unseen`,
                  );
              });
          }
          if (performance.now() - t0 < ms) requestAnimationFrame(frame);
          else done(out);
        };
        requestAnimationFrame(frame);
      }),
    ms,
  );
}

test("a word's goes never blink: every row inside the rows' box is seen, frame by frame, while the word plays", async () => {
  test.setTimeout(90_000);
  const page = await tv("word=6D");
  await expect(page.locator(".tv-page-row[data-state=now]")).toHaveCount(1, {
    timeout: 15_000,
  });
  expect(await blinks(page, 9_000)).toEqual([]);
  await page.close();
});

test("a word shown and closed in a room resting on its end keeps the page: the cast key never leaves", async () => {
  test.setTimeout(90_000);
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  await page.goto(`${web.url}/?demo=party-tv&screening=1&fresh=1`);
  await expect(page.locator(".tv")).toBeVisible({ timeout: 20_000 });
  const show = (word: string | null) =>
    page.evaluate((w) => {
      (
        window as unknown as {
          partyTvLab: { show(w: string | null): void };
        }
      ).partyTvLab.show(w);
    }, word);
  await show("46A");
  await expect(page.locator(".tv-lifted")).toHaveAttribute(
    "data-phase",
    "held",
    { timeout: 30_000 },
  );
  await show(null);
  // Through the word going down and well after: the page and its cast key stand, the finish
  // never comes back over them.
  const swaps = await page.evaluate(
    () =>
      new Promise<string[]>((done) => {
        const out: string[] = [];
        const t0 = performance.now();
        const frame = () => {
          const t = Math.round(performance.now() - t0);
          if (document.querySelector(".tv-cast") === null)
            out.push(`${t} ms: no cast key`);
          if (document.querySelector(".tv-stage") !== null)
            out.push(`${t} ms: the finish stage`);
          if (performance.now() - t0 < 3_000) requestAnimationFrame(frame);
          else done(out);
        };
        requestAnimationFrame(frame);
      }),
  );
  expect(swaps.slice(0, 3)).toEqual([]);
  await expect(page.locator(".tv-page-word")).toHaveCount(0);
  await page.close();
});
