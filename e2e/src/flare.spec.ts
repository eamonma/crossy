// Calling the room between two players (design/solve/FLARE.md, PROTOCOL.md section 9), end to end:
// the real API, the real session service and two Chromium pages on the built web client. A holds
// Enter on their board and calls the room to their word; B sees the line and the marks, types as if
// nothing were there, goes, and comes back, and A sees B's cursor do exactly that and nothing more.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";

interface RoomStore {
  readonly sync: string;
  renderValue(cell: number): string | null;
  readonly cursors: ReadonlyMap<
    string,
    { userId: string; cell: number; direction: string }
  >;
  readonly selfUserId: string | null;
}
type Hook = { __crossy?: { store: RoomStore } };

let harness: SmokeHarness;
let browser: Browser;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start();
  browser = await launchBrowser();
});

test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

async function openGame(page: Page, game: CreatedGame, token: string) {
  await page.goto(
    `${harness.webUrl}/game/${game.gameId}` +
      `?api=${encodeURIComponent(harness.apiUrl)}` +
      `&token=${encodeURIComponent(token)}`,
  );
  await page.waitForFunction(
    () => (window as unknown as Hook).__crossy?.store.sync === "live",
    null,
    { timeout: 30_000 },
  );
}

const selfId = (page: Page) =>
  page.evaluate(
    () => (window as unknown as Hook).__crossy?.store.selfUserId ?? null,
  );

/** Where `page` sees the person `userId`'s cursor. */
const cursorOf = (page: Page, userId: string) =>
  page.evaluate((id) => {
    const c = (window as unknown as Hook).__crossy?.store.cursors.get(id);
    return c === undefined ? null : { cell: c.cell, direction: c.direction };
  }, userId);

const square = (page: Page, cell: number) =>
  page.locator(`[data-testid=grid] g[data-cell="${cell}"]`);

test("a call goes from one board to the other, and the viewer goes there and back (F3, F6, F7, F11, F12, F13)", async () => {
  const game = await harness.createGame();
  const a = await browser.newPage();
  const b = await browser.newPage();
  await openGame(a, game, game.hostToken);
  await openGame(b, game, game.bToken);
  const aId = await selfId(a);
  const bId = await selfId(b);
  expect(aId).not.toBeNull();
  expect(bId).not.toBeNull();

  // B starts on 1 Across; A puts their cursor on 7 Across (the third row) and holds Enter.
  await b.locator("[data-testid=grid]").focus();
  await square(a, 12).locator("rect").first().click();
  await expect
    .poll(() => cursorOf(b, aId!))
    .toEqual({
      cell: 12,
      direction: "across",
    });
  // F3: a tap of the key sends nothing.
  await a.keyboard.press("Enter");
  await b.waitForTimeout(800);
  await expect(b.locator("[data-flare-line]")).toHaveCount(0);
  // F6: held half a second, it calls the room.
  await a.keyboard.down("Enter");
  await a.waitForTimeout(700);
  await a.keyboard.up("Enter");
  await expect(a.getByText("Called the room to 7 Across")).toBeVisible();

  // F11: B sees who and where; F8: the called word wears the marks.
  const line = b.locator("[data-flare-line]");
  await expect(line).toBeVisible();
  await expect(line).toContainText("is here");
  await expect(line).toContainText("7A");
  await expect(square(b, 12)).toHaveAttribute("data-flare", "on");
  await expect(b.locator("[data-flare-initial]")).toHaveCount(1);

  // F7, F13: B's cursor stayed put, and a key B presses types as if no call were showing.
  await b.keyboard.type("Q");
  await expect
    .poll(() =>
      b.evaluate(() =>
        (window as unknown as Hook).__crossy?.store.renderValue(0),
      ),
    )
    .toBe("Q");
  await expect(line).toBeVisible();
  await expect
    .poll(() => cursorOf(a, bId!))
    .toEqual({ cell: 1, direction: "across" });

  // F12: going moves B's own cursor to the called square, and A sees B's moveCursor.
  await b.locator("[data-flare-go]").click();
  await expect
    .poll(() => cursorOf(a, bId!))
    .toEqual({
      cell: 12,
      direction: "across",
    });
  // The way back returns B to where they were.
  const back = b.locator("[data-flare-back]");
  await expect(back).toContainText("Back to 1 Across");
  await back.click();
  await expect
    .poll(() => cursorOf(a, bId!))
    .toEqual({
      cell: 1,
      direction: "across",
    });
  await expect(line).toHaveCount(0);

  // F5: the caller's button rests; a second hold sends nothing to B.
  await a.keyboard.down("Enter");
  await a.waitForTimeout(700);
  await a.keyboard.up("Enter");
  await b.waitForTimeout(1000);
  await expect(b.locator("[data-flare-line]")).toHaveCount(0);

  await a.close();
  await b.close();
});
