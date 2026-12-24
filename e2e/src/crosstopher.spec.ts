// Crosstopher on the web, end to end: the two placements that need no page layout, against the
// real API, the real session service, Testcontainers Postgres and the BUILT web client.
//
//   - the finish wake: on a live finish, the black square beside the last square opens its eyes,
//     once, over the board, and the endgame's handover runs as it does without him (the board
//     never moves); a revisit never wakes him (INV-3);
//   - the reconnect lamp: in a signed-in room the header mark's gold cell goes grey while the room
//     is reconnecting and relights when it is back, never on the first connect;
//   - the milestone glance: crossing half and three quarters of the fill, a black square beside the
//     word just finished glances at it, as its own layer, never the finish wake;
//   - the join blink: another person joining opens the header mark's eyes for a second, never the
//     roster a page arrives to and never a friend's reconnect;
//   - the frame check: on his bench (`?demo=crosstopher`), a pointer sweep never makes a frame of
//     him flash brighter than the rest (the prototype's flash test, in the page).
//
// CROSSY_STILLS=<dir> also writes review stills of both placements there.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";

interface CrossyStore {
  readonly sync: string;
  readonly status: string;
  renderValue(cell: number): string | null;
}
type CrossyWindow = Window & {
  __crossy?: { store: CrossyStore; drop: () => void };
  __wakes?: number;
  __blinks?: number;
  __glances?: number;
  __lampOut?: boolean;
};

/** A 5 by 5 with one black square, bottom left: row 5 is B C D E after it. The numbering stays the
 * harness's (across 1/6/7/8/9, down 1-5). */
const GRID = [..."ABCDEABCDEABCDEABCDE", ".", ..."BCDE"];
const BLOCK = 20;
/** The last square filled: beside the block, so he wakes there and looks right at it. */
const LAST = 21;

const stills = process.env["CROSSY_STILLS"];

let harness: SmokeHarness;
let browser: Browser;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  harness = new SmokeHarness();
  await harness.start();
  browser = await launchBrowser();
  if (stills) mkdirSync(stills, { recursive: true });
});

test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

/** Count every finish wake the page ever mounts, and note any moment the header lamp is out,
 * from the first byte of the page on. */
async function watch(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const w = window as CrossyWindow;
    w.__wakes = 0;
    w.__blinks = 0;
    w.__glances = 0;
    w.__lampOut = false;
    new MutationObserver((records) => {
      for (const r of records)
        r.addedNodes.forEach((n) => {
          if (
            n instanceof Element &&
            (n.matches("[data-testid=finish-wake]") ||
              n.querySelector("[data-testid=finish-wake]"))
          )
            w.__wakes = (w.__wakes ?? 0) + 1;
          if (
            n instanceof Element &&
            (n.matches("[data-testid=mark-eyes]") ||
              n.querySelector("[data-testid=mark-eyes]"))
          )
            w.__blinks = (w.__blinks ?? 0) + 1;
          if (
            n instanceof Element &&
            (n.matches("[data-testid=milestone-wake]") ||
              n.querySelector("[data-testid=milestone-wake]"))
          )
            w.__glances = (w.__glances ?? 0) + 1;
        });
    }).observe(document, { childList: true, subtree: true });
    const look = (): void => {
      if (document.querySelector('svg[data-lamp="out"]')) w.__lampOut = true;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}

async function open(page: Page, room: CreatedGame, token: string) {
  await page.goto(
    `${harness.webUrl}/game/${room.gameId}` +
      `?api=${encodeURIComponent(harness.apiUrl)}` +
      `&token=${encodeURIComponent(token)}`,
  );
  await page.waitForFunction(
    () => (window as CrossyWindow).__crossy?.store.sync === "live",
    null,
    // generous: the replay tests open the room several times over, often on a loaded machine
    { timeout: 60_000 },
  );
}

const read = (page: Page) =>
  page.evaluate(() => {
    const s = (window as CrossyWindow).__crossy?.store;
    return {
      status: s?.status,
      sync: s?.sync,
      cells: s ? Array.from({ length: 25 }, (_, i) => s.renderValue(i)) : [],
    };
  });

/** A square's centre on the page, from the board's frame. */
async function cellCentre(page: Page, cell: number) {
  const r = await page.locator(".board-fit").first().boundingBox();
  if (!r) throw new Error("no board");
  const w = r.width / 5;
  const h = r.height / 5;
  return {
    x: r.x + (cell % 5) * w + w / 2,
    y: r.y + Math.floor(cell / 5) * h + h / 2,
  };
}

/** The board's rect, rounded to a tenth of a pixel. */
const frameOf = (page: Page) =>
  page
    .locator(".board-fit")
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    });

