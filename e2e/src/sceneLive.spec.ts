// The Scene's Crosstopher, live (docs/design/brand.md, 2026-12-13: "sans tilt just eyes"). On a
// desk his eyes follow the mouse anywhere on the page and his body never moves: the canvas over the
// plate draws nothing but his eyes, and the plate under it never changes. Under Reduce Motion, and
// on a phone, nothing follows. Signed in, a room that won't open is the Lost Plinth's page, as
// signed out, not a card in the sidebar shell. No backend: the built client served as static files, the API answered here.
//
// CROSSY_STILLS=<dir> also writes review stills there.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";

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

const DESK: BrowserContextOptions = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 2,
};
const PHONE: BrowserContextOptions = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};

async function open(
  options: BrowserContextOptions,
  path: string,
  theme: "light" | "dark" = "light",
  landed = "[data-scene]",
): Promise<Page> {
  const context = await browser.newContext(options);
  await context.addInitScript((t) => {
    window.localStorage.setItem("crossy-theme", t);
  }, theme);
  const page = await context.newPage();
  await page.route(`${API}/**`, (route) =>
    route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: "NOT_FOUND", message: "no such game" }),
    }),
  );
  await page.goto(`${web.url}${path}`);
  await expect(page.locator(landed)).toBeVisible();
  return page;
}

interface Eyes {
  /** The canvas's opaque ink (his pupils), its centroid in canvas pixels. */
  pupil: { x: number; y: number } | null;
  /** The box of everything the canvas draws, in canvas pixels. */
  drawn: { x0: number; y0: number; x1: number; y1: number } | null;
  /** The share of the canvas drawn on at all. */
  coverage: number;
  /** The plate under him: the picture it shows. */
  plate: string;
}

/** What the live layer over the plate shows: read off its canvas, never a screenshot. Null when
 * there is no canvas (he is a still). */
const read = (page: Page): Promise<Eyes | null> =>
  page.evaluate(() => {
    const root = document.querySelector("[data-plate] [data-crosstopher]");
    const cv = root?.querySelector("canvas");
    const plate = root?.querySelector("img");
    if (!cv || !plate) return null;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const { width: W, height: H } = cv;
    const d = ctx.getImageData(0, 0, W, H).data;
    let sx = 0;
    let sy = 0;
    let n = 0;
    let drawn = 0;
    let x0 = W;
    let y0 = H;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const a = d[i + 3]!;
        if (a === 0) continue;
        drawn++;
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
        const luma = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
        if (a > 240 && luma < 40) {
          sx += x;
          sy += y;
          n++;
        }
      }
    return {
      pupil: n > 0 ? { x: sx / n, y: sy / n } : null,
      drawn: x1 >= 0 ? { x0, y0, x1, y1 } : null,
      coverage: drawn / (W * H),
      plate: plate.currentSrc,
    };
  });

/** He blinks on his own clock, and a blink moves the drawn box (the lids close over the inlays)
 * while the pupils can stay put. The longest is a double blink: 234 ms, a 90 ms gap, 234 ms again
 * (apps/web/src/crosstopher/rig.ts, BLINK). Reads alike for longer than that span a resting frame. */
const STILL_MS = 600;

/** Two reads of the same frame: pupils within half a pixel, the drawn box exactly the same. */
const alike = (a: Eyes | null, b: Eyes | null): boolean =>
  !!a?.pupil &&
  !!b?.pupil &&
  !!a.drawn &&
  !!b.drawn &&
  Math.abs(a.pupil.x - b.pupil.x) < 0.5 &&
  Math.abs(a.pupil.y - b.pupil.y) < 0.5 &&
  a.drawn.x0 === b.drawn.x0 &&
  a.drawn.y0 === b.drawn.y0 &&
  a.drawn.x1 === b.drawn.x1 &&
  a.drawn.y1 === b.drawn.y1;

/** Wait until his eyes have come to rest where they look: pupils open, and the pupils and the
 * drawn box unchanged for longer than any blink. Two reads alike are not enough: both can fall
 * either side of a blink's peak, or a read mid-blink can match a pupil the closing lid has not
 * reached yet. */
