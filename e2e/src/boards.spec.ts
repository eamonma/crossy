// A puzzle whose maker dressed its board (PROTOCOL.md section 12, "A strip of boards"), with a real API and a real
// session. Two people solve over the first board's drawing. Nothing tells them that there is more. After the last
// letter both see the strip once, with nothing fetched but the answer that says there is one, and it goes as the
// finish brings everybody's colors. Whoever comes later can ask to see it. It can be skipped, a slow line costs one
// answer and no more, with less motion the last board is laid over the first, Plain grid shows none of it, the
// room's TV plays it whole, and a game that was given up never tells.
//
// The puzzles and the strips are the lab's (apps/web/src/demo/boardsFixture.ts).
// CROSSY_STILLS=<dir> also writes a still of each moment.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { lengthOf, readStrip, timed } from "@crossy/boards";
import { GRIDS, LOOKS } from "../../apps/web/src/demo/boardsFixture";
import type { Look } from "../../apps/web/src/demo/boardsFixture";
import { launchBrowser } from "./browser";
import { midway, skipped } from "./endingClock";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";
import { beenBefore, openRoom } from "./room";
import { frames, pauseFor, PINNED, staysAt } from "./settle";
import { openTv, showOnTv, tvRoot } from "./tv";

const stills = process.env["CROSSY_STILLS"];
const SIZES = {
  desk: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  phone: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  },
  tv: { viewport: { width: 1920, height: 1080 } },
} satisfies Record<string, BrowserContextOptions>;

const GRID = GRIDS[15];
const OPEN = GRID.letters.flatMap((one, cell) => (one === "#" ? [] : [cell]));
const LAST = OPEN.at(-1)!;

let harness: SmokeHarness;
let browser: Browser;
test.beforeAll(async () => {
  test.setTimeout(300_000);
  harness = new SmokeHarness();
  await harness.start();
  browser = await launchBrowser(["--disable-audio-output"]);
  if (stills) mkdirSync(stills, { recursive: true });
});
test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

type Strip = ReturnType<(typeof LOOKS)[Look]>;
const lasts = (strip: Strip): number =>
  lengthOf(readStrip(JSON.parse(JSON.stringify(timed(strip))))!);

async function room(strip: Strip): Promise<CreatedGame> {
  const game = await harness.createGame(GRID);
  await harness.name(game.hostToken, "Ada");
  await harness.name(game.bToken, "Bo");
  await harness.dress(game.gameId, strip);
  return game;
}

interface Seat {
  readonly page: Page;
  /** What it asked of the room about an ending, by address. */
  readonly asked: string[];
}
async function sit(
  game: CreatedGame,
  token: string,
  {
    size = "desk",
    manual = false,
    dark = false,
    reduced = false,
    plain = false,
    slow = 0,
  }: {
    size?: keyof typeof SIZES;
    manual?: boolean;
    dark?: boolean;
    reduced?: boolean;
    plain?: boolean;
    /** How long each answer about the ending takes. */
    slow?: number;
  } = {},
): Promise<Seat> {
  const context = await browser.newContext({
    ...PINNED,
    ...SIZES[size],
    colorScheme: dark ? "dark" : "light",
    ...(reduced && { reducedMotion: "reduce" as const }),
  });
  const page = await context.newPage();
  if (manual) await page.clock.install();
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/\/(ending|pictures\/.+)$/.test(pathname)) asked.push(pathname);
  });
  if (slow > 0)
    await page.route("**/ending", async (route) => {
      await pauseFor(slow, "a slow line");
      await route.continue();
    });
  if (plain)
    await page.addInitScript(() =>
      localStorage.setItem("crossy:plain-grid", "1"),
    );
  await beenBefore(page, game.gameId);
  await openRoom(page, harness, game.gameId, token);
  return { page, asked };
}
const leave = (...seats: readonly Seat[]) =>
  Promise.all(seats.map(({ page }) => page.context().close()));

const write = (page: Page, cells: readonly number[]): Promise<void> =>
  page.evaluate(
    (all) => {
      for (const [cell, letter] of all)
        window.__crossy!.store.placeLetter(cell, letter);
    },
    cells.map((cell) => [cell, GRID.letters[cell]!] as const),
  );
const hasAll = (page: Page, cells: readonly number[]): Promise<void> =>
  page
    .waitForFunction(
      (all) =>
        all.every((cell) => window.__crossy!.store.renderValue(cell) !== null),
      cells,
    )
    .then(() => undefined);