/** Fill the board from this page's keyboard, all but its last square (21, beside the block). */
async function solveAllButTheLast(page: Page): Promise<void> {
  await page.locator("[data-testid=grid]").focus();
  for (let row = 0; row < 4; row++) {
    await page.keyboard.type("ABCDE", { delay: 30 });
    await expect
      .poll(() =>
        read(page).then((v) => v.cells.slice(row * 5, row * 5 + 5).join("")),
      )
      .toBe("ABCDE");
    await page.keyboard.press("Tab");
  }
  const at = await cellCentre(page, 22);
  await page.mouse.click(at.x, at.y);
  await page.keyboard.type("CDE", { delay: 30 });
  await expect
    .poll(() => read(page).then((v) => v.cells.slice(22, 25).join("")))
    .toBe("CDE");
  const last = await cellCentre(page, LAST);
  await page.mouse.click(last.x, last.y);
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The black squares as the solving grid paints them: its cells filled with the block colour. */
const blockBoxes = (page: Page): Promise<Box[]> =>
  page.evaluate(() =>
    Array.from(
      document.querySelectorAll('svg.board rect[fill="var(--cell-block)"]'),
    ).map((r) => {
      const b = r.getBoundingClientRect();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    }),
  );

/** For review stills: a dashed outline over each black square the solving grid painted, left in
 * place (the board never moves) so a still of the wake shows he sits on one. */
const markBlocks = (page: Page, boxes: Box[]): Promise<void> =>
  page.evaluate((list) => {
    for (const b of list) {
      const el = document.createElement("div");
      el.style.cssText = `position:fixed;left:${b.x - 3}px;top:${b.y - 3}px;width:${b.width + 6}px;height:${b.height + 6}px;outline:2px dashed #e5484d;pointer-events:none;z-index:50`;
      document.body.appendChild(el);
    }
  }, boxes);

const centreIn = (box: Box, b: Box): boolean => {
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  return x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height;
};

const wakeLayer = (page: Page) => page.locator("[data-testid=finish-wake]");
const endgame = (page: Page) => page.locator("[data-testid=endgame]");
const playButton = (page: Page) => page.locator(".er-play");
const wakes = (page: Page) =>
  page.evaluate(() => (window as CrossyWindow).__wakes);

/** The black squares as the endgame's board paints them. */
const replayBlockBoxes = (page: Page): Promise<Box[]> =>
  page.evaluate(() =>
    Array.from(
      document.querySelectorAll('svg.eg-board rect[fill="var(--cell-block)"]'),
    ).map((r) => {
      const b = r.getBoundingClientRect();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    }),
  );

/** Wait for the endgame to paint where it stands. The player draws the board (its `data-rest`
 * included) on its own animation frame, so the controls can say Pause a frame or more before the
 * board has left the finish; a board read before that frame is stale. */
const painted = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );

/** Wait for a room opened finished to have its replay. With no solve to hand over, `data-handover`
 * says done from the first frame, while the keystrokes are still being read: a key pressed then does
 * nothing, and the steps are a ring, so every step after it stands one moment off. */
async function replayReady(page: Page): Promise<void> {
  await expect(endgame(page)).toHaveAttribute("data-handover", "done");
  await expect(playButton(page)).toBeVisible();
  await painted(page);
}

/** Press play on the endgame at rest and wait for the replay to come to rest on the finish. */
async function playThrough(page: Page): Promise<void> {
  await expect(playButton(page)).toHaveAttribute(
    "aria-label",
    "Play the solve",
  );
  await playButton(page).click();
  await expect(playButton(page)).toHaveAttribute("aria-label", "Pause");
  await expect(playButton(page)).toHaveAttribute(
    "aria-label",
    "Play the solve",
    { timeout: 90_000 },
  );
}

