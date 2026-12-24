// The rooms shelf loads without moving (docs/design/loading.md): on a return visit, the first
// load draws last visit's shape (live cards, then the Solved section with its real label) inside
// the loaded shelf's own frame, so when a slow GET /games lands, each room card and each section
// takes the exact box its loading stand-in held and nothing shifts. The response is held with
// page.route so the loading state is observable; the Layout Instability API watches the landing,
// and every card's and section's box is compared directly (a swap that replaces nodes is not a
// layout shift, so the box check is the sharper proof). The harness has no abandon notifier, so
// the Ended section is covered by the pure tests (skeletonCount.test.ts), not here.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { PINNED, settle } from "./settle";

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
  browser = await launchBrowser();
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

type Box = { x: number; y: number; width: number; height: number };

const BUSY = '[aria-busy="true"]';
const LOADING_CARD = `${BUSY} [data-testid="room-card"]`;
const ROOM_CARD = 'button[data-testid="room-card"]';
// The shelf's trailing sections (Solved, Ended), loading or loaded.
const SECTION = 'section:has([data-testid="room-card"])';

function homeUrl(token: string): string {
  return (
    `${harness.webUrl}/?api=${encodeURIComponent(harness.apiUrl)}` +
    `&token=${encodeURIComponent(token)}`
  );
}

async function boxes(page: Page, selector: string): Promise<Box[]> {
  const all = await page.locator(selector).all();
  const out: Box[] = [];
  for (const l of all) {
    const b = await l.boundingBox();
    if (b === null) throw new Error(`no box for ${selector}`);
    out.push(b);
  }
  return out;
}

type StoreWindow = Window & {
  __crossy?: {
    store: {
      sync: string;
      status: string;
      renderValue(i: number): string | null;
    };
  };
};

/** Solve the 5x5 room from the host's keyboard, so the shelf gains a Solved section. */
async function solve(gameId: string, token: string): Promise<void> {
  const page = await browser.newPage();
  await page.goto(
    `${harness.webUrl}/game/${gameId}` +
      `?api=${encodeURIComponent(harness.apiUrl)}` +
      `&token=${encodeURIComponent(token)}`,
  );
  await page.waitForFunction(
    () => (window as StoreWindow).__crossy?.store.sync === "live",
    null,
    { timeout: 30_000 },
  );
  await page.locator("[data-testid=grid]").focus();
  for (let row = 0; row < 5; row++) {
    await page.keyboard.type("ABCDE", { delay: 40 });
    await expect
      .poll(() =>
        page.evaluate((r) => {
          const s = (window as StoreWindow).__crossy?.store;
          return s
            ? Array.from({ length: 5 }, (_, i) =>
                s.renderValue(r * 5 + i),
              ).join("")
            : "";
        }, row),
      )
      .toBe("ABCDE");
    if (row < 4) await page.keyboard.press("Tab");
  }
  await expect
    .poll(
      () => page.evaluate(() => (window as StoreWindow).__crossy?.store.status),
      {
        timeout: 20_000,
      },
    )
    .toBe("completed");
  await page.close();
}

test("a slow rooms read lands in the frame its loading shelf held, sections included (390 and 1440)", async () => {
  test.setTimeout(240_000);
  const game = await harness.createGame();
  await solve(game.gameId, game.hostToken);

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    const context = await browser.newContext({
      ...PINNED,
      viewport: { width, height },
    });
    // The cards say how long ago each room moved ("2m"): every page reads one frozen instant, so
    // no label changes width between the loading shelf and the landed one.
    const now = Date.now();

    // First visit, unheld: the shelf resolves and remembers its shape.
    const first = await context.newPage();
    await first.clock.setFixedTime(now);
    await first.goto(homeUrl(game.hostToken));
    await expect(first.locator(ROOM_CARD).first()).toBeVisible();
    await expect(first.locator(BUSY)).toHaveCount(0);
    const rooms = await first.locator(ROOM_CARD).count();
    const sections = await first.locator(SECTION).count();
    // The solved room put a Solved section on the shelf: the case this spec exists for.
    expect(sections).toBeGreaterThan(0);
    await first.close();

    // Return visit with GET /games held: the loading shelf stands in that shape.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await context.route(`${harness.apiUrl}/games`, async (route) => {
      await gate;
      await route.continue();
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(now);
    await page.addInitScript(OBSERVER);
    await page.goto(homeUrl(game.hostToken));
    await expect(page.locator(LOADING_CARD)).toHaveCount(rooms);
    await expect(page.locator(`${BUSY} ${SECTION}`)).toHaveCount(sections);
    // Past the bars' fade-in (a finite animation) and any font swap, so only the landing is
    // measured.
    await settle(page);
    const cardsBefore = await boxes(page, LOADING_CARD);
    const sectionsBefore = await boxes(page, SECTION);
    const releasedAt = await page.evaluate(() => performance.now());

    release();
    await expect(page.locator(BUSY)).toHaveCount(0);
    await expect(page.locator(ROOM_CARD)).toHaveCount(rooms);
    await settle(page);

    expect(
      await boxes(page, ROOM_CARD),
      `a room card left its loading card's box at ${width}x${height}`,
    ).toEqual(cardsBefore);
    expect(
      await boxes(page, SECTION),
      `a shelf section left its loading section's box at ${width}x${height}`,
    ).toEqual(sectionsBefore);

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
