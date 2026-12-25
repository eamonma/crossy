// The desk sidebar's icons hold still while the rail opens and closes. The brand mark, the nav
// icons (New game, Search, Puzzles), the recents' icons, the footer card's icons and the rail's
// avatar chip each sit at one position in both states and at every frame between, and the
// wordmark fades in place rather than tucking (a per-frame max-width/margin walk is what made it
// shiver). Measured frame by frame: a requestAnimationFrame loop records every target's box from
// before the toggle until after the rail settles, and every box must equal the first one exactly.
// The rail's own width is recorded alongside, so the spec fails if the toggle stops animating
// and the "still" verdict turns vacuous. No backend: the built client with the mock identity.
//
// SIDEBAR_STILL_FRAMES=<dir> also writes a screenshot strip of the rail mid-flight, for review.

import { expect, test } from "@playwright/test";
import type { Browser, ElementHandle, Locator, Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { settle } from "./settle";
import { pauseFor } from "./settle";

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

const API = "http://127.0.0.1:9/api";
const NOW = "2026-12-15T12:00:00.000Z";

const game = (name: string, completedAt: string | null) => ({
  gameId: `00000000-0000-4000-8000-00000000000${completedAt ? 2 : 1}`,
  name,
  role: "host",
  createdAt: NOW,
  createdBy: "mock",
  memberCount: 1,
  completedAt,
  abandonedAt: null,
  lastActivityAt: NOW,
  puzzle: {
    puzzleId: "p",
    rows: 3,
    cols: 3,
    title: name,
    mask: ["...", ".#.", "..."],
  },
});

type Box = { x: number; y: number; w: number; h: number };
type Frame = { t: number; rail: number; boxes: Box[] };

const mod = async (page: Page): Promise<string> =>
  /Mac/.test(await page.evaluate(() => navigator.userAgent))
    ? "Meta"
    : "Control";

async function signIn(reducedMotion: "reduce" | "no-preference") {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion,
  });
  const page = await context.newPage();
  // No API: every call misses except the rooms list, which carries a live room and a solved one
  // so the recents show their icons.
  await page.route(`${API}/**`, (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
  );
  await page.route(`${API}/games`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        games: [game("live", null), game("solved", NOW)],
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
  // Home with rooms: a page Crosstopher never takes, so the rail keeps its mark. (Settings
  // no longer qualifies: he stands at the foot of Appearance, and the mark steps aside there.)
  await expect(
    page.locator('[data-slot="sidebar-content"] svg').first(),
  ).toBeAttached();
  await page.mouse.move(900, 450);
  // A font that arrives while the frames are recorded changes the wordmark's width.
  await settle(page);
  return page;
}

type Target = [string, ElementHandle<Element>];

/** Every target the spec holds still, by name, resolved once while the rail is open (the card's
 * controls leave the accessibility tree when it closes). */
async function targets(page: Page): Promise<Target[]> {
  const sidebar = page.locator('[data-slot="sidebar"]');
  const home = sidebar.getByRole("button", { name: "Crossy home" });
  const row = (name: RegExp) =>
    sidebar.getByRole("button", { name }).locator("svg").first();
  const list: [string, Locator][] = [
    ["mark", home.locator('[role="img"]')],
    ["wordmark", home.locator(":scope > span").last()],
    ["New game", row(/^New game/)],
    ["Search", row(/^Search/)],
    ["Puzzles", row(/^Puzzles/)],
    [
      "footer card avatar",
      page.locator('[data-slot="sidebar-footer"] [data-slot="avatar"]').first(),
    ],
    [
      "footer card menu",
      page
        .locator('[data-slot="sidebar-footer"]')
        .getByRole("button", { name: "Account" })
        .first()
        .locator("svg"),
    ],
    [
      "avatar chip",
      page.locator('[data-slot="sidebar-footer"] [data-slot="avatar"]').last(),
    ],
  ];
  const recents = await page.locator('[data-slot="sidebar-content"] svg').all();
  recents.forEach((icon, i) => list.push([`recents icon ${i}`, icon]));
  expect(recents.length, "recents icons").toBeGreaterThan(0);
  const out: Target[] = [];
  for (const [name, locator] of list) {
    await expect(locator, name).toBeAttached();
    out.push([name, (await locator.elementHandle())!]);
  }
  return out;
}

/** Records every target's box on every frame, from before the toggle until the rail settles. */
async function recordToggle(page: Page, list: Target[]): Promise<Frame[]> {
  const handles = list.map(([, handle]) => handle);
  await page.evaluate((els) => {
    const rail = document.querySelector('[data-slot="sidebar-container"]')!;
    const frames: unknown[] = [];
    (window as unknown as { __frames: unknown[] }).__frames = frames;
    const sample = (t: number) => ({
      t,
      rail: rail.getBoundingClientRect().width,
      boxes: els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
    });
    // The first frame is taken now, before the toggle: under reduced motion the rail snaps
    // within the key event, which can land before the next animation frame, so a baseline
    // read on the first rAF could already be the new width.
    frames.push(sample(performance.now()));
    const tick = (t: number) => {
      frames.push(sample(t));
      if (frames.length < 91) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, handles);
  await page.keyboard.press(`${await mod(page)}+b`);
  await page.waitForFunction(
    () => (window as unknown as { __frames: unknown[] }).__frames.length >= 91,
  );
  return page.evaluate(
    () => (window as unknown as { __frames: Frame[] }).__frames,
  );
}

/** Each target whose box differs from its first-frame box on any frame, with the worst drift. */
function wanderers(names: string[], frames: Frame[]): string[] {
  return names.flatMap((name, i) => {
    const first = frames[0]!.boxes[i]!;
    let worst = 0;
    for (const f of frames) {
      const b = f.boxes[i]!;
      worst = Math.max(
        worst,
        Math.abs(b.x - first.x),
        Math.abs(b.y - first.y),
        Math.abs(b.w - first.w),
        Math.abs(b.h - first.h),
      );
    }
    return worst > 0 ? [`${name} drifts ${worst.toFixed(3)}px`] : [];
  });
}

async function strip(page: Page, label: string) {
  const dir = process.env["SIDEBAR_STILL_FRAMES"];
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  // Slowed 20x through the DevTools animation clock, so each shot lands where it says.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0.05 });
  const height = page.viewportSize()!.height;
  await page.keyboard.press(`${await mod(page)}+b`);
  const start = Date.now();
  for (let i = 0; i <= 6; i++) {
    const at = i * 50 * 20;
    await pauseFor(
      Math.max(0, start + at - Date.now()),
      "the moment this picture is of",
    );
    const name = `${label}-${String(i).padStart(2, "0")}`;
    await page.screenshot({
      path: join(dir, `${name}-top.png`),
      clip: { x: 0, y: 0, width: 272, height: 176 },
    });
    await page.screenshot({
      path: join(dir, `${name}-foot.png`),
      clip: { x: 0, y: height - 88, width: 272, height: 88 },
    });
  }
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
  await cdp.detach();
}

test("every sidebar icon and the wordmark hold still across a collapse and an expand", async () => {
  const page = await signIn("no-preference");
  const list = await targets(page);
  const names = list.map(([n]) => n);
  await strip(page, "collapse");
  await strip(page, "expand");

  for (const direction of ["collapse", "expand"]) {
    const frames = await recordToggle(page, list);
    const rails = frames.map((f) => f.rail);
    // The rail really glided: it started at one width, ended at the other, and passed
    // through widths in between on several frames.
    expect(rails[0], direction).not.toBe(rails.at(-1));
    const lo = Math.min(rails[0]!, rails.at(-1)!);
    const hi = Math.max(rails[0]!, rails.at(-1)!);
    expect(
      rails.filter((w) => w > lo && w < hi).length,
      `${direction}: mid-flight frames`,
    ).toBeGreaterThan(5);
    expect(wanderers(names, frames), direction).toEqual([]);
  }

  await page.context().close();
});

test("under reduced motion the rail snaps and nothing moves", async () => {
  const page = await signIn("reduce");
  const list = await targets(page);
  const frames = await recordToggle(page, list);
  const rails = frames.map((f) => f.rail);
  const lo = Math.min(rails[0]!, rails.at(-1)!);
  const hi = Math.max(rails[0]!, rails.at(-1)!);
  expect(lo).not.toBe(hi);
  expect(rails.filter((w) => w > lo && w < hi)).toEqual([]);
  expect(
    wanderers(
      list.map(([n]) => n),
      frames,
    ),
  ).toEqual([]);
  await page.context().close();
});
