// The Studio's first page in a browser: what a press lands on, where the keyboard is after each thing
// done, and that starting a puzzle leaves the app as it was. The built client as static files, signed in,
// with an account that takes nothing, so the puzzles are on this device.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { makerPage } from "./makerPage";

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
const puzzle = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });
const grid = (page: Page) => page.getByRole("grid");
const path = (page: Page): string => new URL(page.url()).pathname;

/** A mini with this title, and back to the list. */
async function make(page: Page, title: string): Promise<void> {
  await button(page, "New puzzle").click();
  await page.getByText("Mini", { exact: true }).click();
  await button(page, "Create puzzle").click();
  await expect(grid(page)).toHaveAttribute("aria-readonly", "false");
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Saved/).first()).toBeVisible();
  await page.locator(".st-bar").getByRole("button", { name: "Studio" }).click();
  await expect(puzzle(page, title)).toBeVisible();
}
async function choose(page: Page, title: string, item: string) {
  await button(page, `Options for ${title}`).press("Enter");
  await page.getByRole("menuitem", { name: item }).press("Enter");
}

test("a puzzle opens from anywhere on its line, and its menu does not open it", async () => {
  const page = await makerPage(browser, web.url, "/studio", {
    features: ["studio"],
    width: 1440,
    height: 900,
  });
  for (const title of ["One", "Two"]) await make(page, title);
  const line = page.locator("li", { has: puzzle(page, "One") });
  const box = (await line.boundingBox())!;
  await button(page, "Options for One").click();
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(path(page)).toBe("/studio");
  // The middle of the line, where there is nothing.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(grid(page)).toBeVisible();
  await page.goBack();

  // New puzzle is a page beside the same sidebar, and going back from what it makes skips it.
  const sidebar = page.locator('[data-slot="sidebar-container"]');
  const wide = (await sidebar.boundingBox())!.width;
  await button(page, "New puzzle").click();
  expect(path(page)).toBe("/studio/new");
  await expect(page.getByLabel("Start with a word")).toBeFocused();
  expect((await sidebar.boundingBox())!.width).toBe(wide);
  await page.keyboard.type("pigeon");
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-layer="letters"]')).toHaveText("PIGEON");
  await page.goBack();
  await expect(puzzle(page, "Untitled")).toBeVisible();
  expect(path(page)).toBe("/studio");
  await page.context().close();
});

test("the keyboard keeps its place through a rename, a deletion and a restore", async () => {
  const page = await makerPage(browser, web.url, "/studio", {
    features: ["studio"],
    width: 1440,
    height: 900,
  });
  for (const title of ["One", "Two", "Three"]) await make(page, title);

  await choose(page, "Two", "Rename");
  await expect(page.getByRole("textbox", { name: "Title" })).toBeFocused();
  await page.keyboard.type("Second");
  await page.keyboard.press("Enter");
  // Renamed just now, so it is the latest.
  await expect(button(page, "Options for Second")).toBeFocused();

  await choose(page, "Three", "Delete");
  await expect(puzzle(page, "Three")).toHaveCount(0);
  await expect(puzzle(page, "One")).toBeFocused();

  await button(page, "Show 1 deleted puzzle").press("Enter");
  await button(page, "Restore Three").press("Enter");
  await expect(puzzle(page, "Three")).toBeVisible();
  // There is no deleted puzzle left to be on, so it is the page and not the whole of the app.
  expect(
    await page.evaluate(() =>
      document.activeElement?.classList.contains("st-home-in-app"),
    ),
  ).toBe(true);
  await page.context().close();
});
