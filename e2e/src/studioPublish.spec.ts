// A crossword from nothing to solved, and corrected (PROTOCOL.md section 12c, "Publishing"): made by
// hand in the built client, published, played in a room by someone else, then a clue put right and
// published again. Against the real API, session service and Postgres. Nothing waits for a time.

import { chromium, expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { SmokeHarness } from "./harness";
import { signedIn } from "./signedIn";

const harness = new SmokeHarness();
let browser: Browser;
let maker: BrowserContext;
let friend: BrowserContext;
const errors: string[] = [];

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({ features: ["studio"] });
  browser = await chromium.launch();
  const [ada, bo] = [await harness.account("Ada"), await harness.account("Bo")];
  maker = await signedIn(browser, harness, ada, errors);
  friend = await signedIn(browser, harness, bo, errors);
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});

const ROWS = ["CAT", "ORE", "WED"];
const says = (page: Page, text: string | RegExp) =>
  expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible();
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

/** Start a room from Publish, and open it as the friend does, from the link the maker copies. */
async function room(page: Page): Promise<Page> {
  await button(page, "Start a room").click();
  const link = await page.getByLabel("Link to the room").inputValue();
  expect(link).toMatch(/^https:\/\/crossy\.ing\/\w{8}$/);
  const own = await page
    .getByRole("link", { name: "Open the room" })
    .getAttribute("href");
  // Where the short link leads: its host is not here.
  const theirs = await friend.newPage();
  await theirs.goto(`${harness.webUrl}${own}?code=${link.split("/").at(-1)}`);
  await theirs.waitForFunction(() => window.__crossy?.store.sync === "live");
  return theirs;
}

test("a puzzle is made, published, solved by a friend, corrected and published again", async () => {
  const page = await maker.newPage();
  await page.goto(`${harness.webUrl}/studio`);
  await button(page, "New puzzle").click();
  await page.getByText("Another size", { exact: true }).click();
  await page.getByLabel("Columns").fill("3");
  await page.getByLabel("Rows").fill("3");
  await button(page, "Create puzzle").click();

  const grid = page.getByRole("grid");
  await expect(grid).toHaveAttribute("aria-readonly", "false");
  const box = (await grid.boundingBox())!;
  for (const [row, word] of ROWS.entries()) {
    const position = { x: box.width / 6, y: ((row + 0.5) * box.height) / 3 };
    await grid.click({ position });
    await page.keyboard.type(word);
  }
  await expect(page.locator('[data-layer="letters"]')).toHaveText(
    ROWS.join(""),
  );
  await page.getByPlaceholder("Untitled").fill("Pets");

  await page.getByRole("radio", { name: /^Clues,/ }).click();
  const left = ROWS.length * 2;
  for (let n = 1; n <= left; n += 1) {
    await button(page, "Next without a clue").click();
    await page.getByRole("textbox", { name: /^Clue for / }).click();
    await page.keyboard.type(`Clue number ${n}`);
  }

  await page.getByRole("radio", { name: /^Review,/ }).click();
  // The bar's button of the same name only leads here.
  await page
    .locator('[data-panel="problems"]')
    .getByRole("button", { name: "Publish puzzle", exact: true })
    .click();
  await says(page, /^Published just now$/);

  const first = await room(page);
  await says(first, "Clue number 1");
  await first.locator("[data-testid=grid]").focus();
  for (const [row, word] of ROWS.entries()) {
    if (row > 0) await first.keyboard.press("Tab");
    await first.keyboard.type(word, { delay: 30 });
    await expect
      .poll(() =>
        first.evaluate(
          (from) =>
            [0, 1, 2]
              .map((i) => window.__crossy?.store.renderValue(from + i) ?? "")
              .join(""),
          row * 3,
        ),
      )
      .toBe(word);
  }
  await expect
    .poll(() => first.evaluate(() => window.__crossy?.store.status))
    .toBe("completed");

  // A clue put right, for the rooms to come.
  await page.getByRole("radio", { name: /^Clues,/ }).click();
  await page.getByRole("textbox", { name: /^Clue for / }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(", put right");
  await page.getByRole("radio", { name: /^Review,/ }).click();
  await says(page, "Changed since you published");
  await button(page, "Publish the changes").click();
  await says(page, /^Published just now$/);

  const second = await room(page);
  await says(second, /, put right/);
  expect(errors).toEqual([]);
});