const almost = (page: Page): Promise<void> => write(page, OPEN.slice(0, -1));
const lastLetter = (page: Page): Promise<void> => write(page, [LAST]);

const drawn = (page: Page) => page.locator("canvas[data-drawn]");
const finished = (page: Page) => page.locator("[data-testid=endgame]");
const playing = (page: Page) => page.locator('.ending[data-layer="playing"]');
const any = (page: Page) => page.locator(".ending");
const skip = (page: Page) => page.getByRole("button", { name: "Skip ending" });
const rests = async (page: Page): Promise<void> => {
  await expect(finished(page)).toHaveAttribute("data-handover", "done");
  await expect(page.locator(".tr-stage")).toHaveCount(0, { timeout: 60_000 });
  await expect(any(page)).toHaveCount(0);
};
const pressReplay = async (page: Page): Promise<void> => {
  await page.locator("[data-part=room-name]").click();
  await page.getByRole("button", { name: "Replay ending" }).click();
  await expect(playing(page)).toBeVisible();
};
/** As somebody who was there, whose finished board is the replay's. */
const askAgain = async (page: Page): Promise<void> => {
  await pressReplay(page);
  await expect(page.locator(".er-board > .ending")).toBeVisible();
};
const still = async (page: Page, name: string): Promise<void> => {
  if (stills) await page.screenshot({ path: `${stills}/${name}.png` });
};
/** What the strip says on its last board, in the order it is spoken. */
const said = (page: Page) => page.locator("[data-ending-words]");

const ROOMS = [
  { look: "current", size: "phone", dark: false, words: "" },
  {
    look: "windowBox",
    size: "desk",
    dark: true,
    words: "The flowers are open A bee",
  },
  {
    look: "lanterns",
    size: "phone",
    dark: true,
    words:
      "A paper lantern in every black square An evening sky The lanterns are lit LANTERNS",
  },
  {
    look: "lanterns",
    size: "desk",
    dark: false,
    words:
      "A paper lantern in every black square An evening sky The lanterns are lit LANTERNS",
  },
] as const;
for (const { look, size, dark, words } of ROOMS)
  test(`INV-6: both people solve over ${look} with no sign of more, see it end once and then everybody's colors, and it can be seen again: a ${size} by ${dark ? "night" : "day"}`, async () => {
    const strip = LOOKS[look](GRID);
    const ms = lasts(strip);
    const game = await room(strip);
    const name = `${look}-${size}-${dark ? "night" : "day"}`;
    const ada = await sit(game, game.hostToken, { size, dark });
    const bo = await sit(game, game.bToken, { size, dark });
    await expect(drawn(ada.page)).toHaveCount(1);
    await still(ada.page, `${name}-0-empty`);
    await write(ada.page, OPEN.slice(0, 90));
    await hasAll(bo.page, OPEN.slice(0, 90));
    await still(bo.page, `${name}-1-half`);
    await almost(ada.page);
    await hasAll(bo.page, OPEN.slice(0, -1));
    // Neither has asked for anything, and nothing on the page says that there is more to come.
    expect([...ada.asked, ...bo.asked]).toEqual([]);
    expect(await ada.page.content()).not.toMatch(/ending-|data-layer/);

    await lastLetter(bo.page);
    await Promise.all([
      expect(playing(ada.page)).toBeVisible(),
      expect(playing(bo.page)).toBeVisible(),
    ]);
    await expect(finished(ada.page)).toHaveAttribute("data-handover", "solve");
    await skip(ada.page).click({ trial: true });
    if (words !== "") await expect(said(ada.page)).toHaveText(words);
    for (const part of [0.15, 0.4, 0.65, 0.95]) {
      await pauseFor(ms * (part === 0.15 ? 0.15 : 0.25), "the next moment");
      await still(ada.page, `${name}-2-at-${part * 100}`);
    }
    await expect(playing(ada.page)).toHaveCount(0, { timeout: ms });
    await pauseFor(500, "the colors half way, for a still");
    await still(ada.page, `${name}-3-colors-come`);
    await rests(ada.page);
    await staysAt(() => any(ada.page).count(), 0, 1000);
    await expect(drawn(ada.page)).toHaveCount(0);
    // One answer, and no picture after it.
    expect(ada.asked).toEqual([`/games/${game.gameId}/ending`]);
    await still(ada.page, `${name}-4-rests`);
    await leave(ada, bo);

    const cy = await sit(game, await harness.joinGame(game), { size, dark });
    await rests(cy.page);
    await staysAt(() => any(cy.page).count(), 0, 1000);
    await pressReplay(cy.page);
    await skip(cy.page).click({ trial: true });
    await pauseFor(ms * 0.5, "the replay, for a still");
    await still(cy.page, `${name}-5-replay`);
    await expect(playing(cy.page)).toHaveCount(0, { timeout: ms });
    await rests(cy.page);
    await leave(cy);
  });

