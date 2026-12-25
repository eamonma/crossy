// The party TV stages and the phones glance, end to end (design/post-game/ENDGAME-SURFACE.md 2.8
// rules 14 to 18; PROTOCOL.md §9a): real API, real session, Testcontainers Postgres and real
// Chromium on the BUILT web client, a TV at `/tv` paired from the room as in partyTv.spec.ts, a
// member on a phone and another at a desk:
//
//   - while the room plays on the TV, the phone keeps the board, the one-line strip and the bar;
//   - the TV's board stands still on a wrong letter, and moves on;
//   - at rest on that moment, the phone lifts the word it names to the TV, and closes it.
//
// Its own file, so its TV's code is minted by its own API: the pairing route allows ten mints an
// address in ten minutes, and partyTv.spec.ts takes most of them. With TV_STILLS set to a folder,
// the TV mid-stand at 1920 by 1080 beside the quiet phone, and the lifted moment on each.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { PINNED, settle } from "./settle";

let harness: SmokeHarness;
let browser: Browser;
const contexts: BrowserContext[] = [];
const STILLS = process.env["TV_STILLS"];

test.beforeAll(async () => {
  test.setTimeout(300_000);
  harness = new SmokeHarness();
  await harness.start();
  browser = await launchBrowser(["--disable-audio-output"]);
});

test.afterAll(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  await browser?.close();
  await harness?.stop();
});

async function name(token: string, displayName: string): Promise<void> {
  const res = await fetch(`${harness.apiUrl}/me`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ displayName }),
  });
  if (!res.ok) throw new Error(`PATCH /me -> ${res.status}`);
}

const TV_VIEW = { width: 1920, height: 1080 };

async function context(
  options: Parameters<Browser["newContext"]>[0] = {},
): Promise<Page> {
  const c = await browser.newContext({ ...PINNED, ...options });
  contexts.push(c);
  return c.newPage();
}

async function still(page: Page, name: string): Promise<void> {
  if (STILLS === undefined) return;
  await settle(page);
  await page.screenshot({ path: `${STILLS}/${name}.png` });
}

async function openTv(page: Page): Promise<string> {
  await page.goto(
    `${harness.webUrl}/tv?api=${encodeURIComponent(harness.apiUrl)}`,
  );
  const squares = page.locator(".tv-code-group");
  await expect(squares).toHaveCount(2);
  await expect(page.locator(".tv")).toHaveAttribute("data-tv-state", "showing");
  return (await squares.allTextContents()).join("");
}

async function openRoom(
  page: Page,
  token: string,
  gameId: string,
): Promise<void> {
  await page.goto(
    `${harness.webUrl}/game/${gameId}` +
      `?api=${encodeURIComponent(harness.apiUrl)}` +
      `&token=${encodeURIComponent(token)}`,
  );
  await page.waitForFunction(
    () =>
      (window as unknown as { __crossy?: { store: { sync: string } } }).__crossy
        ?.store.sync === "live",
    null,
    { timeout: 30_000 },
  );
}

/** Show on a TV, from inside the room: the sixth square sends and the dialog closes itself. */
async function showOnTv(page: Page, code: string): Promise<void> {
  await page.locator("[data-part=room-name]").first().click();
  await page
    .locator("[data-part=show-on-tv]")
    .getByRole("button", { name: "Show on a TV" })
    .click();
  const entry = page.getByRole("dialog", { name: "Show on a TV" });
  await expect(entry).toBeVisible();
  await entry.getByLabel("Code on the TV").fill(code);
  await expect(entry).toBeHidden({ timeout: 15_000 });
}

const tvRoot = (page: Page) => page.locator(".tv").first();

/** Every screen in the room hears one more moment than the server picked: a wrong letter in
 * `cell`, put right at keystroke `fix`, named for `clue`. The server picks three moments on a 5
 * by 5 (the opening, ten to go and the finish); the staging needs a wrong state to stand still
 * on. Every device gets the same picks, so they agree on every row. */
async function withWrongLetter(
  page: Page,
  gameId: string,
  cell: number,
  fix: number,
  clue: { number: number; direction: "across" | "down" },
): Promise<void> {
  await page.route(`**/games/${gameId}/picks*`, async (route) => {
    const res = await route.fetch();
    if (!res.ok()) return route.fulfill({ response: res });
    const body = (await res.json()) as { picks: { atSeconds: number }[] };
    const keys = await route.fetch({
      url: route.request().url().replace("/picks", "/keystrokes"),
    });
    const events = (
      (await keys.json()) as {
        events: { cell: number; atSeconds: number }[];
      }
    ).events;
    let typed = fix - 1;
    while (typed > 0 && events[typed]!.cell !== cell) typed--;
    const at = events[fix]!.atSeconds;
    const picks = [
      ...body.picks,
      {
        slot: "wrong-letter",
        kind: "wrong-letter",
        atSeconds: at,
        playFromSeconds: events[Math.max(0, typed - 1)]!.atSeconds,
        cells: [cell],
        sentences: [
          {
            key: "wrongLetter.stood",
            args: {
              clue: { clue },
              span: { duration: at - events[typed]!.atSeconds },
            },
          },
        ],
      },
    ].sort((a, b) => a.atSeconds - b.atSeconds);
    await route.fulfill({ response: res, json: { ...body, picks } });
  });
}

