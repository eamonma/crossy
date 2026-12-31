// What a puzzle ends with (PROTOCOL.md section 12, "Showing an ending"), with a real API, a real session
// and a picture of our own (film.ts). Two people solve; both see the ending once, over the board they
// solved on, and the finish waits for it. Whoever comes later sees its last picture and can replay it. It
// can be skipped, a slow line does not hold the finish, less motion moves nothing, Plain grid shows none,
// and the room's TV plays it whole. Nobody asks for one, or is told of one, before the last letter.
//
// CROSSY_STILLS=<dir> also writes a still of each moment.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { drawFilm } from "./film";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";
import { beenBefore, openRoom, solved } from "./room";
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

const LINE = 0.125;
const ALT = "A boat comes in as the sun goes down";
const film = drawFilm({ side: 5, line: LINE, square: stills ? 150 : 60 });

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

/** Over the letters, and past the grid by its line. */
const OVER = { past: LINE, over: true as const };
/** A room that ends with our picture. */
async function room({
  past,
  over,
}: { past: number; over?: true } = OVER): Promise<
  CreatedGame & { hash: string }
> {
  const game = await harness.createGame();
  await harness.name(game.hostToken, "Ada");
  await harness.name(game.bToken, "Bo");
  const [hash] = await harness.giveEnding(game.gameId, [
    {
      bytes: film.bytes,
      frame: { x: -past, y: -past, w: 5 + 2 * past, h: 5 + 2 * past },
      alt: ALT,
      ...(over && { over }),
    },
  ]);
  return { ...game, hash: hash! };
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
    dark = false,
    reduced = false,
    slow = 0,
    more = "",
  }: {
    size?: keyof typeof SIZES;
    dark?: boolean;
    reduced?: boolean;
    /** How long its pictures take. */
    slow?: number;
    more?: string;
  } = {},
): Promise<Seat> {
  const context = await browser.newContext({
    ...PINNED,
    ...SIZES[size],
    colorScheme: dark ? "dark" : "light",
    ...(reduced && { reducedMotion: "reduce" as const }),
  });
  const page = await context.newPage();
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/\/(ending|pictures\/.+)$/.test(pathname)) asked.push(pathname);
  });
  if (slow > 0)
    await page.route("**/pictures/*", async (route) => {
      await pauseFor(slow, "a slow line");
      await route.continue();
    });
  await beenBefore(page, game.gameId);
  await openRoom(page, harness, game.gameId, token, more);
  return { page, asked };
}
const leave = (...seats: readonly Seat[]) =>
  Promise.all(seats.map(({ page }) => page.context().close()));

/** Everything but the last square, and then that. */
const almost = (page: Page): Promise<void> =>
  page.evaluate(() => {
    for (let cell = 0; cell < 24; cell += 1)
      window.__crossy!.store.placeLetter(cell, "ABCDE"[cell % 5]!);
  });
const everyLetterIn = (page: Page): Promise<void> =>
  page
    .waitForFunction(() =>
      Array.from({ length: 24 }, (_, cell) => cell).every(
        (cell) => window.__crossy!.store.renderValue(cell) !== null,
      ),
    )
    .then(() => undefined);
const lastLetter = (page: Page): Promise<void> =>
  page.evaluate(() => window.__crossy!.store.placeLetter(24, "E"));

const finished = (page: Page) => page.locator("[data-testid=endgame]");
const plays = (page: Page) =>
  expect(finished(page)).toHaveAttribute("data-ending", "");
const skip = (page: Page) => page.getByRole("button", { name: "Skip ending" });
/** The ending's last picture, on the board at rest. */
const atRest = (page: Page) =>
  page.locator(".er-board .ending[data-shown]").first();
const crosstopher = (page: Page) => page.locator("[data-testid=finish-wake]");
const still = async (page: Page, name: string): Promise<void> => {
  if (stills) await page.screenshot({ path: `${stills}/${name}.png` });
};
/** What colour the picture is at a point of the board, from 0 to 1 across and down. */
const colourAt = (page: Page, within: string, x: number, y: number) =>
  page.evaluate(
    ([where, x, y]) => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        `${where} .ending-picture`,
      )!;
      return [
        ...canvas
          .getContext("2d")!
          .getImageData(
            Math.floor(canvas.width * x),
            Math.floor(canvas.height * y),
            1,
            1,
          ).data,
      ];
    },
    [within, x, y] as const,
  );
