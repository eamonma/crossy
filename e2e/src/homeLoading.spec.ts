// The rooms shelf loads without moving (docs/design/loading.md): on a return visit, the first
// load draws last visit's count of loading room cards inside the loaded shelf's own frame, so
// when a slow GET /games lands, each room card takes the exact box its loading card held and
// nothing shifts. The response is held with page.route so the loading state is observable; the
// Layout Instability API watches the landing, and the first card's box is compared directly
// (a swap that replaces nodes is not a layout shift, so the box check is the sharper proof).

import { chromium, expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { SmokeHarness } from "./harness";

interface ShiftEntry {
  t: number;
  value: number;
  hadRecentInput: boolean;
  sources: { node: string | null; prev: string; curr: string }[];
}

type ShiftWindow = Window & { __shifts?: ShiftEntry[] };

let harness: SmokeHarness;
let browser: Browser;

test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start();
  browser = await chromium.launch();
});

test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

/** Buffered layout-shift observer, installed before any document script runs. */
const OBSERVER = `
  window.__shifts = [];
  const rect = (r) => (r ? Math.round(r.x) + "," + Math.round(r.y) + " " + Math.round(r.width) + "x" + Math.round(r.height) : "none");
  const name = (n) => {
    if (!n) return null;
    if (n.nodeType === 3) return "#text(" + (n.textContent || "").slice(0, 40) + ")";
    const cls = typeof n.className === "string" ? n.className : "";
    return n.tagName + "." + cls.split(" ").slice(0, 6).join(".");
  };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      window.__shifts.push({
        t: Math.round(e.startTime),
        value: e.value,
        hadRecentInput: e.hadRecentInput,
        sources: (e.sources || []).map((s) => ({
          node: name(s.node),
          prev: rect(s.previousRect),
          curr: rect(s.currentRect),
        })),
      });
    }
  }).observe({ type: "layout-shift", buffered: true });
`;

const LOADING_CARD = '[aria-busy="true"] [data-testid="room-card"]';
const ROOM_CARD = 'button[data-testid="room-card"]';

function homeUrl(token: string): string {
  return (
    `${harness.webUrl}/?api=${encodeURIComponent(harness.apiUrl)}` +
    `&token=${encodeURIComponent(token)}`
  );
}

async function box(
  page: Page,
  selector: string,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const b = await page.locator(selector).first().boundingBox();
  if (b === null) throw new Error(`no box for ${selector}`);
  return b;
}

test("a slow rooms read lands in the frame its loading cards held (390 and 1440)", async () => {
  test.setTimeout(180_000);
  const game = await harness.createGame();

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    const context = await browser.newContext({ viewport: { width, height } });

    // First visit, unheld: the shelf resolves and remembers how many rooms it held.
    const first = await context.newPage();
    await first.goto(homeUrl(game.hostToken));
    await expect(first.locator(ROOM_CARD).first()).toBeVisible();
    await expect(first.locator('[aria-busy="true"]')).toHaveCount(0);
    const rooms = await first.locator(ROOM_CARD).count();
    await first.close();

    // Return visit with GET /games held: the loading shelf stands with that many cards.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await context.route(`${harness.apiUrl}/games`, async (route) => {
      await gate;
      await route.continue();
    });
    const page = await context.newPage();
    await page.addInitScript(OBSERVER);
    await page.goto(homeUrl(game.hostToken));
    await expect(page.locator(LOADING_CARD)).toHaveCount(rooms);
    // Past the bars' fade-in delay and any font swap, so only the landing is measured.
    await page.waitForTimeout(800);
    const before = await box(page, LOADING_CARD);
    const releasedAt = await page.evaluate(() => performance.now());

    release();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(page.locator(ROOM_CARD)).toHaveCount(rooms);
    await page.waitForTimeout(800);
    const after = await box(page, ROOM_CARD);

    expect(
      after,
      `the room card left its loading card's box at ${width}x${height}`,
    ).toEqual(before);

    const shifts = (
      await page.evaluate(() => (window as ShiftWindow).__shifts ?? [])
    ).filter((s) => !s.hadRecentInput && s.t >= releasedAt && s.value > 0);
    expect(
      shifts,
      `layout shifted when the rooms landed at ${width}x${height}: ` +
        JSON.stringify(shifts, null, 2),
    ).toEqual([]);

    await context.close();
  }
});
