// A clue that names another entry, pointed at in the grid: by a mouse, by a finger with the field
// still being typed in, and by the keys alone. What only a browser can say is held here: the caret
// stays in the clue, and the grid stays where it is and as large. The built client, no backend.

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

const LETTERS = "STARSTOESTODDSOARMSRSEEDS";
const grid = (page: Page) => page.getByRole("grid");
const field = (page: Page) => page.getByRole("textbox", { name: /^Clue for / });
const asks = (page: Page) => page.getByText(/^Choose an entry to add its name/);

/** A mini, every square filled, with the clue for 1 Across in hand. */
async function open(width: number, height: number): Promise<Page> {
  const phone = width < 768;
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width, height },
    ...(phone && { isMobile: true, hasTouch: true }),
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.goto(`${web.url}/studio`);
  await page.getByRole("button", { name: "New puzzle" }).click();
  await page.getByText("Mini", { exact: true }).click();
  await page.getByRole("button", { name: "Create puzzle" }).click();
  await expect(grid(page)).toHaveAttribute("aria-readonly", "false");
  await grid(page).focus();
  for (let row = 0; row < 5; row++) {
    for (const letter of LETTERS.slice(row * 5, row * 5 + 5))
      await grid(page).press(letter);
    await tap(page, Math.min(row + 1, 4) * 5);
  }
  await tap(page, 0);
  if (phone) await page.getByRole("tab", { name: "Clues" }).tap();
  else
    await page
      .getByRole("radiogroup", { name: "Steps" })
      .getByRole("radio", { name: /^Clues/ })
      .click();
  await expect(field(page)).toBeVisible();
  return page;
}
/** Press a square of the mini, by its index. */
async function tap(page: Page, square: number): Promise<void> {
  const box = (await page.locator("svg.board").boundingBox())!;
  const at = (n: number, side: number) => ((n + 0.5) * side) / 5;
  const x = box.x + at(square % 5, box.width);
  const y = box.y + at(Math.floor(square / 5), box.height);
  const touch = page.viewportSize()!.width < 768;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [820, 1180],
  [390, 844],
] as const)
  test(`a press names an entry where the caret is, and the grid is still, at ${width} by ${height}`, async () => {
    const page = await open(width, height);
    await field(page).click();
    await settle(page);
    const board = () => page.locator("svg.board").boundingBox();
    const at = await board();
    await page.keyboard.type("With ");
    await expect(asks(page)).toBeVisible();
    await settle(page);
    expect(await board()).toEqual(at);
    await tap(page, 5);
    await expect(asks(page)).toHaveCount(0);
    await expect(field(page)).toBeFocused();
    await page.keyboard.type(", a long answer");
    await expect(field(page)).toHaveText(/^With 6-Across, a long answer$/);
    await page
      .getByRole("button", { name: "Write “See 1-Across” for 6 Across" })
      .click();
    await expect(page.getByText("The answer goes on in")).toHaveCount(0);
    expect(await board()).toEqual(at);
    await page.context().close();
  });

test("the grid is looked at as ever until it listens, and again once that is called off", async () => {
  const page = await open(1440, 900);
  await field(page).click();
  await page.keyboard.type("Lead");
  await page.getByRole("button", { name: /^Add entry name/ }).click();
  await expect(asks(page)).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(field(page)).toBeFocused();
  await tap(page, 5);
  await expect(field(page)).toHaveAccessibleName(/STOES|TOEST/);
  await expect(field(page)).toHaveText("");
  await page.context().close();
});

test("the keys alone: from the clue, and from the command menu", async () => {
  const page = await open(1440, 900);
  await field(page).click();
  await page.keyboard.type("Like a film");
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Alt+KeyG");
  await expect(asks(page)).toBeVisible();
  for (const key of ["ArrowDown", "ArrowDown", "ArrowRight", "Enter"])
    await page.keyboard.press(key);
  await expect(field(page)).toHaveText("Like 6-Across a film");
  await page.keyboard.type("!");
  await expect(field(page)).toHaveText("Like 6-Across! a film");

  await page.getByRole("button", { name: "Commands", exact: true }).click();
  await page.keyboard.type("entry name");
  await page.keyboard.press("Enter");
  await expect(asks(page)).toBeVisible();
  await expect(field(page)).toBeFocused();
  await tap(page, 10);
  await expect(field(page)).toHaveText("Like 6-Across! 7-Across a film");
  await page.context().close();
});