/** Place letters through the page's store, one at a time: `[cell, letter]`. */
async function place(page: Page, keys: [number, string][]): Promise<void> {
  for (const [cell, letter] of keys) {
    await page.evaluate(
      ([c, l]) =>
        (
          window as unknown as {
            __crossy: { store: { placeLetter(c: number, l: string): void } };
          }
        ).__crossy.store.placeLetter(c as number, l as string),
      [cell, letter] as const,
    );
    await page.waitForTimeout(60);
  }
}

test("the TV stages and the phones glance: a quiet phone, a still on a wrong letter, and a moment lifted to the TV", async () => {
  test.setTimeout(300_000);
  const room = await harness.createGame();
  await name(room.hostToken, "Ada");
  await name(room.bToken, "Bo");
  const tv = await context({ viewport: TV_VIEW });
  const phone = await context({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const other = await context({ viewport: { width: 1440, height: 900 } });

  // The solve: Ada places the first six squares, Bo puts a wrong Q in square 12, Ada places four
  // more and then puts square 12 right; the rest she types wrong first and then right, so the
  // play runs long enough that the wrong letter falls well before the end.
  const right = (c: number): [number, string] => [c, "ABCDE"[c % 5]!];
  const keys: [Page, [number, string][]][] = [
    [phone, [0, 1, 2, 3, 4, 5].map(right)],
    [other, [[12, "Q"]]],
    [phone, [6, 7, 8, 9].map(right)],
    [phone, [[12, "C"]]],
    [
      phone,
      [10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24].flatMap(
        (c): [number, string][] => [[c, "Z"], right(c)],
      ),
    ],
  ];
  // The fix is keystroke 11: six, the Q, four, then the C.
  for (const p of [tv, phone, other])
    await withWrongLetter(p, room.gameId, 12, 11, {
      number: 7,
      direction: "across",
    });

  const code = await openTv(tv);
  await openRoom(phone, room.hostToken, room.gameId);
  await openRoom(other, room.bToken, room.gameId);
  await showOnTv(other, code);
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "lobby", {
    timeout: 30_000,
  });
  for (const [page, k] of keys) await place(page, k);
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "rest", {
    timeout: 60_000,
  });

  // The phone presses play: the TV screens it, and the phone goes quiet.
  const quiet = phone.locator(".ec-paper[data-quiet]");
  await expect(phone.locator(".er-play")).toBeVisible({ timeout: 30_000 });
  await expect(quiet).toHaveCount(0);
  await phone.locator(".er-play").click();
  await expect(tvRoot(tv)).toHaveAttribute("data-screening", "playing", {
    timeout: 20_000,
  });
  await expect(quiet).toHaveCount(1);

  // The TV's board stands still on the wrong letter; the phone keeps moving.
  const standing = tv.locator(".tv-layer[data-still]");
  await expect(standing).toHaveCount(1, { timeout: 30_000 });
  if (STILLS !== undefined) {
    // No settle: the stand is 0.6 s.
    await tv.screenshot({ path: `${STILLS}/30-tv-still-on-wrong-letter.png` });
    await phone.screenshot({
      path: `${STILLS}/31-phone-quiet-while-tv-plays.png`,
    });
  }
  await expect(standing).toHaveCount(0, { timeout: 5_000 });

  // At the end the room rests and the page is the phone's again.
  await expect(tvRoot(tv)).toHaveAttribute("data-screening", "end", {
    timeout: 120_000,
  });
  await expect(quiet).toHaveCount(0, { timeout: 10_000 });

  // At rest on the wrong letter's moment, the phone lifts the word it names to the TV.
  const moment = phone.locator(".ec-row[data-kind=pick]", {
    hasText: "A wrong letter stood in 7 Across",
  });
  // The row as the keyboard and a screen reader press it: the log is drawn by the page, so the
  // row may stand above the column's top.
  await moment.dispatchEvent("click");
  const lift = phone.locator("[data-part=lift]");
  await expect(lift.getByRole("button")).toHaveText(["Show 7 Across on TV"], {
    timeout: 10_000,
  });
  await lift.getByRole("button", { name: "Show 7 Across on the TV" }).click();
  await expect(tvRoot(tv)).toHaveAttribute("data-word", "true", {
    timeout: 20_000,
  });
  await expect(tv.locator(".tv-word-label")).toHaveText("7 Across");
  await expect(tv.locator(".tv-word-by")).toHaveText("Shown by Ada");
  await expect(tv.locator(".tv-lifted")).toHaveAttribute("data-phase", "held", {
    timeout: 30_000,
  });
  await still(phone, "32-phone-moment-lifted");
  await still(tv, "33-tv-moment-lifted");
  await lift.getByRole("button", { name: "Close 7 Across on the TV" }).click();
  await expect(tvRoot(tv)).not.toHaveAttribute("data-word", "true", {
    timeout: 20_000,
  });
});
