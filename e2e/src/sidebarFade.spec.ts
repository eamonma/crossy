// The sidebar's list goes under its edges softly, and never at a row's cost. A fade stands at an edge
// only while there is more past it: none on a short list, none at either end. Tab and Shift+Tab bring
// every row clear of it, and the row under the pointer or the focus is drawn whole. Under the list the
// profile is a plain row, as wide and as tall as a game's. On a phone the drawer is as wide as what is
// in it. No backend: the built client with the mock identity.
//
// SIDEBAR_FADE_STILLS=<dir> also writes pictures, for review.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, frames, settle } from "./settle";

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

const NOW = "2026-12-15T12:00:00.000Z";

const game = (n: number) => ({
  gameId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  name: `Game number ${n}`,
  role: "host",
  createdAt: NOW,
  createdBy: "mock",
  memberCount: 1,
  completedAt: null,
  abandonedAt: null,
  lastActivityAt: NOW,
  puzzle: {
    puzzleId: "p",
    rows: 3,
    cols: 3,
    title: null,
    mask: ["...", ".#.", "..."],
  },
});

const LONG = 30;

async function home(
  games: number,
  size: { width: number; height: number } = { width: 1200, height: 800 },
): Promise<Page> {
  // The page's own address: Firefox refuses an unused port before a route can answer for it.
  const API = `${web.url}/api`;
  const context = await browser.newContext({ ...PINNED, viewport: size });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  await page.route(`${API}/**`, (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
  );
  await page.route(`${API}/games`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        games: Array.from({ length: games }, (_, i) => game(i + 1)),
      }),
    }),
  );
  await page.goto(`${web.url}/?api=${encodeURIComponent(API)}`);
  await page
    .getByRole("button", { name: /discord/i })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: /^Welcome back/ }),
  ).toBeVisible();
  return page;
}

const list = (page: Page) => page.locator('[data-slot="sidebar-content"]');
const foot = (page: Page) => page.locator('[data-slot="sidebar-footer"]');

/** How tall the list's fades are drawn. */
async function fades(page: Page): Promise<{ top: number; bottom: number }> {
  await frames(page, 3);
  return list(page).evaluate((el) => {
    const style = getComputedStyle(el);
    if (!style.maskImage.includes("gradient")) throw new Error("no mask");
    const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
    return { top: px("--fade-top"), bottom: px("--fade-bottom") };
  });
}

const scrollTo = (page: Page, top: number) =>
  list(page).evaluate((el, y) => {
    el.scrollTop = y;
  }, top);

/** A row's place in the list, and whether the mask draws it whole. */
async function whole(page: Page, state: ":hover" | ":focus-visible") {
  await frames(page, 3);
  return list(page).evaluate((el, which) => {
    const row = el
      .querySelector(`button${which}`)!
      .closest<HTMLElement>("li")!
      .getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
    const top = row.top - box.top;
    const bottom = box.bottom - row.bottom;
    const name = which === ":hover" ? "hover" : "focus";
    return {
      uncut: top >= -0.5 && bottom >= -0.5,
      clear:
        top >= px("--fade-top") - 0.5 && bottom >= px("--fade-bottom") - 0.5,
      kept:
        Math.abs(px(`--fade-${name}-top`) - top) < 1 &&
        Math.abs(px(`--fade-${name}-height`) - row.height) < 1,
    };
  }, state);
}

async function still(page: Page, name: string, width?: number) {
  const dir = process.env["SIDEBAR_FADE_STILLS"];
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await settle(page);
  const { width: w, height } = page.viewportSize()!;
  await page.screenshot({
    path: join(dir, `${name}.png`),
    clip: { x: 0, y: 0, width: width ?? w, height },
  });
}