const WATER = [38, 84, 102, 255];
const HULL = [120, 52, 44, 255];

for (const size of ["desk", "phone"] as const)
  for (const dark of [false, true])
    test(`both people see it once and then the finish, and it is there afterwards: a ${size} by ${dark ? "night" : "day"}`, async () => {
      const game = await room();
      const name = `${size}-${dark ? "night" : "day"}`;
      const ada = await sit(game, game.hostToken, { size, dark });
      const bo = await sit(game, game.bToken, { size, dark });
      await almost(ada.page);
      await everyLetterIn(bo.page);
      await still(ada.page, `${name}-0-before`);
      expect([...ada.asked, ...bo.asked]).toEqual([]);

      await lastLetter(bo.page);
      await Promise.all([plays(ada.page), plays(bo.page)]);
      // The room as it was solved stays, and nothing of the finish has begun.
      await expect(finished(ada.page)).toHaveAttribute(
        "data-handover",
        "solve",
      );
      await expect(crosstopher(ada.page)).toHaveCount(0);
      await skip(ada.page).click({ trial: true });
      await expect(ada.page.locator("[data-ending-words]")).toHaveText(ALT);
      await pauseFor(300, "the first moments, for a still");
      await still(ada.page, `${name}-1-begins`);
      await pauseFor(1000, "half way, for a still");
      await still(ada.page, `${name}-2-midway`);

      await expect(finished(ada.page)).not.toHaveAttribute("data-ending");
      await still(ada.page, `${name}-3-finish-goes-on`);
      await expect(finished(ada.page)).toHaveAttribute("data-handover", "done");
      // After the titles, if there are any, the board rests on the last picture.
      await expect(atRest(ada.page)).toBeVisible({ timeout: 60_000 });
      await expect(ada.page.locator(".tr-stage")).toHaveCount(0, {
        timeout: 60_000,
      });
      expect(await colourAt(ada.page, ".er-board", 0.48, 0.62)).toEqual(HULL);
      expect(await colourAt(ada.page, ".er-board", 0.1, 0.99)).toEqual(WATER);
      await staysAt(
        () => finished(ada.page).getAttribute("data-ending"),
        null,
        1500,
      );
      expect(ada.asked).toEqual([
        `/games/${game.gameId}/ending`,
        `/games/${game.gameId}/pictures/${game.hash}`,
      ]);
      await expect(atRest(ada.page)).toBeVisible();
      await still(ada.page, `${name}-4-rests`);
      await leave(ada, bo);

      // Somebody who comes afterwards.
      const cy = await sit(game, await harness.joinGame(game), { size, dark });
      const rests = cy.page.locator(".ending[data-shown]");
      await expect(rests).toBeVisible();
      await expect(finished(cy.page)).not.toHaveAttribute("data-ending");
      await staysAt(
        () => finished(cy.page).getAttribute("data-ending"),
        null,
        1200,
      );
      await still(cy.page, `${name}-5-came-later`);
      await cy.page.locator("[data-part=room-name]").click();
      await still(cy.page, `${name}-6-room-menu`);
      await cy.page.getByRole("button", { name: "Replay ending" }).click();
      await plays(cy.page);
      // Where a press reaches it, on every size.
      await skip(cy.page).click({ trial: true });
      await pauseFor(900, "the replay, for a still");
      await still(cy.page, `${name}-7-replay`);
      await expect(finished(cy.page)).not.toHaveAttribute("data-ending");
      await expect(rests).toBeVisible();
      await leave(cy);
    });

