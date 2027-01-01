// A puzzle that ends with a show (PROTOCOL.md section 12, "A show"), with a real API and a real session. Two people
// solve a plain board and nothing tells them that there is more. After the last letter the board puts on its show
// once, and everybody's colors come. It can be skipped, and asked for again by whoever comes later. With less motion
// it is one moment, held, Plain grid shows none of it, and the room's TV plays it whole with its sounds. On the
// website the sounds are off until somebody turns them on. One that was not made in time is there for later.
//
// The puzzles and the shows are the lab's (apps/web/src/demo/showsFixture.ts). CROSSY_STILLS=<dir> also writes stills.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { SHOWS } from "../../apps/web/src/demo/showsFixture";
import type { Staged } from "../../apps/web/src/demo/showsFixture";
import { launchBrowser } from "./browser";
import { midway, skipped } from "./endingClock";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";
import { beenBefore, openRoom } from "./room";
import { pauseFor, PINNED, staysAt } from "./settle";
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

let harness: SmokeHarness;
let browser: Browser;
test.beforeAll(async () => {
  test.setTimeout(300_000);
  harness = new SmokeHarness();
  await harness.start();
  browser = await launchBrowser([
    "--disable-audio-output",
    "--autoplay-policy=user-gesture-required",
  ]);
  if (stills) mkdirSync(stills, { recursive: true });
});
test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

const LENGTH = ({ show }: Staged): number =>
  Math.round(((show as { home: number }).home + 0.9) * 1000);
async function room(
  { grid, show }: Staged,
  isMade = true,
): Promise<CreatedGame> {
  const game = await harness.createGame(grid);
  await harness.name(game.hostToken, "Ada");
  await harness.name(game.bToken, "Bo");
  if (isMade) await harness.stage(game.gameId, show);
  return game;
}

interface Seat {
  readonly page: Page;
  /** What it asked for about an ending or its sounds, by address. */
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
    sounds = {},
  }: {
    size?: keyof typeof SIZES;
    manual?: boolean;
    dark?: boolean;
    reduced?: boolean;
    plain?: boolean;
    /** What this device was told before, by the key that it is kept under. */
    sounds?: Readonly<Record<string, string>>;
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
    if (/\/ending$|\.mp3$|worker/.test(pathname)) asked.push(pathname);
  });
  if (plain)
    await page.addInitScript(() =>
      localStorage.setItem("crossy:plain-grid", "1"),
    );
  await page.addInitScript((kept) => {
    for (const [key, value] of Object.entries(kept))
      localStorage.setItem(key, value);
  }, sounds);
  // Every speaker the page opens, and every sound that it begins.
  await page.addInitScript(() => {
    const heard = { speakers: 0, sounds: 0, longest: 0 };
    Object.assign(window, { heard });
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(options?: AudioContextOptions) {
        super(options);
        heard.speakers += 1;
      }
    };
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      heard.sounds += 1;
      heard.longest = Math.max(heard.longest, this.buffer?.duration ?? 0);
      return start.apply(this, args);
    };
  });
  await beenBefore(page, game.gameId);
  await openRoom(page, harness, game.gameId, token);
  return { page, asked };
}
const heard = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          heard: { speakers: number; sounds: number; longest: number };
        }
      ).heard,
  );
const leave = (...seats: readonly Seat[]) =>
  Promise.all(seats.map(({ page }) => page.context().close()));

const openOf = ({ grid }: Staged): readonly number[] =>
  grid.letters.flatMap((one, cell) => (one === "#" ? [] : [cell]));
const write = (
  page: Page,
  { grid }: Staged,
  cells: readonly number[],
): Promise<void> =>
  page.evaluate(
    (all) => {
      for (const [cell, letter] of all)
        window.__crossy!.store.placeLetter(cell, letter);
    },
    cells.map((cell) => [cell, grid.letters[cell]!] as const),
  );
const almost = (page: Page, of: Staged) =>
  write(page, of, openOf(of).slice(0, -1));
const lastLetter = (page: Page, of: Staged) =>
  write(page, of, openOf(of).slice(-1));
const hasAlmost = (page: Page, of: Staged) =>
  page.waitForFunction(
    (all) =>
      all.every((cell) => window.__crossy!.store.renderValue(cell) !== null),
    openOf(of).slice(0, -1),
  );

