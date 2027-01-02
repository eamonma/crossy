// A dialog with more words than the window has height, on the built client with the mock identity: the one before an
// account is deleted and the list of shortcuts, on a small phone at twice the text size. Its words scroll, by the keyboard too, and its buttons
// are in sight throughout. Every dialog is this one (components/ui/dialog.tsx).

import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;

test.beforeAll(async () => {
  web = await serveWeb();
  // The reader's own text size, which a page's zoom is not.
  browser = await launchBrowser(["--blink-settings=defaultFontSize=32"]);
});

test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

/** The chords' modifier as the app reads it: Command where the page's user agent is a Mac's. */
const mod = async (page: Page): Promise<string> =>
  /Mac/.test(await page.evaluate(() => navigator.userAgent))
    ? "Meta"
    : "Control";

/** Whole inside the window, with nothing drawn over its first line. */
const inSight = (at: Locator): Promise<boolean> =>
  at.evaluate((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const line = element.getClientRects()[0]!;
    const middle = document.elementFromPoint(
      (line.left + line.right) / 2,
      (line.top + line.bottom) / 2,
    );
    return (
      left >= 0 &&
      top >= 0 &&
      right <= innerWidth &&
      bottom <= innerHeight &&
      element.contains(middle)
    );
  });

/** Settings on a small phone, signed in with the mock identity. */
async function smallPhone(): Promise<Page> {
  const page = await browser.newPage(PINNED);
  await page.goto(web.url);
  await page
    .getByRole("button", { name: /discord/i })
    .first()
    .click();
  // The chord's listener mounts with the signed-in shell.
  await expect(
    page.getByRole("heading", { name: /^Welcome back/ }),
  ).toBeVisible();
  await page.keyboard.press(`${await mod(page)}+k`);
  await expect(page.locator("[cmdk-input]")).toBeFocused();
  await page.keyboard.type("Open settings");
  await page.keyboard.press("Enter");
  await page.setViewportSize({ width: 320, height: 640 });
  return page;
}

test("the buttons of a dialog taller than the window are in sight, and its words scroll by keyboard to their end", async () => {
  const page = await smallPhone();
  await page.getByRole("button", { name: "Delete account…" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete your account?" });
  await expect(dialog).toBeVisible();
  await settle(page);

  const buttons = ["Delete account", "Cancel", "Close"].map((name) =>
    dialog.getByRole("button", { name, exact: true }),
  );
  const allInSight = async (): Promise<void> => {
    for (const button of buttons)
      await expect.poll(() => inSight(button)).toBe(true);
  };
  await allInSight();
  expect(
    await dialog.evaluate((d) => d.scrollHeight - d.clientHeight),
    "there is more than the window holds",
  ).toBeGreaterThan(0);

  // The end of the words comes out from under the buttons.
  await buttons[1]!.focus();
  await page.keyboard.press("End");
  const clearOfButtons = (): Promise<boolean> =>
    dialog.evaluate((d) => {
      const words = d.querySelector("[data-slot=dialog-description]")!;
      const footer = d.querySelector("[data-slot=dialog-footer]")!;
      return (
        words.getBoundingClientRect().bottom <=
        footer.getBoundingClientRect().top
      );
    });
  await expect.poll(clearOfButtons).toBe(true);
  await allInSight();

  // Tab goes round the buttons and nowhere else, and each is in sight as it has the focus.
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("Tab");
    await expect.poll(() => inSight(dialog.locator(":focus"))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.close();
});

test("Tab from the last control of a tall dialog brings the first into sight, and the keyboard scrolls one with no buttons", async () => {
  const page = await smallPhone();
  await page.keyboard.press(`${await mod(page)}+/`);
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(close).toBeVisible();
  await settle(page);
  await close.focus();
  const scrolled = (): Promise<number> => dialog.evaluate((d) => d.scrollTop);
  const from = await scrolled();
  await page.keyboard.press("PageDown");
  await expect.poll(scrolled).toBeGreaterThan(from);
  await expect.poll(() => inSight(close)).toBe(true);

  await page.keyboard.press("Home");
  await expect.poll(scrolled).toBe(0);
  const link = dialog.getByRole("link", { name: "Choose your reactions" });
  await expect.poll(() => inSight(link)).toBe(false);
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  await expect.poll(() => inSight(link)).toBe(true);
  await page.close();
});
