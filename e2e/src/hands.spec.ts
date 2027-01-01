// Letters written by hand, in a room with the real API and the real session (DESIGN.md D54). Ana writes some of hers
// by hand and types the rest, and so does Bo. Both of them and the room's TV see each hand where it was written and
// as it was written, a friend's in their colour, a guess in graphite. The finished board has them too, in ink.
//
// The hands are made up (vectors/hand). CROSSY_STILLS=<dir> also writes a still of each moment.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { GRIDS } from "../../apps/web/src/demo/boardsFixture";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";
import { beenBefore, openRoom, solved } from "./room";
import { frames, PINNED, settle } from "./settle";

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

/** outline.json's that look like a letter. */
const MADE_UP: Readonly<Record<string, string>> = {
  A: "AQMDX1VxAG5QccmBClmLA4EKWUyQD4HJoZXBTAJqkWGRl5Eljg",
  I: "AQECgAyxRYAS8Uo",
  L: "AQEHVpSBQHrRYYqNi5mMgQoxSHXN8Yp-lIGOrhNBDA",
  V: "AQEDYIrRQIEVIZCiyqlS",
};
const GRID = GRIDS[15];
const OPEN = GRID.letters.flatMap((one, cell) => (one === "#" ? [] : [cell]));
const LAST = OPEN.at(-1)!;
const WRITTEN = OPEN.filter((cell) => GRID.letters[cell]! in MADE_UP);
/** The rows are theirs by turns. */
const isBos = (cell: number): boolean => Math.floor(cell / GRID.cols) % 3 === 1;
/** A guess, and by hand: one of Ana's. */
const GUESS = WRITTEN.filter((cell) => !isBos(cell))[2]!;

let harness: SmokeHarness;
let browser: Browser;
test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start();
  browser = await launchBrowser(["--disable-audio-output"]);
  if (stills) mkdirSync(stills, { recursive: true });
});
test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

async function sit(
  game: CreatedGame,
  token: string,
  { size = "desk" as keyof typeof SIZES, dark = false, more = "" } = {},
): Promise<Page> {
  const context = await browser.newContext({
    ...PINNED,
    ...SIZES[size],
    colorScheme: dark ? "dark" : "light",
  });
  const page = await context.newPage();
  await beenBefore(page, game.gameId);
  await openRoom(page, harness, game.gameId, token, more);
  return page;
}
const write = (page: Page, cells: readonly number[]): Promise<void> =>
  page.evaluate(
    (all) => {
      for (const [cell, letter, hand, guess] of all)
        window.__crossy!.store.placeLetter(
          cell,
          letter,
          undefined,
          guess,
          hand,
        );
    },
    cells.map((cell) => {
      const letter = GRID.letters[cell]!;
      return [cell, letter, MADE_UP[letter], cell === GUESS] as const;
    }),
  );
/** Every hand on the board: its square, its paint, and where it lies in its square. */
const hands = (page: Page) =>
  page.evaluate(() =>
    Array.from(
      document.querySelectorAll<SVGPathElement>("path[data-letters]"),
    ).map((hand) => {
      const square = hand.parentElement!.querySelector(".cell-ground")!;
      const [a, b] = [hand, square].map((el) => el.getBoundingClientRect());
      return {
        cell: Number(hand.dataset["letters"]),
        paint: getComputedStyle(hand).fill,
        isInside:
          a!.left >= b!.left &&
          a!.right <= b!.right &&
          a!.top >= b!.top &&
          a!.bottom <= b!.bottom,
      };
    }),
  );
const paintOf = (page: Page, token: string): Promise<string> =>
  page.evaluate((name) => {
    const one = document.createElement("i");
    one.style.color = `var(${name})`;
    document.querySelector("svg.board")!.parentElement!.append(one);
    const { color } = getComputedStyle(one);
    one.remove();
    return color;
  }, token);
const still = async (page: Page, name: string): Promise<void> => {
  await settle(page);
  if (stills) await page.screenshot({ path: `${stills}/${name}.png` });
};

test("everybody and the TV see each letter as it was written, and the finished board keeps it (D54)", async () => {
  test.setTimeout(240_000);
  const game = await harness.createGame(GRID);
  await harness.name(game.hostToken, "Ana");
  await harness.name(game.bToken, "Bo");
  const ana = await sit(game, game.hostToken);
  const bo = await sit(game, game.bToken, { dark: true });
  const tv = await sit(game, game.hostToken, {
    size: "tv",
    dark: true,
    more: "&party=1",
  });

  const some = OPEN.filter((cell) => cell % 7 !== 5 && cell !== LAST);
  await write(
    ana,
    some.filter((cell) => !isBos(cell)),
  );
  await write(bo, some.filter(isBos));
  const there = some.filter((cell) => WRITTEN.includes(cell));
  for (const page of [ana, bo, tv])
    await expect
      .poll(async () => (await hands(page)).map(({ cell }) => cell))
      .toEqual(there);

  for (const [page, isOwn] of [
    [ana, (cell: number) => !isBos(cell)],
    [bo, isBos],
    [tv, () => false],
  ] as const) {
    await frames(page);
    const [ink, graphite] = [
      await paintOf(page, "--letter"),
      await paintOf(page, "--letter-pencil"),
    ];
    const friends = new Set<string>();
    for (const { cell, paint, isInside } of await hands(page)) {
      expect(isInside, `the hand in ${cell}`).toBe(true);
      if (cell === GUESS) expect(paint).toBe(graphite);
      else if (isOwn(cell)) expect(paint).toBe(ink);
      else friends.add(paint);
    }
    expect(friends.has(ink)).toBe(false);
    // One colour for each of them.
    expect(friends.size).toBe(page === tv ? 2 : 1);
  }
  await still(ana, "room-desk-light");
  await still(bo, "room-desk-dark");
  await still(tv, "tv-room");

  const phone = await sit(game, game.bToken, { size: "phone" });
  expect((await hands(phone)).map(({ cell }) => cell)).toEqual(there);
  await still(phone, "room-phone-light");

  // Typed over with the same letter, it is a printed one.
  const [first] = there;
  await ana.evaluate(
    ([cell, letter]) => window.__crossy!.store.placeLetter(cell, letter),
    [first!, GRID.letters[first!]!] as const,
  );
  for (const page of [ana, bo, tv])
    await expect(page.locator(`[data-letters="${first}"]`)).toHaveText(
      GRID.letters[first!]!,
    );

  await write(ana, [first!, ...OPEN.filter((cell) => !some.includes(cell))]);
  for (const page of [ana, bo, tv]) await solved(page);
  for (const [page, name] of [
    [ana, "finish-desk-light"],
    [bo, "finish-desk-dark"],
    [tv, "tv-finish"],
  ] as const) {
    const kept = page.locator(".eg-board[data-rest] [data-hand]:visible");
    await expect(kept).toHaveCount(WRITTEN.length, { timeout: 60_000 });
    await expect(page.locator(".tr-stage")).toHaveCount(0, { timeout: 60_000 });
    await still(page, name);
    // In the ink of the printed letters, and stepped back with them where one person's squares are lit.
    const inks = (selector: string) =>
      page
        .locator(`.eg-board ${selector}:visible`)
        .evaluateAll((all) =>
          [...new Set(all.map((one) => getComputedStyle(one).fill))].sort(),
        );
    expect(await inks("[data-hand]")).toEqual(await inks("[data-letter]"));
  }
});