const finished = (page: Page) => page.locator("[data-testid=endgame]");
const playing = (page: Page) => page.locator('.ending[data-layer="playing"]');
const any = (page: Page) => page.locator(".ending");
const skip = (page: Page) => page.getByRole("button", { name: "Skip ending" });
const soundOn = (page: Page) =>
  page.getByRole("button", { name: "Turn sound on" });
const soundOff = (page: Page) =>
  page.getByRole("button", { name: "Turn sound off" });
const said = (page: Page) => page.locator("[data-ending-words]");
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
const still = async (page: Page, name: string): Promise<void> => {
  if (stills) await page.screenshot({ path: `${stills}/${name}.png` });
};

for (const { name, size, dark } of [
  { name: "goose", size: "phone", dark: false },
  { name: "pirates", size: "desk", dark: true },
  { name: "beesLean", size: "phone", dark: true },
] as const)
  test(`INV-6: both people solve ${name} with no sign of more, see its show once and then everybody's colors, and it can be seen again: a ${size} by ${dark ? "night" : "day"}`, async () => {
    const staged = SHOWS[name];
    const game = await room(staged);
    const ada = await sit(game, game.hostToken, { size, dark });
    const bo = await sit(game, game.bToken, { size, dark });
    await almost(ada.page, staged);
    await hasAlmost(bo.page, staged);
    expect([...ada.asked, ...bo.asked]).toEqual([]);
    expect(await ada.page.content()).not.toMatch(/ending-|data-layer/);

    await lastLetter(bo.page, staged);
    await Promise.all([
      expect(playing(ada.page)).toBeVisible(),
      expect(playing(bo.page)).toBeVisible(),
    ]);
    await expect(finished(ada.page)).toHaveAttribute("data-handover", "solve");
    await expect(said(ada.page)).toHaveText(
      "The puzzle ends with a short show on its board.",
    );
    await skip(ada.page).click({ trial: true });
    for (const at of [1, 2, 3, 4, 5]) {
      await pauseFor(LENGTH(staged) / 6, "the next moment");
      await still(ada.page, `${name}-${size}-${at}`);
    }
    await expect(playing(ada.page)).toHaveCount(0, { timeout: LENGTH(staged) });
    await pauseFor(500, "the colors half way, for a still");
    await still(ada.page, `${name}-${size}-6-colors-come`);
    await rests(ada.page);
    await staysAt(() => any(ada.page).count(), 0, 1000);
    // One answer, and nothing for sounds that nobody turned on.
    expect(ada.asked).toEqual([`/games/${game.gameId}/ending`]);
    expect(await heard(ada.page)).toMatchObject({ speakers: 0, sounds: 0 });
    await leave(ada, bo);

    const cy = await sit(game, await harness.joinGame(game), { size, dark });
    await rests(cy.page);
    await staysAt(() => any(cy.page).count(), 0, 1000);
    await pressReplay(cy.page);
    await pauseFor(LENGTH(staged) * 0.5, "the replay, for a still");
    await still(cy.page, `${name}-${size}-7-replay`);
    await expect(playing(cy.page)).toHaveCount(0, { timeout: LENGTH(staged) });
    await rests(cy.page);
    await leave(cy);
  });

test("skipped in the middle, no square is awake when Crosstopher opens his eyes", async () => {
  const game = await room(SHOWS.goose);
  const ada = await sit(game, game.hostToken, { size: "phone", manual: true });
  await almost(ada.page, SHOWS.goose);
  await midway(ada.page, () => lastLetter(ada.page, SHOWS.goose), 3000);
  await expect(playing(ada.page)).toBeVisible();
  // How much of the show is still seen, when he first has his eyes open.
  const left = ada.page.evaluate(
    () =>
      new Promise<number>((done) => {
        const look = (): void => {
          const him = document.querySelector<HTMLElement>(
            "[data-testid=finish-wake]",
          );
          if (him !== null && him.dataset["phase"] !== "enter") {
            const show = document.querySelector(".ending");
            done(show === null ? 0 : Number(getComputedStyle(show).opacity));
          } else requestAnimationFrame(look);
        };
        look();
      }),
  );
  await skip(ada.page).click();
  await skipped(ada.page);
  expect(await left).toBe(0);
  await rests(ada.page);
  await leave(ada);
});