/** A dark ship that goes over the letters for 3 seconds, a square in 200 ms. */
const SHIP: Strip = {
  things: [
    {
      id: "ship",
      drawing: {
        box: [0, 0, 1500, 1500],
        paths: ["M0 0 L320 0 L260 150 L60 150 Z M140 0 L140 -240 L270 -40 Z"],
        marks: [{ path: 0, x: [-400, 1600], y: 760 }],
      },
    },
  ],
  boards: [
    {},
    {
      ms: 3000,
      hold: 200,
      things: {
        ship: {
          shown: 1,
          state: 1,
          frame: { x: 0, y: 0, w: 15, h: 15 },
          colors: { day: ["#1b2a4a"], night: ["#f2e6c8"] },
          when: [0, 0],
          moves: [0, 1],
        },
      },
    },
  ],
};
for (const [over, file, strip] of [
  ["a dark ship that crosses them", "ship", SHIP],
  ["the flood", "flood", LOOKS.current(GRID)],
  ["an evening sky", "sky", LOOKS.lanterns(GRID)],
] as const)
  for (const dark of [false, true])
    test(`every letter has 4.5 to 1 at every moment, over ${over}: by ${dark ? "night" : "day"}`, async () => {
      const game = await room(strip);
      const ada = await sit(game, game.hostToken, { dark });
      await almost(ada.page);
      await ada.page.evaluate(
        ({ cols, rows, open }) => {
          const linear = (v: number): number =>
            v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
          const light = (d: ArrayLike<number>, i: number): number =>
            0.2126 * linear(d[i]!) +
            0.7152 * linear(d[i + 1]!) +
            0.0722 * linear(d[i + 2]!);
          const worst: [cell: number, contrast: number, ms: number][] = [];
          const veils: number[] = [];
          Object.assign(window, { worst, veils });
          const small = document.createElement("canvas");
          small.width = cols * 12;
          small.height = rows * 12;
          const paint = small.getContext("2d", { willReadFrequently: true })!;
          const began = performance.now();
          const look = (): void => {
            const board = document.querySelector(
              '.ending[data-layer="playing"] .ending-strip',
            );
            if (board !== null) {
              const svg = board.querySelector<SVGElement>("svg.board")!;
              const sheet = board.querySelector("canvas")!;
              paint.fillStyle =
                getComputedStyle(svg).getPropertyValue("--letter");
              paint.fillRect(0, 0, 1, 1);
              const ink = light(paint.getImageData(0, 0, 1, 1).data, 0);
              paint.drawImage(sheet, 0, 0, small.width, small.height);
              const { data } = paint.getImageData(
                0,
                0,
                small.width,
                small.height,
              );
              for (const cell of open) {
                const letter = svg.querySelector<SVGElement>(
                  `[data-letters="${cell}"]`,
                );
                // One that has left, shines or stands in the dark is no longer there to be read.
                if (letter === null || letter.style.visibility === "hidden")
                  continue;
                if (svg.style.opacity !== "") continue;
                const [x, y] = [
                  (cell % cols) * 12,
                  Math.floor(cell / cols) * 12,
                ];
                const under: number[] = [];
                for (let v = 3; v < 11; v += 1)
                  for (let u = 2; u < 10; u += 1) {
                    const at = light(data, ((y + v) * small.width + x + u) * 4);
                    under.push(
                      (Math.max(at, ink) + 0.05) / (Math.min(at, ink) + 0.05),
                    );
                  }
                // But for a speck: one point in twenty.
                const of = under.sort((a, b) => a - b)[3]!;
                if (of < 4.45)
                  worst.push([cell, of, performance.now() - began]);
              }
            }
            requestAnimationFrame(look);
          };
          look();
        },
        { cols: GRID.cols, rows: GRID.rows, open: OPEN },
      );
      await lastLetter(ada.page);
      await expect(playing(ada.page)).toBeVisible();
      await pauseFor(lasts(strip) * 0.5, "the middle, for a still");
      await still(ada.page, `contrast-${file}-${dark ? "night" : "day"}`);
      await expect(playing(ada.page)).toHaveCount(0, {
        timeout: lasts(strip) + 2000,
      });
      expect(
        await ada.page.evaluate(() =>
          (window as unknown as { worst: unknown[] }).worst.slice(0, 5),
        ),
      ).toEqual([]);
      await leave(ada);
    });

