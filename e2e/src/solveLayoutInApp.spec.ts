// The solve page's frame with the real services round it (design/solve/FRAME.md): in the app beside its
// side rail, for somebody who may only watch, for a guest, and in a room its host has ended. In each the
// board is whole and in the window, it holds still from loading to the finish, and the clues stand
// clear of it.

import { chromium, expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { SmokeHarness } from "./harness";
import { settle } from "./settle";
import { signedIn } from "./signedIn";

let harness: SmokeHarness;
let browser: Browser;
const errors: string[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start();
  browser = await chromium.launch();
});

test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

type Box = { x: number; y: number; width: number; height: number };
const boxOf = async (page: Page, selector: string): Promise<Box> =>
  (await page.locator(selector).first().boundingBox())!;
const apart = (a: Box, b: Box): boolean =>
  a.x + a.width <= b.x + 0.5 ||
  b.x + b.width <= a.x + 0.5 ||
  a.y + a.height <= b.y + 0.5 ||
  b.y + b.height <= a.y + 0.5;

const live = (page: Page) =>
  page.waitForFunction(
    () =>
      (window as unknown as { __crossy?: { store: { sync: string } } }).__crossy
        ?.store.sync === "live",
    null,
    { timeout: 30_000 },
  );

/** Every panel whole, inside the window and clear of the others. */
async function expectWhole(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!;
  const names = [
    "[data-part=clue-band]:visible",
    ".board-fit",
    "[data-place=tray]",
    "[data-place=across]",
    "[data-place=down]",
  ];
  const boxes = await Promise.all(names.map((name) => boxOf(page, name)));
  boxes.forEach((box, i) => {
    expect(box.x, names[i]).toBeGreaterThanOrEqual(0);
    expect(box.y, names[i]).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, names[i]).toBeLessThanOrEqual(width + 0.5);
    expect(box.y + box.height, names[i]).toBeLessThanOrEqual(height + 0.5);
    boxes.slice(i + 1).forEach((other, j) => {
      expect(apart(box, other), `${names[i]} and ${names[i + 1 + j]}`).toBe(
        true,
      );
    });
  });
}

const SIZES: readonly [number, number][] = [
  [820, 1180],
  [1180, 820],
  [1440, 900],
  [2560, 1300],
];

async function atEverySize(page: Page): Promise<void> {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await expectWhole(page);
  }
}

test("in the app, beside the side rail, the room is whole at every size, and opening the rail keeps it so", async () => {
  const ada = await harness.account("Ada");
  const bo = await harness.account("Bo");
  const game = await harness.createGame(undefined, {
    host: ada.token,
    other: bo.token,
  });
  const context: BrowserContext = await signedIn(browser, harness, ada, errors);
  const page = await context.newPage();
  await page.goto(`${harness.webUrl}/game/${game.gameId}`);
  await live(page);
  await expect(page.locator("[data-slot=sidebar]").first()).toBeAttached();
  await atEverySize(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press("ControlOrMeta+b");
  await settle(page);
  await expectWhole(page);
  expect(errors).toEqual([]);
  await context.close();
});

const open = async (
  page: Page,
  gameId: string,
  token: string,
): Promise<void> => {
  await page.goto(
    `${harness.webUrl}/game/${gameId}?api=${encodeURIComponent(harness.apiUrl)}&token=${encodeURIComponent(token)}`,
  );
  await live(page);
};

test("somebody watching, and a guest, have the same frame under their banner, and may move the clues", async () => {
  const game = await harness.createGame();
  const guest = await harness.guest();
  const joined = await fetch(`${harness.apiUrl}/games/${game.gameId}/join`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${guest.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ code: game.inviteCode }),
  });
  expect(joined.ok).toBe(true);
  for (const token of [game.bToken, guest.token]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await open(page, game.gameId, token);
    await atEverySize(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator("[data-part=self]").click();
    await page.getByRole("radio", { name: "Left", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".solve-frame")).toHaveAttribute(
      "data-framed",
      "left",
    );
    await expectWhole(page);
    await context.close();
  }
});

test("a room its host ended says so in the window, clear of the board, at every size", async () => {
  const game = await harness.createGame();
  const ended = await fetch(`${harness.apiUrl}/games/${game.gameId}/abandon`, {
    method: "POST",
    headers: { authorization: `Bearer ${game.hostToken}` },
  });
  expect(ended.ok).toBe(true);
  const context = await browser.newContext();
  const page = await context.newPage();
  await open(page, game.gameId, game.hostToken);
  const line = page.getByText("The host ended this game");
  for (const [width, height] of [...SIZES, [960, 540] as const]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await expect(line).toBeInViewport({ ratio: 1 });
    const said = (await line.boundingBox())!;
    expect(apart(said, await boxOf(page, ".board-fit"))).toBe(true);
    // Nothing covers the words.
    expect(
      await line.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        const top = document.elementFromPoint(
          r.x + r.width / 2,
          r.y + r.height / 2,
        );
        return top === el || el.contains(top);
      }),
    ).toBe(true);
  }
  await context.close();
});