let finished: CreatedGame;

test("a live finish wakes the square beside the last one, once, and the endgame still hands over with the board standing still", async () => {
  finished = await harness.createGame(GRID);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await watch(context);
  const a = await context.newPage();
  const problems: string[] = [];
  a.on("pageerror", (e) => problems.push(e.message));
  a.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  await open(a, finished, finished.hostToken);
  await solveAllButTheLast(a);
  const solving = await frameOf(a);
  // On the way, the fill crossed half and three quarters: he glanced at a finished word at least
  // once (a second glance inside the first's second is dropped), and never as the finish wake.
  expect(
    await a.evaluate(() => (window as CrossyWindow).__glances),
  ).toBeGreaterThanOrEqual(1);
  await expect(a.locator("[data-testid=milestone-wake]")).toHaveCount(0, {
    timeout: 3_000,
  });
  expect(await a.evaluate(() => (window as CrossyWindow).__wakes)).toBe(0);
  // The board's one black square, as the solving grid paints it.
  const blocks = await blockBoxes(a);
  expect(blocks).toHaveLength(1);
  if (stills) {
    await markBlocks(a, blocks);
    await a.screenshot({ path: `${stills}/wake-1280-light-before.png` });
  }

  await a.keyboard.type("B");
  await expect.poll(() => read(a).then((v) => v.status)).toBe("completed");

  // He wakes on the block beside the last square, laid exactly over its cell, as the tile.
  await expect(wakeLayer(a)).toHaveCount(1, { timeout: 5_000 });
  await expect(wakeLayer(a)).toHaveAttribute("data-block", String(BLOCK));
  await expect(wakeLayer(a)).toHaveAttribute("data-view", "tile");
  await expect(wakeLayer(a)).toHaveAttribute("data-phase", "look", {
    timeout: 5_000,
  });
  const cell = await cellCentre(a, BLOCK);
  const box = await wakeLayer(a).boundingBox();
  expect(box).not.toBeNull();
  // rotated a few degrees, so its box is a hair larger than the cell; its centre is the cell's
  expect(Math.abs(box!.x + box!.width / 2 - cell.x)).toBeLessThan(1.5);
  expect(Math.abs(box!.y + box!.height / 2 - cell.y)).toBeLessThan(1.5);
  // and that cell is the black square the grid painted, not a white one
  expect(centreIn(box!, blocks[0]!)).toBe(true);
  if (stills) await a.screenshot({ path: `${stills}/wake-1280-light.png` });

  // The endgame's handover is untouched: the board's frame is the solve's, through it and after.
  await expect(endgame(a)).toBeVisible();
  expect(await frameOf(a)).toEqual(solving);
  await expect(endgame(a)).toHaveAttribute("data-handover", "done");
  expect(await frameOf(a)).toEqual(solving);

  // He holds about seven seconds, closes his eyes and goes; and the live finish never brings him
  // back.
  await expect(wakeLayer(a)).toHaveCount(0, { timeout: 15_000 });
  await expect(endgame(a)).toHaveAttribute("data-bloom", "gone", {
    timeout: 15_000,
  });
  expect(await frameOf(a)).toEqual(solving);
  await a.waitForTimeout(2_000);
  expect(await a.evaluate(() => (window as CrossyWindow).__wakes)).toBe(1);

  // The replay played through to the finish wakes him again, though he woke live for this game
  // a moment ago: every full watch does.
  await playThrough(a);
  await a.waitForTimeout(2_000);
  expect(await a.evaluate(() => (window as CrossyWindow).__wakes)).toBe(2);
  expect(problems).toEqual([]);
  await context.close();
});

test("INV-3: a revisit to the finished room never wakes him", async () => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await watch(context);
  const a = await context.newPage();
  await open(a, finished, finished.hostToken);
  await expect(endgame(a)).toBeVisible();
  await a.waitForTimeout(5_000);
  expect(await a.evaluate(() => (window as CrossyWindow).__wakes)).toBe(0);
  await context.close();
});