test("skipped in the middle the colors come at once, and a board that had stepped back is at its place", async () => {
  const strip = LOOKS.windowBox(GRID);
  const game = await room(strip);
  const ada = await sit(game, game.hostToken, { size: "phone", manual: true });
  const box = () =>
    ada.page.locator("[data-place=board]").first().boundingBox();
  await almost(ada.page);
  const before = await box();
  await midway(ada.page, () => lastLetter(ada.page), 1600);
  await expect(playing(ada.page)).toBeVisible();
  await playing(ada.page)
    .locator(".ending-strip")
    .evaluate(async (strip) => {
      await Promise.all(strip.getAnimations().map((move) => move.finished));
    });
  await skip(ada.page).click();
  await skipped(ada.page);
  await expect(skip(ada.page)).toHaveCount(0);
  expect(await box()).toEqual(before);
  await still(ada.page, "skipped");
  await rests(ada.page);
  await leave(ada);
});

test("what passes the grid moves nothing on the page, on a desk or a phone", async () => {
  const game = await room(LOOKS.windowBox(GRID));
  const all = [
    await sit(game, game.hostToken, { size: "phone" }),
    await sit(game, game.bToken, { size: "desk" }),
  ];
  await almost(all[0]!.page);
  await hasAll(all[1]!.page, OPEN.slice(0, -1));
  /** How much wider what is in the page and in its frame is than they are. */
  const wide = (page: Page) =>
    page.evaluate(() =>
      [document.documentElement, document.querySelector(".solve-frame")!].map(
        (one) => one.scrollWidth - one.clientWidth,
      ),
    );
  const before = await Promise.all(all.map(({ page }) => wide(page)));
  await lastLetter(all[0]!.page);
  for (const [i, { page }] of all.entries()) {
    await expect(playing(page)).toBeVisible();
    await pauseFor(700, "until it has stepped back");
    expect(await wide(page)).toEqual(before[i]);
    // All of it is in sight: the highest flower and the last row.
    const sheet = (await page
      .locator('.ending[data-layer="playing"] canvas')
      .first()
      .boundingBox())!;
    expect(sheet.y).toBeGreaterThanOrEqual(0);
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(
      page.viewportSize()!.height,
    );
  }
  await leave(...all);
});

test("a slow line costs one answer: it plays as soon as that comes, and one that is too late holds nothing up", async () => {
  /** From the page's hearing of the last letter to the first moment of the strip. */
  const waits = async (slow: number): Promise<number | null> => {
    const game = await room(LOOKS.current(GRID));
    const ada = await sit(game, game.hostToken, { slow });
    await almost(ada.page);
    const waited = ada.page.evaluate(
      () =>
        new Promise<number | null>((done) => {
          let landed = 0;
          const look = (): void => {
            const now = performance.now();
            if (document.querySelector("[data-testid=endgame]")) landed ||= now;
            if (document.querySelector('.ending[data-layer="playing"]'))
              return done(now - landed);
            if (landed > 0 && now - landed > 2500) return done(null);
            requestAnimationFrame(look);
          };
          look();
        }),
    );
    await lastLetter(ada.page);
    const ms = await waited;
    if (ms === null) {
      await rests(ada.page);
      await askAgain(ada.page);
    }
    await leave(ada);
    return ms;
  };
  const said = [await waits(0), await waits(900), await waits(1900)];
  test.info().annotations.push({
    type: "from the last letter to the strip, in ms",
    description: said.join(", "),
  });
  expect(said[0]!).toBeLessThan(900);
  expect(said[1]!).toBeGreaterThan(850);
  expect(said[1]!).toBeLessThan(1400);
  expect(said[2]).toBeNull();
});

