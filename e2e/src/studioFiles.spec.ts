// A puzzle's way out of the Studio, in a real browser: the files it saves, and the pages it prints, read
// back from the PDF that Chromium makes. The built client as static files and no backend: for an account
// without the feature a puzzle stays in the browser, and so does everything here.
//
// CROSSY_STILLS=<dir> also writes each PDF there.

import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { makerPage } from "./makerPage";
import { readPdf } from "./pdf";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
const stills = process.env["CROSSY_STILLS"];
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

/** A puzzle five squares wide whose first row is filled and named. */
async function small(page: Page): Promise<void> {
  await page.getByText("Mini", { exact: true }).click();
  await button(page, "Create puzzle").click();
  const grid = page.getByRole("grid");
  await expect(grid).toBeFocused();
  await expect(grid).toHaveAttribute("aria-readonly", "false");
  await page.keyboard.type("CRANE");
  await page.getByLabel("Title").fill("Small Hours");
}
/** The name of a kind begins what its choice is called. */
const choose = (page: Page, kind: string) =>
  page
    .getByRole("radio", { name: new RegExp(`^${kind.replace(".", "\\.")}`) })
    .click();
async function openExport(page: Page): Promise<void> {
  await page
    .getByRole("radiogroup", { name: "Steps" })
    .getByRole("radio", { name: /^Review/ })
    .click();
  await button(page, "Export puzzle").click();
}

test("the files are saved under the puzzle's title, and each is of its kind", async () => {
  const page = await makerPage(browser, web.url, "/studio/new", {
    width: 1440,
    height: 900,
  });
  await small(page);
  await openExport(page);
  for (const [kind, name, begins] of [
    [".puz file", "Small Hours.puz", /^..ACROSS&DOWN\0/s],
    [".ipuz file", "Small Hours.ipuz", /^\{"version":"http:\/\/ipuz\.org\/v2"/],
    ["Crossy file", "Small Hours.crossy", /^\{"file":"crossy-studio-1"/],
  ] as const) {
    if (!(await page.getByRole("dialog").isVisible()))
      await button(page, "Export puzzle").click();
    await choose(page, kind);
    const [saved] = await Promise.all([
      page.waitForEvent("download"),
      button(page, `Download ${kind}`).click(),
    ]);
    expect(saved.suggestedFilename()).toBe(name);
    expect(readFileSync(await saved.path(), "latin1")).toMatch(begins);
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  await page.context().close();
});

test("the puzzle prints with no answer on its page, and the answers on one of their own", async () => {
  const page = await makerPage(browser, web.url, "/studio/new", {
    width: 1440,
    height: 900,
  });
  await small(page);
  await openExport(page);
  await choose(page, "PDF or paper");
  await button(page, "Preview pages").click();
  await expect(button(page, "Print 1 sheet")).toBeVisible();
  const print = async (name: string) =>
    readPdf(
      await page.pdf({
        format: "A4",
        ...(stills && { path: `${stills}/studio-${name}.pdf` }),
      }),
    );
  const [blank, ...none] = await print("puzzle");
  expect(none).toEqual([]);
  expect(blank!.text).toContain("SmallHours");
  expect(blank!.text).not.toContain("CRANE");

  await page.getByRole("switch", { name: "Print the answers" }).click();
  await expect(button(page, "Print 2 sheets")).toBeVisible();
  const both = await print("puzzle-and-answers");
  expect(both).toHaveLength(2);
  expect(both[0]!.text).not.toContain("CRANE");
  expect(both[1]!.text).toContain("1CRANE");
  await page.context().close();
});