async function settled(page: Page): Promise<Eyes> {
  let first: Eyes | null = null;
  let since = 0;
  let out: Eyes | null = null;
  await expect
    .poll(
      async () => {
        await page.waitForTimeout(150);
        const now = await read(page);
        if (!alike(first, now)) {
          first = now;
          since = Date.now();
          return false;
        }
        out = now;
        return Date.now() - since >= STILL_MS;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  return out!;
}

/** The live layer is up: its plate decoded and his eyes drawn. */
async function live(page: Page): Promise<void> {
  await expect
    .poll(async () => (await read(page))?.pupil ?? null, { timeout: 30_000 })
    .not.toBeNull();
}

const corners = (page: Page) => {
  const { width, height } = page.viewportSize()!;
  return { a: { x: 4, y: 4 }, b: { x: width - 4, y: height - 4 } };
};

test("at 1280 his eyes follow the mouse to opposite corners, and only his eyes move", async () => {
  for (const theme of ["light", "dark"] as const) {
    const page = await open(DESK, "/", theme);
    const layer = page.locator("[data-plate] [data-crosstopher]");
    await expect(layer).toHaveAttribute("data-crosstopher", "scene-tall");
    await live(page);
    const { a, b } = corners(page);

    await page.mouse.move(a.x, a.y);
    const atA = await settled(page);
    if (stills)
      await page.screenshot({
        path: `${stills}/1280-${theme}-pointer-top-left.png`,
      });
    await page.mouse.move(b.x, b.y);
    const atB = await settled(page);
    if (stills)
      await page.screenshot({
        path: `${stills}/1280-${theme}-pointer-bottom-right.png`,
      });

    // He looks toward the pointer: down and to the right when it is there, up and left before.
    expect(atB.pupil!.x - atA.pupil!.x, theme).toBeGreaterThan(4);
    expect(atB.pupil!.y - atA.pupil!.y, theme).toBeGreaterThan(4);

    // His body is still: the plate under him is the same picture, and the canvas draws only his
    // eyes, a small patch that stays put (the inlays never move; only the pupils inside them).
    expect(atB.plate).toBe(atA.plate);
    expect(atA.coverage, theme).toBeGreaterThan(0);
    expect(atA.coverage, theme).toBeLessThan(0.08);
    for (const k of ["x0", "y0", "x1", "y1"] as const)
      expect(
        Math.abs(atB.drawn![k] - atA.drawn![k]),
        `${theme} ${k}`,
      ).toBeLessThan(6);
    await page.context().close();
  }
});

test("under Reduce Motion his eyes hold still wherever the mouse goes", async () => {
  const page = await open({ ...DESK, reducedMotion: "reduce" }, "/");
  // Give the live layer, if any, every chance to arrive.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1_000);
  const plate = page.locator("[data-plate]");
  const { a, b } = corners(page);
  await page.mouse.move(a.x, a.y);
  await page.waitForTimeout(800);
  const atA = { eyes: await read(page), shot: await plate.screenshot() };
  await page.mouse.move(b.x, b.y);
  await page.waitForTimeout(800);
  const atB = { eyes: await read(page), shot: await plate.screenshot() };
  expect(atB.eyes?.pupil ?? null).toEqual(atA.eyes?.pupil ?? null);
  expect(atB.shot.equals(atA.shot)).toBe(true);
  await page.context().close();
});

test("at 390 on touch nothing follows: not a tap, not a mouse", async () => {
  for (const theme of ["light", "dark"] as const) {
    const page = await open(PHONE, "/", theme);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_000);
    const plate = page.locator("[data-plate]");
    const box = (await plate.boundingBox())!;
    if (stills) await page.screenshot({ path: `${stills}/390-${theme}.png` });
    // Taps on the plate itself (it is decorative: nothing there to press), at opposite corners.
    await page.touchscreen.tap(box.x + 6, box.y + 6);
    await page.waitForTimeout(800);
    const atA = { eyes: await read(page), shot: await plate.screenshot() };
    await page.touchscreen.tap(box.x + box.width - 6, box.y + box.height - 6);
    await page.mouse.move(box.x + box.width - 6, box.y + box.height - 6);
    await page.waitForTimeout(800);
    const atB = { eyes: await read(page), shot: await plate.screenshot() };
    expect(atB.eyes?.pupil ?? null, theme).toEqual(atA.eyes?.pupil ?? null);
    expect(atB.shot.equals(atA.shot), theme).toBe(true);
    await page.context().close();
  }
});

test("signed in, a room that won't open is the Lost Plinth page, not a card in the sidebar shell, and its wordmark goes home in the app", async () => {
  const page = await open(
    DESK,
    `/game/${ROOM}?token=t&api=${encodeURIComponent(API)}`,
    "light",
    '[data-lost-frame="page"]',
  );
  const scene = page.locator('[data-lost-frame="page"]');
  await expect(scene).toBeVisible();
  await expect(page.locator("[data-sidebar]")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "This room won’t open",
  );
  // Him in his window with no cell beside him, following nothing.
  await expect(scene.locator('[data-crosstopher="stub"]')).toHaveCount(1);
  if (stills)
    await page.screenshot({
      path: `${stills}/1280-light-signed-in-wont-open.png`,
    });

  // The wordmark navigates in the app: no reload.
  await page.evaluate(() => {
    (window as Window & { __same?: boolean }).__same = true;
  });
  await scene.getByRole("link", { name: "Crossy home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[data-lost-frame="page"]')).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as Window & { __same?: boolean }).__same),
  ).toBe(true);
  await page.context().close();
});

test("stills for review: the landing at 390 and 1280, light and dark", async () => {
  test.skip(!stills, "set CROSSY_STILLS=<dir> to write review stills");
  for (const theme of ["light", "dark"] as const) {
    const page = await open(DESK, "/", theme);
    await live(page);
    await page.mouse.move(900, 420);
    await settled(page);
    await page.screenshot({ path: `${stills}/1280-${theme}.png` });
    await page.context().close();
  }
});