test("with less motion the last board is laid over the first, holds and goes, and nothing moves", async () => {
  const game = await room(LOOKS.windowBox(GRID));
  const ada = await sit(game, game.hostToken, { reduced: true });
  await almost(ada.page);
  await lastLetter(ada.page);
  await expect(playing(ada.page)).toBeVisible();
  /** What is painted, and where the board stands. */
  const look = () =>
    ada.page.evaluate(() => {
      const board = document.querySelector<HTMLElement>(
        ".ending .ending-strip",
      )!;
      const sheet = board.querySelector("canvas")!;
      return [sheet.toDataURL(), getComputedStyle(board).transform];
    });
  // All of the last board: the flowers over the grid too, and the bee where it rests.
  const over = await ada.page.evaluate(() => {
    const sheet = document.querySelector<HTMLCanvasElement>(
      ".ending .ending-strip canvas",
    )!;
    const { data } = sheet
      .getContext("2d")!
      .getImageData(0, 0, sheet.width, Math.floor(sheet.height * 0.25));
    return data.filter((v, i) => i % 4 === 3 && v > 250).length / data.length;
  });
  expect(over).toBeGreaterThan(0.04);
  const before = await look();
  await pauseFor(900, "the fade and a moment more");
  expect(await look()).toEqual(before);
  await expect(skip(ada.page)).toBeVisible();
  await still(ada.page, "less-motion");
  await rests(ada.page);
  await leave(ada);
});

test("with Plain grid there is no drawing and no ending, and the switch brings both back", async () => {
  const game = await room(LOOKS.current(GRID));
  const ada = await sit(game, game.hostToken, { plain: true });
  await expect(ada.page.locator("svg.board").first()).toBeVisible();
  await expect(drawn(ada.page)).toHaveCount(0);
  // Whoever cannot see a drawing loses nothing by leaving it out.
  await almost(ada.page);
  await lastLetter(ada.page);
  await expect(finished(ada.page)).toHaveAttribute("data-handover", "done");
  await staysAt(() => any(ada.page).count(), 0, 1500);
  await rests(ada.page);
  await ada.page.locator("[data-part=self]").click();
  await ada.page.getByRole("switch", { name: "Plain grid" }).click();
  await ada.page.keyboard.press("Escape");
  await askAgain(ada.page);
  await leave(ada);
});

test("the room's TV draws the first board, plays the strip whole with no way out of it, and then the finish", async () => {
  const strip = LOOKS.windowBox(GRID);
  const game = await room(strip);
  const ada = await sit(game, game.hostToken, { size: "phone" });
  const context = await browser.newContext({
    ...PINNED,
    ...SIZES.tv,
    colorScheme: "dark",
  });
  const tv = await context.newPage();
  await showOnTv(ada.page, await openTv(tv, harness));
  await almost(ada.page);
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "solving");
  await expect(drawn(tv)).toHaveCount(1);
  await still(tv, "tv-0-solving");
  await lastLetter(ada.page);
  await expect(playing(tv)).toBeVisible();
  await expect(skip(tv)).toHaveCount(0);
  await expect(playing(ada.page)).toBeVisible();
  await ada.page.keyboard.press("Escape");
  await pauseFor(lasts(strip) * 0.6, "the middle, for a still");
  await still(tv, "tv-1-midway");
  await tv.keyboard.press("Escape");
  await expect(playing(tv)).toBeVisible();
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "finish");
  // The last board goes from where the finished board stands now.
  await expect(tv.locator('.ending[data-layer="going"]')).toHaveCount(1);
  await pauseFor(500, "the colors half way, for a still");
  await still(tv, "tv-2-colors-come");
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "rest", {
    timeout: 60_000,
  });
  await expect(any(tv)).toHaveCount(0);
  await still(tv, "tv-3-rests");
  await context.close();
  await leave(ada);
});

test("INV-6: a game that was given up shows its first board, and never says that there was more", async () => {
  const game = await room(LOOKS.lanterns(GRID));
  await harness.giveUp(game.gameId);
  const ada = await sit(game, game.hostToken);
  await frames(ada.page, 30);
  await staysAt(() => any(ada.page).count(), 0, 1000);
  await ada.page.locator("[data-part=room-name]").click();
  await expect(
    ada.page.getByRole("button", { name: "Replay ending" }),
  ).toHaveCount(0);
  await still(ada.page, "given-up");
  const answer = await ada.page.request.get(
    `${harness.apiUrl}/games/${game.gameId}/ending`,
    { headers: { authorization: `Bearer ${game.hostToken}` } },
  );
  expect(answer.status()).toBe(404);
  expect(await answer.text()).not.toMatch(/strip|LANTERNS/);
  await leave(ada);
});