test("skipped in the middle, by a press and by Escape, the finish goes on at once", async () => {
  for (const how of ["press", "key"] as const) {
    const game = await room();
    const ada = await sit(game, game.hostToken);
    await almost(ada.page);
    await lastLetter(ada.page);
    await plays(ada.page);
    await frames(ada.page, 30);
    // Letters still being typed start nothing and skip nothing.
    await ada.page.keyboard.type("QZ ");
    await expect(ada.page.locator("[data-playing]")).toHaveCount(0);
    await expect(finished(ada.page)).toHaveAttribute("data-handover", "solve");
    if (how === "press") await skip(ada.page).click();
    else await ada.page.keyboard.press("Escape");
    await expect(finished(ada.page)).toHaveAttribute("data-handover", "done", {
      timeout: 1500,
    });
    await expect(skip(ada.page)).toHaveCount(0);
    await expect(ada.page.locator("[data-playing]")).toHaveCount(0);
    await still(ada.page, `skipped-by-${how}`);
    await expect(atRest(ada.page)).toBeVisible({ timeout: 60_000 });
    await leave(ada);
  }
});

test("the solve played back has the plain letters, and the ending comes back with the finish", async () => {
  const game = await room();
  const ada = await sit(game, game.hostToken);
  await almost(ada.page);
  await lastLetter(ada.page);
  await plays(ada.page);
  await ada.page.keyboard.press("Escape");
  await expect(atRest(ada.page)).toBeVisible({ timeout: 60_000 });
  await expect(ada.page.locator(".tr-stage")).toHaveCount(0, {
    timeout: 60_000,
  });
  await ada.page.keyboard.press("ArrowUp");
  await expect(atRest(ada.page)).toHaveCount(0);
  await pauseFor(400, "the picture is gone, for a still");
  await still(ada.page, "scrubbed");
  // Asked for from there, the board goes to its finish and it plays.
  await ada.page.locator("[data-part=room-name]").click();
  await ada.page.getByRole("button", { name: "Replay ending" }).click();
  await plays(ada.page);
  await ada.page.keyboard.press("Escape");
  await expect(finished(ada.page)).not.toHaveAttribute("data-ending");
  await expect(atRest(ada.page)).toBeVisible();
  await leave(ada);
});

for (const dark of [false, true])
  test(`one that lies under the letters leaves them to be read, and one past the grid moves nothing: by ${dark ? "night" : "day"}`, async () => {
    const game = await room({ past: 1.5 });
    const ada = await sit(game, game.hostToken, { dark });
    const box = () =>
      ada.page.locator("[data-place=board]").first().boundingBox();
    await almost(ada.page);
    const before = await box();
    await lastLetter(ada.page);
    await plays(ada.page);
    await pauseFor(1600, "half way, for a still");
    await still(ada.page, `under-${dark ? "night" : "day"}`);
    expect(await box()).toEqual(before);
    // Laid under the letters, with as much between as they need.
    const veil = ada.page.locator(".er-handover .ending-veil");
    await expect(veil).toHaveCount(1);
    expect(Number(await veil.getAttribute("fill-opacity"))).toBeGreaterThan(
      0.2,
    );
    for (const wide of [
      "document.documentElement",
      "document.querySelector('.solve-frame')",
    ])
      expect(
        await ada.page.evaluate(
          (of) => (0, eval)(`${of}.scrollWidth - ${of}.clientWidth`) as number,
          wide,
        ),
      ).toBe(0);
    await leave(ada);
  });

test("a slow line does not hold the finish: the last picture comes up still, and a replay moves", async () => {
  const game = await room();
  const ada = await sit(game, game.hostToken, { slow: 4000 });
  await almost(ada.page);
  await lastLetter(ada.page);
  await solved(ada.page);
  await expect(finished(ada.page)).toHaveAttribute("data-handover", "solve");
  await still(ada.page, "slow-1-waits");
  await expect(finished(ada.page)).toHaveAttribute("data-handover", "done", {
    timeout: 3500,
  });
  await still(ada.page, "slow-2-finish");
  await expect(atRest(ada.page)).toBeVisible({ timeout: 60_000 });
  await expect(ada.page.locator(".tr-stage")).toHaveCount(0, {
    timeout: 60_000,
  });
  expect(await colourAt(ada.page, ".er-board", 0.48, 0.62)).toEqual(HULL);
  await ada.page.locator("[data-part=room-name]").click();
  await ada.page.getByRole("button", { name: "Replay ending" }).click();
  await plays(ada.page);
  await leave(ada);
});

