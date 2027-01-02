// Puzzle files in the Studio, in a real browser: a file dropped on the page or chosen, whose name stands on the
// puzzle until the maker answers for it; the files a puzzle is saved as; and the pages it prints, read back from
// the PDF that Chromium makes. The built client as static files and no backend: for an account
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
/** A press on the words of a card, which is a press on its radio button. */
async function choose(page: Page, kind: string): Promise<void> {
  const dialog = page.getByRole("dialog");
  await dialog.getByText(kind, { exact: true }).click();
  await expect(
    dialog.getByRole("radio", {
      name: new RegExp(`^${kind.replace(".", "\\.")}`),
    }),
  ).toBeChecked();
}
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

/** A made-up puzzle as another program writes one, with a rating the Studio has no use for. `last` is the number
 * of its last entry across, which is 3 by the usual numbering. */
const ipuz = (last: number): string =>
  JSON.stringify({
    version: "http://ipuz.org/v2",
    kind: ["http://ipuz.org/crossword#1"],
    title: "Small Hours",
    author: "Ada Vale",
    copyright: "© 2026 Ada Vale",
    difficulty: "Hard",
    dimensions: { width: 3, height: 3 },
    puzzle: [
      [{ cell: 1, style: { color: "F3D38B" } }, 0, 2],
      [0, "#", 0],
      [last, 0, 0],
    ],
    solution: [
      ["C", "A", "T"],
      ["O", "#", "A"],
      ["D", "O", "G"],
    ],
    clues: {
      Across: [
        [1, "<i>Feline</i>"],
        [last, "Canine"],
      ],
      Down: [
        [1, "Fish"],
        [2, "Label"],
      ],
    },
  });

test("a file opens as a puzzle, goes out with all it had, and cannot be published until the maker answers for its name", async () => {
  const page = await makerPage(browser, web.url, "/studio/new", {
    features: ["studio"],
    width: 1440,
    height: 900,
  });
  // Dropped anywhere on the page. Nothing in the file is lost, so nothing is said.
  await expect(button(page, "Open a file")).toBeVisible();
  await page.evaluate((text) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([text], "small-hours.ipuz"));
    for (const kind of ["dragover", "drop"])
      document.body.dispatchEvent(
        new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer }),
      );
  }, ipuz(3));
  await expect(page.locator('[data-layer="letters"]')).toHaveText("CATOADOG");
  await expect(page.getByLabel("Title")).toHaveValue("Small Hours");

  await openExport(page);
  await choose(page, ".ipuz file");
  const [saved] = await Promise.all([
    page.waitForEvent("download"),
    button(page, "Download .ipuz file").click(),
  ]);
  expect(JSON.parse(readFileSync(await saved.path(), "utf8"))).toEqual(
    JSON.parse(ipuz(3)),
  );

  const problem = page.getByRole("button", { name: /The byline, Ada Vale/ });
  await problem.click();
  const settings = page.getByRole("dialog", { name: "Puzzle settings" });
  await settings
    .getByRole("switch", { name: "I made the puzzle, alone or with others" })
    .click();
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(problem).toHaveCount(0);
  await expect(page.getByText("Ready to publish")).toBeVisible();
  await page.context().close();
});

test("what the Studio has no place for is said before the puzzle opens, and a file that is no puzzle says so", async () => {
  const page = await makerPage(browser, web.url, "/studio/new", {
    width: 390,
    height: 844,
    phone: true,
  });
  const give = (name: string, text: string) =>
    page
      .getByLabel("Puzzle files")
      .setInputFiles({ name, mimeType: "", buffer: Buffer.from(text) });
  await give("scan.pdf", "%PDF-1.7");
  const box = page.getByRole("dialog");
  await expect(box).toContainText("scan.pdf didn’t open");
  await button(page, "Close").first().click();
  await expect(box).toBeHidden();

  await give("small-hours.ipuz", ipuz(9));
  await expect(box).toContainText("The file’s own numbering");
  await expect(box).toContainText("3 × 3 · Ada Vale · © 2026 Ada Vale");
  await button(page, "Open puzzle").click();
  await expect(page.locator('[data-layer="letters"]')).toHaveText("CATOADOG");
  await page.context().close();
});
