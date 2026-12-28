// Asking one person about a clue (design/solve/ASKING.md, PROTOCOL.md section 12h), end to end: the real
// API, the real session service and two Chromium pages on the built web client. A right clicks a square
// and asks B from its menu. B's page says so and marks the clue, for B alone. The mark goes with the
// letters, or, for a clue that was filled in when it was asked about, once B has been on it.

import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { openRoom } from "./room";

let harness: SmokeHarness;
let browser: Browser;
let a: Page;
let b: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start({ told: true });
  browser = await launchBrowser();
  const game = await harness.createGame();
  a = await browser.newPage();
  b = await browser.newPage();
  await openRoom(a, harness, game.gameId, game.hostToken);
  await openRoom(b, harness, game.gameId, game.bToken);
});

test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

const square = (page: Page, cell: number): Locator =>
  page.locator(`[data-testid=grid] rect[data-square="${cell}"]`);
const marks = (page: Page): Locator =>
  page.locator(".clue-column [data-ask-mark]");
const write = (page: Page, cells: readonly number[], letter: string | null) =>
  page.evaluate(
    ([at, value]) => {
      const { store } = window.__crossy!;
      for (const cell of at)
        if (value === null) store.clearCell(cell);
        else store.placeLetter(cell, value);
    },
    [cells, letter] as const,
  );
/** Whoever else is in the room, which has two people. */
async function askTheOther(page: Page, cell: number, clue: string) {
  await square(page, cell).click({ button: "right" });
  await expect(page.locator("[data-ask-menu]")).toContainText(clue);
  await page
    .getByRole("menuitem", { name: new RegExp(`^Ask .+ about ${clue}$`) })
    .click();
  await expect(
    page.getByText(new RegExp(`^Asked .+ about ${clue}$`)),
  ).toBeVisible();
}

test("a right clicked square asks the other person, who alone is told, and the mark goes with the letters (A1, A9, A13, A14, A22)", async () => {
  await askTheOther(a, 12, "7 Across");
  await expect(b.locator("[data-ask-line]")).toContainText(
    "asked you about 7 Across",
  );
  await expect(marks(b)).toHaveCount(1);
  await expect(marks(a)).toHaveCount(0);

  await write(b, [10, 11, 12, 13, 14], "A");
  await expect(marks(b)).toHaveCount(0);
  await write(b, [12], null);
  await expect(marks(b)).toHaveCount(1);
  await write(b, [12], "A");
  await expect(marks(b)).toHaveCount(0);
});

test("a filled-in clue stays marked until its person has been on it, and the server keeps that (A13)", async () => {
  // A asked from the clue, and leaves it before anybody asks A about it.
  await square(a, 0).click();
  // B asks this time: the same person is asked once a minute at most.
  await askTheOther(b, 12, "7 Across");
  await expect(marks(a)).toHaveCount(1);
  await a.reload();
  await expect(marks(a)).toHaveCount(1);

  await a
    .getByRole("button", { name: /^7 Across/ })
    .first()
    .click();
  await expect(marks(a)).toHaveCount(1);
  const visited = a.waitForResponse((r) => r.url().endsWith("/asks/visited"));
  await square(a, 0).click();
  await expect(marks(a)).toHaveCount(0);
  expect((await visited).status()).toBe(204);
  const read = a.waitForResponse(
    (r) => r.request().method() === "GET" && r.url().endsWith("/asks"),
  );
  await a.reload();
  expect(await (await read).json()).toMatchObject({ asks: [] });
  await expect(marks(a)).toHaveCount(0);
});
