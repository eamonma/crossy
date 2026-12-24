// The three arrival screens on the web (docs/design/brand.md, 2026-12-14): the invite page keeps
// its sign-in in view on a phone, the empty rooms list is the Quiet Alcove (him asleep beside the
// gold seat, New game under him), and a room that won't open or a list that won't load is the
// Lost Plinth, its buttons full tap targets and no raw address on it. No backend: the built client
// served as static files, the API answered here.
//
// CROSSY_STILLS=<dir> also writes review stills there.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
const stills = process.env["CROSSY_STILLS"];

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
  if (stills) mkdirSync(stills, { recursive: true });
});

test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

const ROOM = "6f1c1d1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f";
const API = "http://127.0.0.1:9/api";
const SIGNED_IN = `token=t&api=${encodeURIComponent(API)}`;
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

const PHONE: BrowserContextOptions = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: IPHONE,
};
const DESK: BrowserContextOptions = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 2,
};

type Theme = "light" | "dark";

/** Opens a path with the API answering `games` for GET /games and 404 for everything else. */
async function open(
  options: BrowserContextOptions,
  path: string,
  {
    theme = "light",
    games = 404,
  }: { theme?: Theme; games?: 404 | 500 | [] } = {},
): Promise<Page> {
  const context = await browser.newContext({ ...PINNED, ...options });
  await context.addInitScript((t) => {
    window.localStorage.setItem("crossy-theme", t);
  }, theme);
  const page = await context.newPage();
  await page.route(`${API}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/games" && Array.isArray(games)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ games }),
      });
    }
    const status = url.pathname === "/api/games" ? games : 404;
    return route.fulfill({
      status: status as number,
      contentType: "application/json",
      body: JSON.stringify({ error: "NOT_FOUND", message: "not here" }),
    });
  });
  await page.goto(`${web.url}${path}`);
  return page;
}

/** Every visible control under `root` shorter than 44 px. */
async function shortControls(page: Page, selector: string) {
  // Measured once fonts are in and nothing is still moving (settle.ts).
  await settle(page);
  return page.locator(selector).evaluate((root) =>
    Array.from(root.querySelectorAll("a, button, input"))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })
      .map((el) => ({
        what: `${el.tagName} ${(el.textContent ?? "").trim() || el.getAttribute("aria-label")}`,
        h: Math.round(el.getBoundingClientRect().height * 10) / 10,
      }))
      .filter((c) => c.h < 44),
  );
}

// A 390 x 844 iPhone: the whole screen, and what Safari leaves of it under its bars on first load
// (664 px), which is the fold a visitor opening the link actually meets.
for (const height of [844, 664]) {
  for (const [name, path] of [
    ["with a code", `/game/${ROOM}?code=ABCDEFGH`],
    ["without a code, its longest line", `/game/${ROOM}`],
  ] as const) {
    test(`the invite ${name} on a 390 px iPhone showing ${height} px keeps the app and the first sign-in above the fold`, async () => {
      const page = await open(
        { ...PHONE, viewport: { width: 390, height } },
        path,
      );
      await expect(page.locator('[data-scene="invite"]')).toBeVisible();
      await settle(page);
      const fold = await page.evaluate(() => window.innerHeight);
      for (const [role, label] of [
        ["link", "Get the Crossy app"],
        ["button", "Continue with Apple"],
      ] as const) {
        const box = await page
          .getByRole(role, { name: label })
          .first()
          .boundingBox();
        expect(box, label).not.toBeNull();
        expect(box!.y + box!.height, label).toBeLessThanOrEqual(fold);
      }
      await page.context().close();
    });
  }
}

test("the empty rooms list: him asleep beside the gold seat, New game under him, and no second Crosstopher in the chrome", async () => {
  for (const options of [PHONE, DESK]) {
    const page = await open(options, `/?${SIGNED_IN}`, { games: [] });
    const alcove = page.locator('[data-arrival="empty"]');
    await expect(alcove).toBeVisible();
    await expect(alcove.locator('[data-crosstopher="stub"]')).toHaveCount(1);
    await expect(
      alcove.getByRole("button", { name: "New game" }),
    ).toBeVisible();
    // One New game on the page: the header's steps aside for the one under him.
    await expect(
      page
        .locator('[data-slot="sidebar-inset"]')
        .getByRole("button", { name: "New game" }),
    ).toHaveCount(1);
    // One Crosstopher per screen: the chrome's asleep mark gives way to him.
    await expect(
      page.locator('[data-slot="sidebar-inset"] [role=img]'),
    ).toHaveCount(0);
    await expect(page.locator('[data-slot="sidebar"] [role=img]')).toHaveCount(
      0,
    );
    await page.context().close();
  }
});

test("rooms that won't load are the Lost Plinth in the panel, Try again a full tap target", async () => {
  const page = await open(PHONE, `/?${SIGNED_IN}`, { games: 500 });
  const lost = page.locator('[data-lost-frame="panel"]');
  await expect(lost).toBeVisible();
  await expect(lost.locator('[data-crosstopher="stub"]')).toHaveCount(1);
  await expect(lost.getByText("Couldn’t load your rooms.")).toBeVisible();
  await expect(lost.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(await shortControls(page, '[data-lost-frame="panel"]')).toEqual([]);
  await page.context().close();
});

for (const [where, path] of [
  ["signed in", `/game/${ROOM}?${SIGNED_IN}`],
  ["on the projector screen", `/game/${ROOM}?party=1&${SIGNED_IN}`],
] as const) {
  test(`${where}, a room that won't open is the Lost Plinth page: every control 44 px tall, no raw address, no sideways scroll`, async () => {
    const page = await open(PHONE, path);
    const lost = page.locator('[data-lost-frame="page"]');
    await expect(lost).toBeVisible();
    await expect(lost).toHaveAttribute("data-lost", "notFound");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "This room won’t open",
    );
    await expect(lost.locator('[data-crosstopher="stub"]')).toHaveCount(1);
    await expect(page.locator("[data-sidebar]")).toHaveCount(0);
    // The header is the wordmark alone: he is already on the page.
    await expect(lost.locator("header [role=img]")).toHaveCount(0);
    await expect(lost.getByText(ROOM)).toHaveCount(0);
    await expect(lost.getByText("/game/")).toHaveCount(0);
    expect(await shortControls(page, '[data-lost-frame="page"]')).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.context().close();
  });
}

