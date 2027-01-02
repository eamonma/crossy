// A full board that is wrong, against the real session and a real Postgres (PROTOCOL.md section 6,
// `fullButWrong`; design/check-vote/UX.md U12): two people are told with the last letter, the letter that puts
// the board right takes the words away, and they are never there on the way to a finish.

import { expect, test } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { openRoom, squares } from "./room";

const harness = new SmokeHarness();
let browser: Browser;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start();
  browser = await launchBrowser();
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});

const WORDS = "The board is full, but something isn’t right";

test("the last letter says that the board is wrong, and the one that puts it right says nothing", async () => {
  const game = await harness.createGame();
  const pages = [await browser.newPage(), await browser.newPage()] as const;
  for (const page of pages)
    await page.addInitScript((words) => {
      // Every time the words are on the page, whoever looks.
      const seen = { times: 0 };
      Object.assign(window, { seenWords: seen });
      let there = false;
      new MutationObserver(() => {
        const now =
          document
            .querySelector("[data-part=full-board]")
            ?.textContent?.includes(words) === true;
        if (now && !there) seen.times += 1;
        there = now;
      }).observe(document, { childList: true, subtree: true });
    }, WORDS);
  const [typist, friend] = pages;
  await openRoom(typist, harness, game.gameId, game.hostToken);
  await openRoom(friend, harness, game.gameId, game.bToken);
  const line = (page: typeof typist) =>
    page
      .locator("[data-part=full-board]")
      .getByText(WORDS)
      // The line is there in every way that it can be set, and one is seen.
      .filter({ visible: true });
  const place = (cell: number, value: string) =>
    typist.evaluate(
      ([at, letter]) => window.__crossy!.store.placeLetter(at, letter),
      [cell, value] as const,
    );

  for (let cell = 0; cell < 24; cell += 1)
    await place(cell, "ABCDE"[cell % 5]!);
  await expect
    .poll(async () => (await squares(friend)).filter(Boolean).length)
    .toBe(24);
  for (const page of pages) await expect(line(page)).toBeHidden();

  await place(24, "Z");
  for (const page of pages) await expect(line(page)).toBeVisible();

  // On the narrowest phone the line, with the two lines of its button, lies over no row of the board.
  await friend.setViewportSize({ width: 320, height: 640 });
  await expect
    .poll(() =>
      friend.evaluate(() => {
        const box = (selector: string) =>
          document.querySelector(selector)!.getBoundingClientRect();
        return (
          innerWidth === 320 &&
          box("[data-part=full-board]").top >= box("[data-testid=grid]").bottom
        );
      }),
    )
    .toBe(true);
  await expect(line(friend)).toBeVisible();

  await place(24, "E");
  for (const page of pages) {
    await expect
      .poll(() => page.evaluate(() => window.__crossy!.store.status))
      .toBe("completed");
    await expect(line(page)).toBeHidden();
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { seenWords: { times: number } }).seenWords
            .times,
      ),
    ).toBe(1);
  }
  for (const page of pages) await page.close();
});
