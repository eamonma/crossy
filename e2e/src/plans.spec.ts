// Plans on the built client and the real API (PROTOCOL.md section 12f): an account is put on Deluxe by a flag
// and nothing else, both of its browsers are told once, and a puzzle takes a place in Settings that opens its
// room. The model that makes the puzzle is a stand-in, as in slop.spec.ts.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { askOnPoster } from "./asking";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { signedIn } from "./signedIn";

const harness = new SmokeHarness();
let browser: Browser;
const errors: string[] = [];
test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({ features: ["slop", "slopmaking"], maker: true });
  browser = await launchBrowser();
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});
test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

const card = (page: Page) => page.getByTestId("plan-card");
const plan = (page: Page) => page.locator("#plan");
const accountMenu = (page: Page) =>
  page
    .locator('[data-slot="sidebar-footer"]')
    .getByRole("button", { name: "Account" })
    .filter({ visible: true });

test("the card is on both browsers, and closing it on one closes it on the other", async () => {
  const mara = await harness.account("Mara", { deluxe: true });
  const pages = [];
  for (let i = 0; i < 2; i += 1) {
    const page = await (
      await signedIn(browser, harness, mara, errors)
    ).newPage();
    await page.goto(harness.webUrl);
    await expect(card(page)).toHaveText(
      "Your plan is now Deluxe5 Slop puzzles a day",
    );
    pages.push(page);
  }
  const [laptop, phone] = pages as [Page, Page];
  await card(laptop).getByRole("button", { name: "Close" }).click();
  await expect(card(laptop)).toBeHidden();
  await phone.reload();
  await expect(phone.getByRole("button", { name: "Slop" })).toBeVisible();
  await phone.waitForLoadState("networkidle");
  await expect(card(phone)).toBeHidden();

  // The menu says so to her, and Settings has five open places.
  await accountMenu(laptop).click();
  await laptop.getByRole("menuitem", { name: "Settings Deluxe" }).click();
  await expect(plan(laptop)).toContainText("5 left");
  await expect(plan(laptop)).toContainText("5 a day");
  await expect(plan(laptop).locator(".plan-ring")).toHaveCount(5);
});

test("a puzzle takes a place, and pressing the place opens its room", async () => {
  test.setTimeout(180_000);
  const ivo = await harness.account("Ivo");
  const context = await signedIn(browser, harness, ivo, errors);
  const page = await context.newPage();
  await page.goto(`${harness.webUrl}/slop`);
  // Home, for the moment before the account's features are known, has statuses of its own.
  const left = page
    .locator("main")
    .getByRole("status")
    .filter({ hasText: "Slop puzzle" });
  await expect(left).toHaveText("2 Slop puzzles left.");
  await askOnPoster(page, { words: "a quiet farm in the hills" });
  await page.waitForURL(/\/game\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  const room = page.url();

  await page.goto(`${harness.webUrl}/settings`);
  await expect(plan(page)).toContainText("Regular");
  await expect(plan(page)).toContainText("1 left");
  await expect(plan(page)).toContainText(/2 a month\. Resets [A-Z][a-z]+ \d+/);
  await plan(page).getByRole("button", { name: "Open Field Work" }).click();
  await page.waitForURL(room);

  await page.goto(`${harness.webUrl}/slop`);
  await expect(left).toHaveText(
    /^1 Slop puzzle left\. Resets [A-Z][a-z]+ \d+\.$/,
  );
});