test("with less motion the last picture fades in, holds, and nothing moves", async () => {
  const game = await room();
  const ada = await sit(game, game.hostToken, { reduced: true });
  await almost(ada.page);
  await lastLetter(ada.page);
  await plays(ada.page);
  expect(await colourAt(ada.page, ".er-handover", 0.48, 0.62)).toEqual(HULL);
  await expect(skip(ada.page)).toBeVisible();
  await pauseFor(500, "the fade, for a still");
  await still(ada.page, "less-motion");
  await expect(finished(ada.page)).toHaveAttribute("data-handover", "done");
  await expect(atRest(ada.page)).toBeVisible({ timeout: 60_000 });
  await ada.page.locator("[data-part=room-name]").click();
  await expect(
    ada.page.getByRole("button", { name: "Replay ending" }),
  ).toHaveCount(0);
  await leave(ada);
});

test("with Plain grid there is no ending, and the switch is where it was", async () => {
  const game = await room();
  const context = await browser.newContext({ ...PINNED, ...SIZES.desk });
  const page = await context.newPage();
  await page.addInitScript(() =>
    localStorage.getItem("crossy:plain-grid") === null
      ? localStorage.setItem("crossy:plain-grid", "1")
      : undefined,
  );
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/pictures/")) asked.push(request.url());
  });
  await beenBefore(page, game.gameId);
  await openRoom(page, harness, game.gameId, game.hostToken);
  await almost(page);
  await lastLetter(page);
  await expect(finished(page)).toHaveAttribute("data-handover", "done");
  await staysAt(() => page.locator(".ending").count(), 0, 1500);
  await expect(page.locator(".tr-stage")).toHaveCount(0, { timeout: 60_000 });
  expect(asked).toEqual([]);
  await still(page, "plain-grid");
  await page.locator("[data-part=self]").click();
  await page.getByRole("switch", { name: "Plain grid" }).click();
  await expect(atRest(page)).toBeVisible();
  await context.close();
});

test("the room's TV plays it whole, with no way out of it, and the phone in the room says no title before it", async () => {
  const game = await room();
  const ada = await sit(game, game.hostToken, { size: "phone" });
  const context = await browser.newContext({
    ...PINNED,
    ...SIZES.tv,
    colorScheme: "dark",
  });
  const tv = await context.newPage();
  await showOnTv(ada.page, await openTv(tv, harness));
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "lobby");
  await almost(ada.page);
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "solving");
  // When each first says the title that this solve earns.
  const says = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<number>((done) => {
          const look = (): void => {
            const said = document.body.textContent?.includes("The dominoes");
            if (said) done(Date.now());
            else requestAnimationFrame(look);
          };
          look();
        }),
    );
  const [onTv, onPhone] = [says(tv), says(ada.page)];
  await still(tv, "tv-0-before");
  await lastLetter(ada.page);
  const playing = tv.locator(".tv-solve-board .ending[data-shown]");
  await expect(playing).toBeVisible();
  await expect(tv.getByRole("button", { name: "Skip ending" })).toHaveCount(0);
  await plays(ada.page);
  await ada.page.keyboard.press("Escape");
  await pauseFor(1300, "half way, for a still");
  await still(tv, "tv-1-midway");
  await still(ada.page, "tv-phone-skipped");
  await tv.keyboard.press("Escape");
  await expect(playing).toBeVisible();
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "finish");
  await still(tv, "tv-2-finish");
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "rest", {
    timeout: 60_000,
  });
  // They keep one clock, though the phone skipped, give or take a frame of each.
  expect((await onPhone) - (await onTv)).toBeGreaterThan(-150);
  await expect(tv.locator(".tr-stage")).toHaveCount(0, { timeout: 60_000 });
  await expect(tv.locator(".tv-board .ending[data-shown]")).toBeVisible();
  await still(tv, "tv-3-rests");
  await context.close();
  await leave(ada);
});
