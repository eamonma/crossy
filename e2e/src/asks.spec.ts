// Asking one person about a clue (design/solve/ASKING.md, PROTOCOL.md section 12h), end to end: the real
// API, the real session service and two Chromium pages on the built web client. A right clicks a square
// and asks B from its menu. B's page says so and marks the clue, for B alone. The mark goes with the
// letters, or, for a clue that was filled in when it was asked about, once B has been on it. Somebody who is
// on a crew's page when they are asked is told there, once.

import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { live, openRoom } from "./room";
import { pauseFor } from "./settle";
import { signedIn } from "./signedIn";

let harness: SmokeHarness;
let browser: Browser;
let a: Page;
let b: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start({ told: true, features: ["crews"] });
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
    (r) =>
      r.request().method() === "GET" && /\/games\/[^/]+\/asks$/.test(r.url()),
  );
  await a.reload();
  expect(await (await read).json()).toMatchObject({ asks: [] });
  await expect(marks(a)).toHaveCount(0);
});

test("the person asked dismisses a clue, brings it back, and dismisses it for good, and whoever asked sees nothing of it (A22, A25, A26)", async () => {
  const [host, other] = [await browser.newPage(), await browser.newPage()];
  const game = await harness.createGame();
  await openRoom(host, harness, game.gameId, game.hostToken);
  await openRoom(other, harness, game.gameId, game.bToken);
  await askTheOther(host, 12, "7 Across");
  const line = other.locator("[data-ask-line]");
  const small = other.locator("[data-ask-small]");
  await expect(line).toContainText("asked you about 7 Across");

  // Whole for 5 seconds, and then until the reader goes on solving. The key types all the same.
  await pauseFor(5_200, "the line is whole for its first 5 seconds");
  await expect(line).toBeVisible();
  await square(other, 0).click();
  await expect(line).toHaveCount(0);
  await expect(small).toContainText("7A");
  await small.click();
  await expect(line).toBeVisible();

  await line.getByRole("button", { name: "Dismiss 7 Across" }).click();
  await expect(line).toHaveCount(0);
  await expect(marks(other)).toHaveCount(0);
  await other.getByRole("button", { name: "Undo" }).click();
  await expect(marks(other)).toHaveCount(1);

  const row = other
    .locator(".clue-column li")
    .filter({ has: other.locator("[data-ask-mark]") });
  await row.hover();
  await row.getByRole("button", { name: "Dismiss 7 Across" }).click();
  await expect(marks(other)).toHaveCount(0);
  // Leaving the page is the end of the time to undo it.
  const read = other.waitForResponse(
    (r) =>
      r.request().method() === "GET" && /\/games\/[^/]+\/asks$/.test(r.url()),
  );
  await other.reload();
  await read;
  await expect
    .poll(async () => {
      const res = await fetch(`${harness.apiUrl}/games/${game.gameId}/asks`, {
        headers: { authorization: `Bearer ${game.bToken}` },
      });
      return ((await res.json()) as { asks: unknown[] }).asks;
    })
    .toEqual([]);
  await expect(marks(host)).toHaveCount(0);
  await expect(host.locator("[data-ask-line]")).toHaveCount(0);
  await host.close();
  await other.close();
});

type Box = { x: number; y: number; width: number; height: number };
const boxesOf = (all: Locator): Promise<Box[]> =>
  all.evaluateAll((found) =>
    found.map((one) => one.getBoundingClientRect().toJSON() as Box),
  );
const meets = (one: Box | null, others: readonly Box[]): boolean =>
  one === null ||
  others.some(
    (o) =>
      o.width > 0 &&
      one.x < o.x + o.width &&
      o.x < one.x + one.width &&
      one.y < o.y + o.height &&
      o.y < one.y + one.height,
  );

