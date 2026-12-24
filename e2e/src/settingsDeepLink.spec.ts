// A link into a Settings section scrolls Settings' own scroller and nothing else. "Choose your
// reactions" (in the Keyboard section, and in the ⌘/ dialog from anywhere) and the section index
// all land on their section with the shell holding still: the sidebar inset never scrolls, at a
// phone width or a desk width. No backend: the built client with the mock identity, signed in from
// the landing and walked to Settings in the app, since the mock session lives in memory.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";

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

const SIZES: [string, BrowserContextOptions][] = [
  [
    "a phone",
    { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  ],
  ["a desk", { viewport: { width: 1440, height: 900 } }],
];

const WAYS: [string, (page: Page) => Promise<void>][] = [
  [
    "the Keyboard section's reactions link",
    (page) =>
      page
        .locator("#keyboard")
        .getByRole("link", { name: "Choose your reactions" })
        .click(),
  ],
  [
    "the ⌘/ dialog's reactions link",
    async (page) => {
      await page.keyboard.press(`${await mod(page)}+/`);
      await page
        .getByRole("dialog")
        .getByRole("link", { name: "Choose your reactions" })
        .click();
    },
  ],
  [
    "the section index",
    (page) =>
      page
        .getByRole("navigation", { name: "On this page" })
        .getByRole("link", { name: "Reactions", exact: true })
        .click(),
  ],
];

/** The chords' modifier as the app reads it: Command where the page's user agent is a Mac's. */
const mod = async (page: Page): Promise<string> =>
  /Mac/.test(await page.evaluate(() => navigator.userAgent))
    ? "Meta"
    : "Control";

async function openSettings(options: BrowserContextOptions): Promise<Page> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(`${web.url}/`);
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
  await expect(page.locator("#reactions")).toBeAttached();
  return page;
}

/** Every element scrolled away from its origin, by tag and its first class. */
const scrolled = (page: Page) =>
  page.evaluate(() =>
    [
      document.documentElement,
      ...Array.from(document.querySelectorAll("body *")),
    ]
      .filter((el) => el.scrollTop !== 0 || el.scrollLeft !== 0)
      .map((el) => `${el.tagName}.${String(el.className).split(" ")[0]}`),
  );

for (const [size, options] of SIZES) {
  for (const [way, follow] of WAYS) {
    test(`${way} on ${size} scrolls Settings alone`, async () => {
      const page = await openSettings(options);
      await follow(page);
      const heading = page.locator("#reactions-title");
      await expect(heading).toBeInViewport();
      // Settings' scroller has moved; nothing above it has.
      await expect
        .poll(() => scrolled(page))
        .toEqual([expect.stringMatching(/^DIV\./)]);
      expect(await page.locator("main").evaluate((el) => el.scrollTop)).toBe(0);
      await page.context().close();
    });
  }
}
