// Play ending in the preview of a dressed puzzle: the ending begins as the board that is there already, so nothing of
// that board may leave the screen on the way, for a single frame (apps/web/src/studio/look/Preview.tsx). The built
// client and no backend.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { makerPage } from "./makerPage";
import { watchBoard, whatWasSeen } from "./steady";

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

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const preview = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true });
const ending = (page: Page, stage: string) =>
  page.locator(`.sl-preview .ending[data-strip="${stage}"]`);

/** A small puzzle in Window Box, whose flowers stand over the grid, in the preview. */
async function inPreview(size: {
  width: number;
  height: number;
  phone?: boolean;
}): Promise<Page> {
  const page = await makerPage(browser, web.url, "/studio/new", {
    ...size,
    features: ["studio"],
  });
  await button(page, "Another size").click();
  await page.getByLabel("Columns").fill("5");
  await page.getByLabel("Rows").fill("5");
  await button(page, "Create puzzle").click();
  const grid = page.locator('[data-panel="grid"] [role="grid"]');
  await expect(grid).toHaveAttribute("aria-readonly", "false");
  await grid.click({ position: { x: 12, y: 12 } });
  await page.keyboard.type("CATCH");
  await page.getByRole(size.phone ? "tab" : "radio", { name: /^Look/ }).click();
  await page.getByRole("radio", { name: "Window Box" }).click();
  await button(page, "Preview").click();
  // The page was still while the puzzle was made, and an ending moves.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await button(page, "Less motion").click();
  await expect(page.locator(".sl-preview canvas[data-drawn]")).toBeVisible();
  return page;
}
/** From now until `done`, the letters and the stalks over the grid were whole at every frame. */
async function keepsItsBoard(
  page: Page,
  done: () => Promise<void>,
): Promise<void> {
  await watchBoard(page, ".sl-preview-board");
  await done();
  const seen = await whatWasSeen(page);
  const solved = seen.findIndex(({ letters }) => letters > 0);
  const all = seen.slice(solved);
  expect(all.length).toBeGreaterThan(10);
  expect(all.some(({ ending }) => ending)).toBe(true);
  expect(all.filter(({ letters }) => letters < 0.98)).toEqual([]);
  expect(all.filter(({ past }) => past === null || past < 0.98)).toEqual([]);
}

for (const [name, size] of [
  ["a desk", { width: 1440, height: 900 }],
  ["a phone", { width: 390, height: 844, phone: true }],
] as const)
  for (const night of [false, true])
    test(`the board stays as its ending takes its place, goes, is skipped and is played again: ${name} by ${night ? "night" : "day"}`, async () => {
      const page = await inPreview(size);
      if (night) await button(page, "Night").click();
      const play = preview(page, "Play ending");
      await keepsItsBoard(page, async () => {
        // To its own end, and until the last of it has gone.
        await play.click();
        await expect(ending(page, "playing")).toBeVisible();
        await expect(ending(page, "going")).toBeVisible();
        await expect(page.locator(".sl-preview .ending")).toHaveCount(0);
        // Again, and skipped on the way. Then again while that is still going.
        await play.click();
        await expect(ending(page, "playing")).toBeVisible();
        await preview(page, "Skip").click();
        await expect(ending(page, "going")).toBeVisible();
        await play.click();
        await expect(ending(page, "playing")).toBeVisible();
        await preview(page, "Skip").click();
        await expect(page.locator(".sl-preview .ending")).toHaveCount(0);
      });
      await page.context().close();
    });

test("with less motion the last board is laid over the one that is there", async () => {
  const page = await inPreview({ width: 1440, height: 900 });
  await button(page, "Less motion").click();
  await keepsItsBoard(page, async () => {
    await preview(page, "Play ending").click();
    await expect(page.locator(".sl-preview .ending[data-held]")).toBeVisible();
    await expect(page.locator(".sl-preview .ending")).toHaveCount(0);
  });
  await page.context().close();
});
