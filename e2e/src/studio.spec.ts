// Making a crossword from nothing to a clue, on a phone (design/studio/ARCHITECTURE.md): theme
// entries, a grid built and filled round them, the words accepted, a clue written, and all of it
// there after a reload. The built client as static files and no backend at all: for an account without
// the feature the Studio keeps a puzzle in the browser and sends it nowhere, which this holds it to. Autofill is the
// real one, in its worker, over the real word list.

import { expect, test } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { API, makerPage } from "./makerPage";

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
  const errors: string[] = [];
  const elsewhere: string[] = [];
  /** What the API was sent of a puzzle. */
  const sent: string[] = [];
  // Motion is reduced, so the first search is not played and the letters are in as soon as they are
  // found.
  const page = await makerPage(browser, web.url, "/studio", {
    width: 390,
    height: 699,
    phone: true,
    ready(page) {
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        const url = request.url();
        if (url.startsWith(`${API}/`)) {
          if (url.includes("/studio/") && request.method() !== "GET")
            sent.push(`${request.method()} ${url}`);
        } else if (/^https?:/.test(url) && !url.startsWith(web.url))
          elsewhere.push(url);
      });
    },
  });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });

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
  expect(sent).toEqual([]);
  await page.context().close();
});