test("the replay: a watch through to the finish wakes him once inside the painted black square, and so does every watch after it", async () => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await watch(context);
  const a = await context.newPage();
  const problems: string[] = [];
  a.on("pageerror", (e) => problems.push(e.message));
  await open(a, finished, finished.hostToken);
  await replayReady(a);
  const rest = await frameOf(a);
  const blocks = await replayBlockBoxes(a);
  expect(blocks).toHaveLength(1);

  await playButton(a).click();
  await expect(playButton(a)).toHaveAttribute("aria-label", "Pause");
  // Asleep through the play; he wakes when the last square lands.
  await expect(wakeLayer(a)).toHaveCount(1, { timeout: 90_000 });
  await expect(wakeLayer(a)).toHaveAttribute("data-block", String(BLOCK));
  await expect(wakeLayer(a)).toHaveAttribute("data-phase", "look", {
    timeout: 5_000,
  });
  const box = await wakeLayer(a).boundingBox();
  expect(box).not.toBeNull();
  const cell = await cellCentre(a, BLOCK);
  expect(Math.abs(box!.x + box!.width / 2 - cell.x)).toBeLessThan(1.5);
  expect(Math.abs(box!.y + box!.height / 2 - cell.y)).toBeLessThan(1.5);
  expect(centreIn(box!, blocks[0]!)).toBe(true);
  // Drawn, not only placed: the layer shows, and he has lifted into it as the tile.
  await expect(wakeLayer(a)).toHaveAttribute("data-view", "tile");
  await expect
    .poll(() =>
      wakeLayer(a).evaluate((el) => {
        const him = el.children[1] as HTMLElement | undefined;
        return [
          getComputedStyle(el).visibility,
          him ? getComputedStyle(him).opacity : null,
          el.querySelectorAll("canvas").length > 0,
        ];
      }),
    )
    .toEqual(["visible", "1", true]);
  // A layer over the board: the board never moves.
  expect(await frameOf(a)).toEqual(rest);
  await expect(wakeLayer(a)).toHaveCount(0, { timeout: 15_000 });
  await expect(playButton(a)).toHaveAttribute("aria-label", "Play the solve", {
    timeout: 60_000,
  });
  await a.waitForTimeout(1_000);
  expect(await wakes(a)).toBe(1);
  expect(await frameOf(a)).toEqual(rest);

  // Played through again on this page, he wakes again.
  await playThrough(a);
  await a.waitForTimeout(1_000);
  expect(await wakes(a)).toBe(2);

  // The same game again on this device, in a later visit: he wakes there too.
  const b = await context.newPage();
  await open(b, finished, finished.hostToken);
  await replayReady(b);
  await playThrough(b);
  await b.waitForTimeout(2_000);
  expect(await wakes(b)).toBe(1);
  expect(problems).toEqual([]);
  await context.close();
});

test("the replay: stepping onto the finish never wakes him, by key or by button; a play through afterwards does", async () => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await watch(context);
  const a = await context.newPage();
  await open(a, finished, finished.hostToken);
  await replayReady(a);
  await a.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  // Keys land at once; the buttons glide. Back a moment and onto the finish, twice each way.
  for (let i = 0; i < 2; i++) {
    await a.keyboard.press("ArrowLeft");
    await a.waitForTimeout(150);
    await a.keyboard.press("ArrowRight");
    await a.waitForTimeout(150);
  }
  const previous = a.getByRole("button", { name: "Previous moment" });
  const next = a.getByRole("button", { name: "Next moment" });
  for (let i = 0; i < 2; i++) {
    await previous.click();
    await a.waitForTimeout(600);
    await next.click();
    await a.waitForTimeout(600);
  }
  // Back on the finish, so play starts from the top.
  const atFinish = a.locator(".eg-board[data-rest]");
  await painted(a);
  await expect(atFinish).toHaveCount(1);
  // During play too: a step during play lands on the next moment, never by playing.
  await playButton(a).click();
  await expect(playButton(a)).toHaveAttribute("aria-label", "Pause");
  // The board has left the finish: until a step, this is play.
  await painted(a);
  await expect(atFinish).toHaveCount(0);
  // The steps are a ring through the finish: step until it stands there. The first step ends
  // the play, so from then on the finish can only be stepped onto.
  for (let i = 0; i < 8 && (await atFinish.count()) === 0; i++) {
    await a.keyboard.press("ArrowRight");
    await expect(playButton(a)).toHaveAttribute("aria-label", "Play the solve");
    await painted(a);
  }
  await expect(atFinish).toHaveCount(1);
  await a.waitForTimeout(3_000);
  expect(await wakes(a)).toBe(0);

  // None of that was a watch through to the finish; a play through is.
  await playThrough(a);
  await a.waitForTimeout(1_000);
  expect(await wakes(a)).toBe(1);
  await context.close();
});

