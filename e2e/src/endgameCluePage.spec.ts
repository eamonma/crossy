// The finished room's clue list is a page of the column, after Paper and Story, in their frame.
// The circle at the bar's end opens it and focus moves in; Down moves between rows; Enter opens
// that word's Story; Escape closes it and gives focus back to the circle. The board never moves.
// No backend: the built client's `?demo=endgame` lab, which draws the production room, served as
// static files. The endgame spec opens the same page in a real finished room.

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

const rectOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    });
const focusedLabel = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute("aria-label"));

for (const [width, height] of [
  [390, 844],
  [960, 1000],
] as const) {
  test(`at ${width} px the clue list is a page of the column: open, Down, Enter into Story, Escape back to the circle, and the board never moves`, async () => {
    const phone = width < 768;
    const context = await browser.newContext({
      ...PINNED,
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
    });
    const page = await context.newPage();
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(e.message));
    await page.goto(`${web.url}/?demo=endgame&room=four&prose=1`);
    const control = page.locator(".er-clues");
    await expect(control).toBeVisible();
    await expect(control).toHaveAttribute("aria-expanded", "false");
    await settle(page);
    const board = await rectOf(page, ".board-fit");
    const column = await rectOf(page, ".er-column");

    const list = page.getByRole("region", { name: "Clues" });
    const rows = list.getByRole("button", { name: /^\d+ (Across|Down)\. / });

    // Open: a labelled region in the column's frame, focus on the first clue.
    await control.click();
    await expect(list).toBeVisible();
    await expect(control).toHaveAttribute("aria-expanded", "true");
    expect(await rows.count()).toBeGreaterThan(40);
    await settle(page);
    const first = await rows.nth(0).getAttribute("aria-label");
    const second = await rows.nth(1).getAttribute("aria-label");
    expect(first).toMatch(/^1 Across\. /);
    expect(await focusedLabel(page)).toBe(first);
    const box = await list.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(column[0]! - 0.5);
    expect(box!.y).toBeGreaterThanOrEqual(column[1]! - 0.5);
    expect(box!.x + box!.width).toBeLessThanOrEqual(
      column[0]! + column[2]! + 0.5,
    );
    expect(await rectOf(page, ".board-fit"), "open").toEqual(board);

    // Down moves to the next clue; Up and Down never step the play under it.
    await page.keyboard.press("ArrowDown");
    expect(await focusedLabel(page)).toBe(second);

    // Enter opens that word's Story and the page closes.
    await page.keyboard.press("Enter");
    await expect(list).toHaveCount(0);
    const name = /^(\d+ (?:Across|Down))\./.exec(second!)![1]!;
    await expect(page.locator(".ec-close")).toHaveAttribute(
      "aria-label",
      `Close ${name}`,
    );
    await settle(page);
    expect(await rectOf(page, ".board-fit"), "story").toEqual(board);

    // Reopened over Story, focus lands on the word open in Story, the one current row.
    await control.click();
    await expect(list).toBeVisible();
    expect(await focusedLabel(page)).toBe(second);
    await expect(list.locator("[aria-current=true]")).toHaveCount(1);

    // Escape closes the page, not Story under it, and focus returns to the circle.
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(control).toBeFocused();
    await expect(control).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".ec-close")).toHaveAttribute(
      "aria-label",
      `Close ${name}`,
    );
    await settle(page);
    expect(await rectOf(page, ".board-fit"), "closed").toEqual(board);
    expect(problems).toEqual([]);
    await context.close();
  });
}

test("at 1440 px the list stands on the board's other side: no circle, a clue opens its Story, Escape closes that, and the board never moves", async () => {
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${web.url}/?demo=endgame&room=four&prose=1`);
  const list = page.getByRole("region", { name: "Clues" });
  await expect(list).toBeVisible();
  await expect(page.locator(".er-clues")).toHaveCount(0);
  await settle(page);
  const board = await rectOf(page, ".board-fit");
  const side = await list.boundingBox();
  const column = await rectOf(page, ".er-column");
  expect(side!.x + side!.width).toBeLessThanOrEqual(board[0]!);
  expect(column[0]!).toBeGreaterThanOrEqual(board[0]! + board[2]!);

  const rows = list.getByRole("button", { name: /^\d+ (Across|Down)\. / });
  await rows.nth(30).click();
  const name = /^(\d+ (?:Across|Down))\./.exec(
    (await rows.nth(30).getAttribute("aria-label"))!,
  )![1]!;
  await expect(page.locator(".ec-close")).toHaveAttribute(
    "aria-label",
    `Close ${name}`,
  );
  await expect(list.locator("[aria-current=true]")).toHaveCount(1);
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ec-close")).toHaveCount(0);
  await settle(page);
  expect(await rectOf(page, ".board-fit")).toEqual(board);
  await context.close();
});

test("under Reduce Motion the page comes and goes with no fade", async () => {
  const context = await browser.newContext({
    viewport: { width: 960, height: 1000 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.goto(`${web.url}/?demo=endgame&room=four`);
  await page.locator(".er-clues").click();
  const list = page.getByRole("region", { name: "Clues" });
  await expect(list).toBeVisible();
  expect(
    await list.evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toBe("0s");
  await context.close();
});
