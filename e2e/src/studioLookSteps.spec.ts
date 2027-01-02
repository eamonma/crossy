// The Look step in a browser that answers a scroll with a promise, as the newest do and the one these specs run in does
// not yet: every drawing is added to every board, something else is picked, and every step is gone to and come back
// from, and the page is there all the while. The built client and no backend.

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

/** What went wrong on a page. React tells the console of a fault that something on the page caught. */
function faultsOf(page: Page): string[] {
  const faults: string[] = [];
  page.on("pageerror", (error) => faults.push(error.message));
  page.on("console", (line) => {
    // The API here has no answer to some of what is asked of it.
    if (line.type() === "error" && !line.text().startsWith("Failed to load"))
      faults.push(line.text());
  });
  return faults;
}
/** A small puzzle, in a browser whose scroll calls answer with a promise. */
async function inStudio(size: {
  width: number;
  height: number;
  phone?: boolean;
}): Promise<{ page: Page; faults: string[] }> {
  let faults: string[] = [];
  const page = await makerPage(browser, web.url, "/studio/new", {
    ...size,
    features: ["studio"],
    ready: async (made) => {
      faults = faultsOf(made);
      await made.addInitScript(() => {
        for (const on of [Element.prototype, window] as const)
          for (const name of [
            "scroll",
            "scrollTo",
            "scrollBy",
            "scrollIntoView",
          ] as const) {
            const calls = on as unknown as Record<string, unknown>;
            const own = calls[name];
            if (typeof own === "function")
              calls[name] = function (this: unknown, ...how: unknown[]) {
                own.apply(this, how);
                return Promise.resolve();
              };
          }
      });
    },
  });
  await button(page, "Another size").click();
  await page.getByLabel("Columns").fill("5");
  await page.getByLabel("Rows").fill("5");
  await button(page, "Create puzzle").click();
  await expect(
    page.locator('[data-panel="grid"] [role="grid"]'),
  ).toHaveAttribute("aria-readonly", "false");
  expect(await page.evaluate(() => String(document.body.scrollTo(0, 0)))).toBe(
    "[object Promise]",
  );
  return { page, faults };
}

for (const [name, size] of [
  ["a desk", { width: 1440, height: 900 }],
  ["a phone", { width: 390, height: 844, phone: true }],
] as const) {
  const phone = "phone" in size;
  /** A step in the bar, or its tab on a phone, by its own name. */
  const step = (page: Page, id: string) =>
    page.locator(
      phone
        ? `.st-phone-tabs [data-tab="${id}"]:visible`
        : `[data-layout="${id}"]`,
    );

  test(`every drawing is added to every board: ${name}`, async () => {
    const { page, faults } = await inStudio(size);
    await step(page, "look").click();
    // With a look on, something happens between the two boards, and another can be added there.
    await page.getByRole("radio", { name: "Current" }).click();
    await page.locator(".sl-gap > button").first().click();
    await page.locator(".sl-gap-add").click();
    const boards = page.locator(".sl-board");
    await expect(boards).toHaveCount(3);
    await boards.first().click();
    await button(page, "Add drawing").click();
    const drawings = await page.getByRole("menuitem").allTextContents();
    await page.keyboard.press("Escape");
    expect(drawings).toContain("Bee");
    for (const board of await boards.all()) {
      await board.click();
      const there = page.locator(".sl-things li");
      const before = await there.count();
      for (const drawing of drawings) {
        await button(page, "Add drawing").click();
        await page
          .getByRole("menuitem", { name: drawing, exact: true })
          .click();
        // It is picked as it is added.
        await expect(page.locator(".sl-close button")).toHaveAttribute(
          "aria-label",
          new RegExp(drawing),
        );
        expect(faults, drawing).toEqual([]);
        // Nothing is picked, and then the drawing is taken back. A key does nothing while a menu is there.
        await expect(page.getByRole("menu")).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(page.locator(".sl-close")).toHaveCount(0);
        await button(page, "Undo").click();
        await expect(there).toHaveCount(before);
      }
    }
    expect(faults).toEqual([]);
    await page.context().close();
  });

  test(`every step is gone to from Look, and Look again from each: ${name}`, async () => {
    const { page, faults } = await inStudio(size);
    const steps = phone
      ? ["keyboard", "themeEntries", "fill", "clues", "problems"]
      : ["theme", "fill", "clues", "review"];
    for (const to of steps) {
      await step(page, "look").click();
      await expect(page.locator(".st-look [role=grid]")).toBeVisible();
      await button(page, "Colour squares").click();
      await step(page, to).click();
      await expect(step(page, to)).toHaveAttribute(
        phone ? "aria-selected" : "aria-checked",
        "true",
      );
      await expect(page.locator(".st-look")).toHaveCount(0);
      expect(faults, to).toEqual([]);
    }
    await page.context().close();
  });
}