test("stills for review: the replay's wake on a phone and a desk, light and dark", async () => {
  test.skip(!stills, "set CROSSY_STILLS=<dir> to write review stills");
  test.setTimeout(400_000);
  const sizes = [
    { name: "1280", width: 1280, height: 800, phone: false },
    { name: "390", width: 390, height: 844, phone: true },
  ];
  for (const s of sizes) {
    for (const scheme of ["light", "dark"] as const) {
      const context = await browser.newContext({
        viewport: { width: s.width, height: s.height },
        isMobile: s.phone,
        hasTouch: s.phone,
        colorScheme: scheme,
        deviceScaleFactor: 2,
      });
      const a = await context.newPage();
      await open(a, finished, finished.hostToken);
      await replayReady(a);
      const blocks = await replayBlockBoxes(a);
      expect(blocks).toHaveLength(1);
      await a.screenshot({
        path: `${stills}/replay-wake-${s.name}-${scheme}-rest.png`,
      });
      await playButton(a).click();
      await expect(wakeLayer(a)).toHaveAttribute("data-phase", "look", {
        timeout: 90_000,
      });
      // He looks for about seven seconds, but on a loaded machine a full-page shot can miss it:
      // the board's own box goes first, then the page, each logged with the phase after it.
      const board = await a.locator(".board-fit").first().boundingBox();
      const pad = 24;
      const clip = {
        x: Math.max(0, board!.x - pad),
        y: Math.max(0, board!.y - pad),
        width: board!.width + 2 * pad,
        height: board!.height + 2 * pad,
      };
      await a.screenshot({
        path: `${stills}/replay-wake-${s.name}-${scheme}-board.png`,
        clip,
      });
      const phase = () =>
        wakeLayer(a)
          .getAttribute("data-phase", { timeout: 500 })
          .catch(() => "gone");
      console.log(`still ${s.name}-${scheme} board: then ${await phase()}`);
      await a.screenshot({
        path: `${stills}/replay-wake-${s.name}-${scheme}.png`,
      });
      console.log(`still ${s.name}-${scheme} page: then ${await phase()}`);
      await context.close();
    }
  }
});

test("a forced reconnect greys the header mark's gold and relights it when the room is back; the first connect never does", async () => {
  const room = await harness.createGame(GRID);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await watch(context);
  const a = await context.newPage();
  await open(a, room, room.hostToken);
  const mark = a.locator("svg[data-lamp]:visible").first();
  await expect(mark).toHaveAttribute("data-lamp", "lit");
  expect(await a.evaluate(() => (window as CrossyWindow).__lampOut)).toBe(
    false,
  );
  const gold = mark.locator(".crossy-lamp");
  const lit = await gold.evaluate((el) => getComputedStyle(el).fill);

  // Offline, then drop the socket: every reconnect fails until the network is back.
  await context.setOffline(true);
  await a.evaluate(() => (window as CrossyWindow).__crossy?.drop());
  await expect(mark).toHaveAttribute("data-lamp", "out", { timeout: 10_000 });
  await expect
    .poll(() => gold.evaluate((el) => getComputedStyle(el).fill))
    .not.toBe(lit);
  if (stills) {
    await a.waitForTimeout(700);
    await a.screenshot({ path: `${stills}/lamp-out-1280-light.png` });
    await a.screenshot({
      path: `${stills}/lamp-out-1280-light-mark.png`,
      clip: { x: 0, y: 0, width: 360, height: 120 },
    });
  }

  await context.setOffline(false);
  await a.waitForFunction(
    () => (window as CrossyWindow).__crossy?.store.sync === "live",
    null,
    { timeout: 45_000 },
  );
  await expect(mark).toHaveAttribute("data-lamp", "lit");
  await expect
    .poll(() => gold.evaluate((el) => getComputedStyle(el).fill))
    .toBe(lit);
  await context.close();
});