for (const { on, how, viewport } of [
  { on: "a phone", how: "tap", viewport: { width: 393, height: 852 } },
  { on: "a desk", how: "click", viewport: { width: 1280, height: 800 } },
  {
    on: "a tablet on its side",
    how: "tap",
    viewport: { width: 1180, height: 820 },
  },
  { on: "a desk", how: "Enter", viewport: { width: 1280, height: 800 } },
] as const)
  test(`on ${on}, by ${how}, whoever went to a clue and dismissed it can read it at once, and Undo covers none of it (A26)`, async () => {
    const game = await harness.createGame();
    const host = await browser.newPage();
    const other = await browser.newPage({
      viewport,
      hasTouch: how === "tap",
      isMobile: how === "tap",
    });
    await openRoom(host, harness, game.gameId, game.hostToken);
    await openRoom(other, harness, game.gameId, game.bToken);
    await askTheOther(host, 12, "7 Across");
    const press = async (button: Locator) => {
      if (how === "tap") await button.tap();
      else if (how === "click") await button.click();
      else await button.press(how);
    };
    await press(other.getByRole("button", { name: "Go to 7 Across" }));
    await press(
      other.getByRole("button", { name: "Dismiss 7 Across" }).first(),
    );
    const undo = other.locator(".toast-card", { hasText: "Undo" });
    await expect(undo).toBeVisible();
    await expect(other.locator("[data-part=clue-band]:visible")).toContainText(
      "7A",
    );
    const under = other.locator(
      "[data-part=clue-band], [data-testid=grid], [data-place=across], [data-place=down], .key",
    );
    await expect
      .poll(async () => meets(await undo.boundingBox(), await boxesOf(under)))
      .toBe(false);
    await host.close();
    await other.close();
  });

test("somebody on a crew's page is told there and by the tab, goes to the clue, and is not told again (A18, A24)", async () => {
  test.setTimeout(150_000);
  const greg = await harness.account("Greg Olsen");
  const leon = await harness.account("Leon Okafor");
  const errors: string[] = [];
  const his = await (await signedIn(browser, harness, greg, errors)).newPage();
  const page = await (await signedIn(browser, harness, leon, errors)).newPage();
  const { gameId } = await harness.createGame(undefined, {
    host: greg.token,
    other: leon.token,
  });
  const made = await fetch(`${harness.apiUrl}/crews`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${leon.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ name: "Sunday crew" }),
  });
  const { crew } = (await made.json()) as { crew: { crewId: string } };
  const crewPage = `${harness.webUrl}/crews/${crew.crewId}`;
  await page.goto(crewPage);
  await expect(
    page.getByRole("heading", { name: "Sunday crew" }).first(),
  ).toBeVisible();

  await openRoom(his, harness, gameId, greg.token);
  await askTheOther(his, 12, "7 Across");
  const message = page.locator("[role=status] [data-asked]");
  // Read every half minute, as an invitation is.
  await expect(message).toContainText("Greg Olsen asked you about 7 Across", {
    timeout: 45_000,
  });

  const look = (state: "visible" | "hidden") =>
    page.evaluate((to) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: to,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  const title = await page.title();
  await look("hidden");
  await expect(page).toHaveTitle("Waiting for you · Crossy");
  await look("visible");
  await expect(page).toHaveTitle(title);

  await message.getByRole("button", { name: "Go to 7 Across" }).click();
  await page.waitForURL(new RegExp(gameId));
  await live(page);
  await expect(marks(page)).toHaveCount(1);
  await expect
    .poll(() =>
      his.evaluate(
        (id) =>
          [...window.__crossy!.store.cursors.values()].find(
            (one) => one.userId === id,
          )?.cell,
        leon.userId,
      ),
    )
    .toBe(10);

  // The clue still waits, since nobody has filled it in, and it has been seen.
  const read = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/asks",
  );
  await page.goto(crewPage);
  expect(await (await read).json()).toMatchObject({ rooms: [{ gameId }] });
  await expect(
    page.getByRole("button", { name: "1 waiting for you on your home page" }),
  ).toBeVisible();
  await expect(message).toHaveCount(0);
  expect(errors).toEqual([]);
});