test("stills for review: the three arrivals at 390 and 1280, light and dark", async () => {
  test.skip(!stills, "set CROSSY_STILLS=<dir> to write review stills");
  for (const theme of ["light", "dark"] as const) {
    for (const [size, options] of [
      ["390", PHONE],
      ["1280", DESK],
    ] as const) {
      const invite = await open(options, `/game/${ROOM}?code=ABCDEFGH`, {
        theme,
      });
      await expect(invite.locator('[data-scene="invite"]')).toBeVisible();
      await settle(invite);
      await invite.screenshot({ path: `${stills}/join-${size}-${theme}.png` });
      await invite.context().close();

      const empty = await open(options, `/?${SIGNED_IN}`, {
        theme,
        games: [],
      });
      await expect(empty.locator('[data-arrival="empty"]')).toBeVisible();
      await settle(empty);
      await empty.screenshot({ path: `${stills}/empty-${size}-${theme}.png` });
      await empty.context().close();

      const lost = await open(options, `/game/${ROOM}?${SIGNED_IN}`, {
        theme,
      });
      await expect(lost.locator('[data-lost-frame="page"]')).toBeVisible();
      await settle(lost);
      await lost.screenshot({ path: `${stills}/lost-${size}-${theme}.png` });
      await lost.context().close();

      const panel = await open(options, `/?${SIGNED_IN}`, {
        theme,
        games: 500,
      });
      await expect(panel.locator('[data-lost-frame="panel"]')).toBeVisible();
      await settle(panel);
      await panel.screenshot({
        path: `${stills}/lost-panel-${size}-${theme}.png`,
      });
      await panel.context().close();
    }
  }
});
