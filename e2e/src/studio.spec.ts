// Making a crossword from nothing to a clue, on a phone (design/studio/ARCHITECTURE.md): theme
// entries, a grid built and filled round them, the words accepted, a clue written, and all of it
// there after a reload. The built client as static files and no backend at all: the Studio keeps a
// puzzle in the browser and asks no server for anything, which this holds it to. Autofill is the
// real one, in its worker, over the real word list.

import { expect, test } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED } from "./settle";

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

test("a puzzle made on a phone is all there after a reload, with no server", async () => {
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width: 390, height: 699 },
    isMobile: true,
    hasTouch: true,
    // The first search is not played, so the letters are in as soon as they are found.
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const elsewhere: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith(web.url)) elsewhere.push(url);
  });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });

  await page.goto(`${web.url}/studio`);
  await page.getByRole("button", { name: "New puzzle" }).tap();
  // So small that every search ends at once. A search starts from a new seed each time and has half a
  // minute: at 15 a side, on a busy machine, a poor seed finds no grid in it.
  await page.getByText("Another size", { exact: true }).tap();
  await page.getByLabel("Columns").fill("7");
  await page.getByLabel("Rows").fill("7");
  await page.getByLabel("Theme entries").fill("Café\nice tea");
  await page.getByRole("button", { name: "Create puzzle" }).tap();

  await tab("Theme").tap();
  await page.getByRole("button", { name: "Build a grid" }).tap();
  await expect(page.getByText("The grid is built and filled.")).toBeVisible({
    timeout: 60_000,
  });
  await tab("Fill").tap();
  const accept = page.getByRole("button", { name: "Accept all suggestions" });
  await accept.tap();
  await expect(accept).toBeHidden();

  await tab("Clues").tap();
  await page.getByRole("button", { name: "Next without a clue" }).tap();
  const field = page.getByRole("textbox", { name: /^Clue for / });
  await field.tap();
  await page.keyboard.type("Written on a phone");
  const letters = page.locator('[data-layer="letters"]');
  const filled = await letters.textContent();
  expect(filled!.length).toBeGreaterThan(25);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.reload();
  await expect(letters).toHaveText(filled!);
  await tab("Theme").tap();
  for (const answer of ["Cafe", "ice tea"])
    await expect(page.locator(`input[value="${answer}"]`)).toBeVisible();
  await tab("Clues").tap();
  await page.getByRole("button", { name: "All clues" }).tap();
  await expect(page.getByText("Written on a phone")).toBeVisible();

  expect(errors).toEqual([]);
  expect(elsewhere).toEqual([]);
  await context.close();
});
