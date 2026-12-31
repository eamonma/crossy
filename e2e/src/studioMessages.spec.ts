// What the Studio says at the foot of the grid: one message at a time, in one place. A message that
// arrives stands where the last one stood, and the last one comes back with its buttons. The grid
// never moves for either. The built client as static files and no backend.

import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { makerPage } from "./makerPage";
import { settle } from "./settle";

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

async function open(width: number, height: number): Promise<Page> {
  const phone = width < 768;
  const page = await makerPage(browser, web.url, "/studio/new", {
    width,
    height,
    phone,
  });
  return page;
}
const grid = (page: Page) => page.getByRole("grid");
/** Everything that can be said at the foot of the grid. */
const said = (page: Page) =>
  page.locator(".st-notice-card, .st-autofill-card").filter({ visible: true });
/** Now, and not once the others have had their time. */
const alone = async (page: Page): Promise<void> => {
  await settle(page);
  expect(await said(page).count()).toBe(1);
};
const box = async (of: Locator) => (await of.boundingBox())!;
async function command(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Commands", exact: true }).click();
  await page.getByRole("option", { name }).click();
}
/** A command that cannot run, and says so. */
async function redo(page: Page): Promise<void> {
  const mac = await page.evaluate(() => navigator.userAgent.includes("Mac"));
  await page.getByRole("button", { name: "Commands", exact: true }).focus();
  await page.keyboard.press(`${mac ? "Meta" : "Control"}+Shift+z`);
}

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
] as const)
  test(`one message at a time under the grid at ${width} by ${height}`, async () => {
    const page = await open(width, height);
    // Small, for a search that ends at once (studio.spec.ts).
    await page.getByRole("button", { name: "Another size" }).click();
    await page.getByRole("dialog").getByText("Mini", { exact: true }).click();
    await page.getByLabel("Theme entries").fill("Café");
    await page.getByRole("button", { name: "Create puzzle" }).click();
    await settle(page);
    // The panel with the button is folded away where there is no room for it.
    await command(page, "Build a grid");
    await expect(page.getByText("The grid is built")).toBeVisible({
      timeout: 60_000,
    });

    // Publish puzzle opens Review, whose list says why not. Nothing says it a second time, over what
    // autofill says once its own panel is out of sight.
    await page.getByRole("button", { name: "Publish puzzle" }).click();
    await expect(
      page.getByRole("heading", { name: "Not ready to publish" }),
    ).toBeVisible();
    const built = said(page).filter({ hasText: "Autofill filled" });
    await expect(built).toBeVisible();
    await alone(page);
    const place = await box(built);
    const at = await box(grid(page));

    await redo(page);
    const refused = said(page).filter({ hasText: "Nothing to redo" });
    await expect(refused).toBeVisible();
    await alone(page);
    const now = await box(refused);
    // On the line the other stood on, under the middle of the grid.
    expect(now.y + now.height).toBe(place.y + place.height);
    expect(now.x + now.width / 2).toBeCloseTo(at.x + at.width / 2, 0);
    expect(await box(grid(page))).toEqual(at);

    // Put away, and the first is there again with what it offers.
    await refused.getByRole("button", { name: "Close message" }).click();
    await expect(built.getByRole("button", { name: "Replay" })).toBeVisible();
    await alone(page);
    expect(await box(grid(page))).toEqual(at);
    await page.context().close();
  });

test("a window too narrow for the list says why it cannot publish, and gives the list the room", async () => {
  const page = await open(820, 1180);
  await page.getByRole("button", { name: "Create puzzle" }).click();
  await expect(grid(page)).toHaveAttribute("aria-readonly", "false");
  await settle(page);
  const at = await box(grid(page));
  await page.getByRole("button", { name: "Publish puzzle" }).click();
  const why = said(page).filter({ hasText: "ready to publish" });
  await expect(why).toBeVisible();
  await alone(page);
  expect(await box(grid(page))).toEqual(at);
  await why.getByRole("button", { name: "Show Errors and warnings" }).click();
  await expect(
    page.getByRole("heading", { name: "Not ready to publish" }),
  ).toBeVisible();
  await expect(said(page)).toHaveCount(0);
  await page.context().close();
});

test("one message at a time under a phone's tabs", async () => {
  const page = await open(390, 844);
  await page.getByText("Mini", { exact: true }).tap();
  await page.getByRole("button", { name: "Create puzzle" }).tap();
  await expect(grid(page)).toHaveAttribute("aria-readonly", "false");
  await settle(page);
  const at = await box(grid(page));
  // A new puzzle opens on its theme entries.
  await page.getByRole("tab", { name: "Keyboard", exact: true }).tap();
  await page.locator(".key", { hasText: /^S$/ }).tap();
  await grid(page).press("ArrowLeft");
  await command(page, "Lock entry");
  await command(page, "Autofill grid");
  const filled = said(page).filter({ hasText: "Autofill filled" });
  await expect(filled).toBeVisible({ timeout: 60_000 });
  const place = await box(filled);

  await page.locator(".key", { hasText: /^B$/ }).tap();
  const refused = said(page).filter({ hasText: "locked" });
  await expect(refused.getByRole("button", { name: "Unlock" })).toBeVisible();
  await alone(page);
  expect((await box(refused)).y).toBe(place.y);
  expect(await box(grid(page))).toEqual(at);

  await refused.getByRole("button", { name: "Close message" }).tap();
  await expect(filled).toBeVisible();
  await page.context().close();
});