test("a friend joining blinks the header mark once; the roster you arrive to and a friend's reconnect never do", async () => {
  const room = await harness.createGame(GRID);
  const third = await harness.joinGame(room);
  const contexts: BrowserContext[] = [];
  const page = async (token: string, watched = false): Promise<Page> => {
    const c = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    contexts.push(c);
    if (watched) await watch(c);
    const p = await c.newPage();
    await open(p, room, token);
    return p;
  };
  const blinks = (p: Page) =>
    p.evaluate(() => (window as CrossyWindow).__blinks);

  // B is already in the room when A arrives: the roster A arrives to blinks nothing.
  await page(room.bToken);
  const a = await page(room.hostToken, true);
  await expect(a.locator("svg[data-lamp]:visible").first()).toBeVisible();
  await a.waitForTimeout(2_000);
  expect(await blinks(a)).toBe(0);

  // C joins: A's mark opens his eyes, once, and closes them within about a second.
  const c = await page(third);
  await expect.poll(() => blinks(a), { timeout: 10_000 }).toBe(1);
  await expect(a.locator("[data-testid=mark-eyes]")).toHaveCount(0, {
    timeout: 3_000,
  });
  await a.waitForTimeout(3_000);
  expect(await blinks(a)).toBe(1);

  // C reloads: a drop and a return a moment later is a reconnect, not a join.
  await c.reload();
  await c.waitForFunction(
    () => (window as CrossyWindow).__crossy?.store.sync === "live",
    null,
    { timeout: 60_000 },
  );
  await a.waitForTimeout(3_000);
  expect(await blinks(a)).toBe(1);
  for (const ctx of contexts) await ctx.close();
});

test("frame check: a pointer sweep over him never flashes a frame brighter than the rest", async () => {
  test.setTimeout(240_000);
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      colorScheme: scheme,
    });
    const p = await context.newPage();
    const problems: string[] = [];
    p.on("pageerror", (e) => problems.push(e.message));
    await p.goto(`${harness.webUrl}/?demo=crosstopher`);
    const stub = p.locator("[data-crosstopher=stub]");
    await expect(stub).toBeVisible();
    // wait for his plate and body to be decoded and drawn
    await p.waitForFunction(() => {
      const img = document.querySelector<HTMLImageElement>(
        "[data-crosstopher=stub] img",
      );
      return !!img && img.complete && img.naturalWidth > 0;
    });
    await p.waitForTimeout(500);

    // Sample what is on screen in the stub each frame: the plate as object-fit places it, then
    // the canvas that holds him and his eyes, composited and averaged.
    await p.evaluate(() => {
      const root = document.querySelector("[data-crosstopher=stub]")!;
      const plate = root.querySelector("img")!;
      const cv = root.querySelector("canvas")!;
      const off = document.createElement("canvas");
      off.width = 96;
      off.height = 75;
      const ctx = off.getContext("2d", { willReadFrequently: true })!;
      const cover = document.createElement("canvas");
      cover.width = 40;
      cover.height = 31;
      const cc = cover.getContext("2d", { willReadFrequently: true })!;
      const out: { luma: number[]; him: number[] } = { luma: [], him: [] };
      (window as unknown as { __frames: typeof out }).__frames = out;
      const aspect = plate.naturalWidth / plate.naturalHeight;
      const tick = (): void => {
        const W = off.width;
        const H = off.height;
        const pw = Math.max(W, H * aspect);
        const ph = pw / aspect;
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(plate, (W - pw) * 0.12, (H - ph) * 0.5, pw, ph);
        ctx.drawImage(cv, 0, 0, W, H);
        const d = ctx.getImageData(0, 0, W, H).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4)
          sum += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
        out.luma.push(sum / (W * H));
        // how much of him is drawn: the canvas's own coverage
        cc.clearRect(0, 0, 40, 31);
        cc.drawImage(cv, 0, 0, 40, 31);
        const a = cc.getImageData(0, 0, 40, 31).data;
        let alpha = 0;
        for (let i = 3; i < a.length; i += 4) alpha += a[i]!;
        out.him.push(alpha / (40 * 31 * 255));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    // slow arcs, then left-right jumps reversing every few frames, then corner to corner
    for (let i = 0; i < 160; i++) {
      const t = (i / 160) * Math.PI * 6;
      await p.mouse.move(
        640 + 560 * Math.cos(t),
        450 + 380 * Math.sin(t * 1.3),
      );
      await p.waitForTimeout(12);
    }
    for (let i = 0; i < 80; i++) {
      await p.mouse.move(i % 2 ? 60 : 1220, 120 + ((i * 37) % 660));
      await p.waitForTimeout(30 + (i % 5) * 20);
    }
    for (let i = 0; i < 60; i++) {
      await p.mouse.move(300 + (i % 3) * 300, i % 2 ? 150 : 800);
      await p.waitForTimeout(16);
    }
    await p.waitForTimeout(1_500);

    const f = await p.evaluate(
      () =>
        (window as unknown as { __frames: { luma: number[]; him: number[] } })
          .__frames,
    );
    expect(f.luma.length, scheme).toBeGreaterThan(100);
    const sorted = [...f.luma].sort((x, y) => x - y);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    // No frame brighter than the median by more than the prototype's threshold (12 of 255),
    // and he is never missing from a frame (his layer never drops out from under his eyes).
    expect(Math.max(...f.luma) - median, scheme).toBeLessThan(12);
    const himMedian = [...f.him].sort((x, y) => x - y)[
      Math.floor(f.him.length / 2)
    ]!;
    expect(Math.min(...f.him), scheme).toBeGreaterThan(himMedian * 0.9);
    expect(problems).toEqual([]);
    await context.close();
  }
});