test("a board that tilts and a boat past its edge move nothing on the page", async () => {
  const game = await room(SHOWS.pirates);
  const all = [
    await sit(game, game.hostToken, { size: "phone" }),
    await sit(game, game.bToken, { size: "desk" }),
  ];
  await almost(all[0]!.page, SHOWS.pirates);
  await hasAlmost(all[1]!.page, SHOWS.pirates);
  /** How much larger what is in the page and its frame is than they are. */
  const over = (page: Page) =>
    page.evaluate(() =>
      [
        document.documentElement,
        document.querySelector(".solve-frame")!,
      ].flatMap((one) => [
        one.scrollWidth - one.clientWidth,
        one.scrollHeight - one.clientHeight,
      ]),
    );
  const before = await Promise.all(all.map(({ page }) => over(page)));
  await lastLetter(all[0]!.page, SHOWS.pirates);
  for (const { page } of all) await expect(playing(page)).toBeVisible();
  for (let i = 0; i < 4; i += 1) {
    await pauseFor(1700, "the board leans the other way, and the boat comes");
    for (const [n, { page }] of all.entries())
      expect(await over(page)).toEqual(before[n]);
  }
  await leave(...all);
});

test("with less motion the one moment that the show names is held and goes, and nothing moves or sounds", async () => {
  const game = await room(SHOWS.goose);
  const ada = await sit(game, game.hostToken, { reduced: true });
  await almost(ada.page, SHOWS.goose);
  await lastLetter(ada.page, SHOWS.goose);
  await expect(playing(ada.page)).toBeVisible();
  const look = () =>
    ada.page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLCanvasElement>(".ending canvas"),
        (sheet) => sheet.toDataURL(),
      ),
    );
  const before = await look();
  await pauseFor(900, "the fade and a moment more");
  expect(await look()).toEqual(before);
  await expect(skip(ada.page)).toBeVisible();
  await expect(soundOn(ada.page)).toHaveCount(0);
  await still(ada.page, "less-motion");
  await rests(ada.page);
  await leave(ada);
});

test("with Plain grid there is no show, and the switch brings it back", async () => {
  const game = await room(SHOWS.goose);
  const ada = await sit(game, game.hostToken, { plain: true });
  await almost(ada.page, SHOWS.goose);
  await lastLetter(ada.page, SHOWS.goose);
  await expect(finished(ada.page)).toHaveAttribute("data-handover", "done");
  await staysAt(() => any(ada.page).count(), 0, 1500);
  await rests(ada.page);
  await ada.page.locator("[data-part=self]").click();
  await ada.page.getByRole("switch", { name: "Plain grid" }).click();
  await ada.page.keyboard.press("Escape");
  await pressReplay(ada.page);
  await leave(ada);
});

test("the sounds are off until somebody turns them on, which this device remembers", async () => {
  const game = await room(SHOWS.goose);
  const ada = await sit(game, game.hostToken, { size: "phone" });
  await almost(ada.page, SHOWS.goose);
  await lastLetter(ada.page, SHOWS.goose);
  await expect(playing(ada.page)).toBeVisible();
  await pauseFor(1500, "past its first sound");
  expect(await heard(ada.page)).toMatchObject({ speakers: 0, sounds: 0 });
  await soundOn(ada.page).click();
  await expect(soundOff(ada.page)).toBeVisible();
  await still(ada.page, "sound-on");
  await expect
    .poll(async () => (await heard(ada.page)).sounds, { timeout: 12_000 })
    .toBeGreaterThan(6);
  expect((await heard(ada.page)).speakers).toBe(1);
  expect(ada.asked.filter((one) => one.endsWith(".mp3"))).toHaveLength(1);
  await expect(playing(ada.page)).toHaveCount(0, { timeout: 14_000 });
  await rests(ada.page);
  await pressReplay(ada.page);
  await soundOff(ada.page).click();
  await expect(soundOn(ada.page)).toBeVisible();
  const { sounds } = await heard(ada.page);
  await staysAt(async () => (await heard(ada.page)).sounds, sounds, 2500);
  await leave(ada);
});