test("a fade stands only at an edge with more past it", async () => {
  const page = await home(LONG);
  expect(await fades(page)).toEqual({ top: 0, bottom: 64 });
  await still(page, "open-day", 420);

  await scrollTo(page, 200);
  expect(await fades(page)).toEqual({ top: 40, bottom: 64 });

  await scrollTo(page, 100_000);
  expect(await fades(page)).toEqual({ top: 40, bottom: 0 });
  // The last row stands whole over the profile.
  const last = await list(page).locator("li").last().boundingBox();
  const profile = await foot(page).getByRole("button").first().boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(profile!.y);
  await still(page, "open-day-end", 420);
  await page.context().close();
});

test("a short list has none, and gets one when the window leaves it no room", async () => {
  const page = await home(4);
  expect(await fades(page)).toEqual({ top: 0, bottom: 0 });
  await page.setViewportSize({ width: 1200, height: 330 });
  expect((await fades(page)).bottom).toBeGreaterThan(0);
  await page.context().close();
});

test("Tab and Shift+Tab bring every row clear", async () => {
  const page = await home(LONG);
  expect((await fades(page)).bottom).toBe(64);
  await list(page).locator("li button").first().focus();
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 1; i < LONG; i++) {
      await page.keyboard.press(key);
      const row = await whole(page, ":focus-visible");
      expect(row, `${key} ${i}`).toMatchObject({ uncut: true, clear: true });
    }
  }
  await page.context().close();
});

test("a focused row that is scrolled into the fade is not faded", async () => {
  const page = await home(LONG);
  await list(page).locator("li button").nth(8).focus();
  await page.keyboard.press("Tab");
  await list(page).evaluate((el) => {
    const row = el.querySelector("button:focus-visible")!;
    el.scrollTop +=
      row.getBoundingClientRect().top - el.getBoundingClientRect().top - 6;
  });
  expect(await whole(page, ":focus-visible")).toMatchObject({
    clear: false,
    kept: true,
  });
  await page.context().close();
});

test("a row the edge cuts is whole under the pointer", async () => {
  const page = await home(LONG);
  await scrollTo(page, 110);
  await frames(page, 3);
  const box = (await list(page).boundingBox())!;
  for (const y of [box.y + 3, box.y + box.height - 3]) {
    await page.mouse.move(box.x + 80, y);
    expect(await whole(page, ":hover")).toMatchObject({
      uncut: true,
      kept: true,
    });
  }
  await still(page, "hover-at-the-edge", 420);
  await page.context().close();
});

test("the profile is a row like a game's, and the whole of it opens the menu", async () => {
  const page = await home(LONG);
  const profile = foot(page).getByRole("button", { name: "Account" }).first();
  const row = (await list(page).locator("li button").first().boundingBox())!;
  const box = (await profile.boundingBox())!;
  expect([box.x, box.width, box.height]).toEqual([
    row.x,
    row.width,
    row.height,
  ]);

  await page.mouse.click(box.x + 60, box.y + box.height / 2);
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveCount(3);
  await still(page, "menu", 420);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(profile).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await page.context().close();
});

for (const width of [320, 360, 440]) {
  test(`the drawer is as wide as what is in it, on a ${width}px phone`, async () => {
    const page = await home(LONG, { width, height: 740 });
    await page.getByRole("button", { name: "Open menu" }).click();
    const drawer = page.locator('[data-slot="sidebar"][data-mobile="true"]');
    await expect(drawer).toBeVisible();
    await settle(page);
    const edge = await drawer.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { left: box.left, right: box.right };
    });
    expect(edge.left).toBe(0);
    expect(edge.right).toBeLessThanOrEqual(width);
    // Eight pixels of ground on both sides of the profile, and of every row.
    for (const row of [
      drawer.locator('[data-slot="sidebar-header"] li button').first(),
      list(page).locator("li button").first(),
      foot(page).getByRole("button", { name: "Account" }).first(),
    ]) {
      const box = (await row.boundingBox())!;
      expect(box.x).toBe(8);
      expect(288 - (box.x + box.width)).toBe(8);
      expect(box.x + box.width).toBeLessThan(edge.right);
    }
    expect(await fades(page)).toEqual({ top: 0, bottom: 64 });
    await still(page, `phone-${width}`);
    await page.context().close();
  });
}