test("stills for review: the finish wake on a phone and a desk, light and dark, and the lamp in dark", async () => {
  test.skip(!stills, "set CROSSY_STILLS=<dir> to write review stills");
  const sizes = [
    { name: "1280", width: 1280, height: 800, phone: false },
    { name: "390", width: 390, height: 844, phone: true },
  ];
  for (const s of sizes) {
    for (const scheme of ["light", "dark"] as const) {
      if (s.name === "1280" && scheme === "light") continue; // shot above
      const room = await harness.createGame(GRID);
      // B solves from a desk; A watches the finish live, on the size under review.
      const bc = await browser.newContext({
        viewport: { width: 1280, height: 800 },
      });
      const b = await bc.newPage();
      const ac = await browser.newContext({
        viewport: { width: s.width, height: s.height },
        isMobile: s.phone,
        hasTouch: s.phone,
        colorScheme: scheme,
        deviceScaleFactor: 2,
      });
      const a = await ac.newPage();
      await open(a, room, room.hostToken);
      await open(b, room, room.bToken);
      await solveAllButTheLast(b);
      const blocks = await blockBoxes(a);
      expect(blocks).toHaveLength(1);
      await markBlocks(a, blocks);
      await a.screenshot({
        path: `${stills}/wake-${s.name}-${scheme}-before.png`,
      });
      await b.keyboard.type("B");
      await expect(wakeLayer(a)).toHaveAttribute("data-phase", "look", {
        timeout: 10_000,
      });
      const box = await wakeLayer(a).boundingBox();
      expect(centreIn(box!, blocks[0]!)).toBe(true);
      await a.waitForTimeout(500);
      await a.screenshot({ path: `${stills}/wake-${s.name}-${scheme}.png` });
      await ac.close();
      await bc.close();
    }
  }
  const room = await harness.createGame(GRID);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: "dark",
    deviceScaleFactor: 2,
  });
  const a = await context.newPage();
  await open(a, room, room.hostToken);
  await context.setOffline(true);
  await a.evaluate(() => (window as CrossyWindow).__crossy?.drop());
  await expect(a.locator("svg[data-lamp]:visible").first()).toHaveAttribute(
    "data-lamp",
    "out",
    { timeout: 10_000 },
  );
  await a.waitForTimeout(700);
  await a.screenshot({ path: `${stills}/lamp-out-1280-dark.png` });
  await a.screenshot({
    path: `${stills}/lamp-out-1280-dark-mark.png`,
    clip: { x: 0, y: 0, width: 360, height: 120 },
  });
  await context.setOffline(false);
  await context.close();
});