/** How long the finish's piece is, in seconds. Nothing in a show is as long. */
const PIECE = 5.2;
for (const isOn of [true, false])
  test(`with the finish's own sound on in Settings, ${isOn ? "a show that is heard takes the place of its piece" : "the piece plays after a show whose sounds are off"}`, async () => {
    const game = await room(SHOWS.goose);
    const ada = await sit(game, game.hostToken, {
      sounds: {
        "crossy:finish-sound": "on",
        "crossy:ending-sound": isOn ? "1" : "0",
      },
    });
    // A browser sounds only after a press.
    await ada.page.keyboard.press("Shift");
    await almost(ada.page, SHOWS.goose);
    await lastLetter(ada.page, SHOWS.goose);
    await expect(playing(ada.page)).toBeVisible();
    await pauseFor(4000, "its first sounds");
    const midway = await heard(ada.page);
    expect(midway.sounds > 0).toBe(isOn);
    expect(midway.longest).toBeLessThan(PIECE - 0.5);
    await expect(playing(ada.page)).toHaveCount(0, { timeout: 14_000 });
    await pauseFor(1000, "the finish has begun");
    const after = await heard(ada.page);
    expect(after.longest > PIECE - 0.5).toBe(!isOn);
    expect(after.speakers).toBe(1);
    await leave(ada);
  });

test("the room's TV plays the show whole with its sounds, and comes home on its chord in place of its own finish", async () => {
  const staged = SHOWS.goose2;
  const game = await room(staged);
  const ada = await sit(game, game.hostToken, { size: "phone" });
  const context = await browser.newContext({
    ...PINNED,
    ...SIZES.tv,
    colorScheme: "dark",
  });
  const tv = await context.newPage();
  await showOnTv(ada.page, await openTv(tv, harness));
  await almost(ada.page, staged);
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "solving");
  // A browser sounds only after a press.
  await tv.keyboard.press("Shift");
  await tv.waitForFunction(() => "__partySound" in window, null, {
    timeout: 30_000,
  });
  await tv.evaluate(() => {
    const names: string[] = [];
    Object.assign(window, { names });
    (
      window as unknown as {
        __partySound: {
          subscribe(l: (s: { name: string; moment: string }) => void): void;
        };
      }
    ).__partySound.subscribe(({ name, moment }) =>
      names.push(moment === "show" ? name : moment),
    );
  });
  await lastLetter(ada.page, staged);
  await expect(playing(tv)).toBeVisible();
  await expect(skip(tv)).toHaveCount(0);
  // The TV sounds for everybody, so a phone has no switch for it.
  await expect(skip(ada.page)).toBeVisible();
  await expect(soundOn(ada.page)).toHaveCount(0);
  await ada.page.keyboard.press("Escape");
  await pauseFor(LENGTH(staged) * 0.5, "the middle, for a still");
  await still(tv, "tv-1-midway");
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "finish", {
    timeout: 20_000,
  });
  await pauseFor(500, "the colors half way, for a still");
  await still(tv, "tv-2-colors-come");
  const names = await tv.evaluate(
    () => (window as unknown as { names: string[] }).names,
  );
  expect(names).toContain("show honk 72");
  expect(names.at(-1)).toBe("show home");
  expect(names).not.toContain("finish");
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "rest", {
    timeout: 60_000,
  });
  await expect(any(tv)).toHaveCount(0);
  await context.close();
  await leave(ada);
});

test("INV-6: one that is not made in time holds nothing up and is not spoken of, and is there when the room is opened again", async () => {
  const staged = SHOWS.goose;
  const game = await room(staged, false);
  const ada = await sit(game, game.hostToken);
  await almost(ada.page, staged);
  await lastLetter(ada.page, staged);
  await expect(finished(ada.page)).toHaveAttribute("data-handover", "done");
  await rests(ada.page);
  expect(ada.asked).toEqual([`/games/${game.gameId}/ending`]);
  const offer = ada.page.getByRole("button", { name: "Replay ending" });
  await ada.page.locator("[data-part=room-name]").click();
  await expect(offer).toHaveCount(0);
  await harness.stage(game.gameId, staged.show);
  await ada.page.reload();
  await rests(ada.page);
  await pressReplay(ada.page);
  await leave(ada);
});
