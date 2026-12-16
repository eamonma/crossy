// The party TV, end to end (PROTOCOL.md §9a, §12b): real API, real session, Testcontainers Postgres
// and real Chromium on the BUILT web client. Two members and a TV at `/tv`, a screen seat with its
// own credential and no person's sign-in:
//
//   - the TV shows a code; a member types it into Show on a TV in the room menu; the TV opens the
//     room as a seat and shows its lobby;
//   - the room is solved; a member presses play and the TV screens the replay with the room,
//     naming who moved it, and paces the room with cues;
//   - the other member scrubs the log and the TV follows to where the scrub let go;
//   - a member disconnects the TV and it returns to the pairing screen;
//   - a TV takes the room off itself with a remote's arrows and OK, and the room stops listing it;
//   - a member on a phone shows a word on the TV from the word view: it rises out of the board on
//     a TV that screens the replay and on one refused the play log alike, the line on each phone
//     says who is showing it, Show again replays it and Close takes it down.
//
// With TV_STILLS set to a folder, the TV is captured at 1920 by 1080 in each state, and a second TV
// under Reduce Motion mid-screening; the phone at 390 px in each of its word states, and the
// shown word's TV recorded as a clip. Chromium runs with no audio output: the TV's sound would
// otherwise hold the page to the audio clock in headless runs.

import { chromium, expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";
import { PINNED, settle } from "./settle";

interface CrossyStore {
  readonly sync: string;
  readonly status: string;
  renderValue(cell: number): string | null;
}

let harness: SmokeHarness;
let browser: Browser;
let game: CreatedGame;
const contexts: BrowserContext[] = [];
const STILLS = process.env["TV_STILLS"];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  // A container, two services and a migration: slow on a busy machine.
  test.setTimeout(300_000);
  harness = new SmokeHarness();
  await harness.start();
  browser = await chromium.launch({ args: ["--disable-audio-output"] });
  game = await harness.createGame();
  // Names, so the TV names who moved the replay as a room would see it.
  await name(game.hostToken, "Ada");
  await name(game.bToken, "Bo");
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

test.afterAll(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  await browser?.close();
  await harness?.stop();
});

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
  const code = (await squares.allTextContents()).join("");
  expect(code).toMatch(/^[3479A-HJ-NP-Z]{6}$/);
  return code;
}

async function openRoom(page: Page, token: string): Promise<void> {
  await page.goto(
    `${harness.webUrl}/game/${game.gameId}` +
      `?api=${encodeURIComponent(harness.apiUrl)}` +
      `&token=${encodeURIComponent(token)}`,
  );
  await page.waitForFunction(
    () =>
      (window as unknown as { __crossy?: { store: CrossyStore } }).__crossy
        ?.store.sync === "live",
    null,
    { timeout: 30_000 },
  );
}

const roomMenu = (page: Page) => page.locator("[data-part=room-name]").first();

/** Show on a TV, from inside the room: the only way a room reaches a screen (§12b). */
async function showOnTv(page: Page, code: string): Promise<void> {
  await roomMenu(page).click();
  const door = page.locator("[data-part=show-on-tv]");
  await door.getByRole("button", { name: "Show on a TV" }).click();
  await door.getByLabel("Code on the TV").fill(code);
  await door.getByRole("button", { name: "Show the room" }).click();
  await expect(door.getByRole("status")).toBeVisible();
  await page.keyboard.press("Escape");
}

const board = (page: Page): Promise<(string | null)[]> =>
  page.evaluate(() => {
    const s = (window as unknown as { __crossy?: { store: CrossyStore } })
      .__crossy?.store;
    return s ? Array.from({ length: 25 }, (_, i) => s.renderValue(i)) : [];
  });

async function solve(page: Page): Promise<void> {
  await page.locator("[data-testid=grid]").focus();
  for (let row = 0; row < 5; row++) {
    await page.keyboard.type("ABCDE", { delay: 30 });
    await expect
      .poll(() =>
        board(page).then((v) => v.slice(row * 5, row * 5 + 5).join("")),
      )
      .toBe("ABCDE");
    if (row < 4) await page.keyboard.press("Tab");
  }
}

/** The room's replay row as a member's store last heard it (its room feed replays the last
 * snapshot and notice to a new listener). */
const roomRow = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    type Frame = {
      type: string;
      row?: number;
      playback?: { row: number } | null;
    };
    const s = (
      window as unknown as {
        __crossy?: {
          store: { subscribeRoomFeed(fn: (f: Frame) => void): () => void };
        };
      }
    ).__crossy?.store;
    let row: number | null = null;
    s?.subscribeRoomFeed((f) => {
      if (f.type === "playback") row = f.row ?? null;
      else if (f.type === "snapshot") row = f.playback?.row ?? null;
    })();
    return row;
  });

const tvRoot = (page: Page) => page.locator(".tv").first();
const tvRow = async (page: Page): Promise<number> =>
  Number(await page.locator(".tv-screening-side").getAttribute("data-row"));

test("a TV pairs from the room, follows the replay, follows a scrub, and returns to pairing when disconnected", async () => {
  test.setTimeout(300_000);
  const tv = await context({ viewport: TV_VIEW });
  const code = await openTv(tv);
  await still(tv, "01-pairing");

  const a = await context({ viewport: { width: 1440, height: 900 } });
  const b = await context({ viewport: { width: 1440, height: 900 } });
  await openRoom(a, game.hostToken);
  await openRoom(b, game.bToken);

  // Hold the TV's first read of the game a moment, so the screen between the code being taken
  // and the room opening can be seen.
  let held = false;
  await tv.route(`${harness.apiUrl}/games/${game.gameId}`, async (route) => {
    if (!held) {
      held = true;
      await new Promise((r) => setTimeout(r, 2_500));
    }
    await route.continue();
  });
  await showOnTv(a, code);
  await expect(tvRoot(tv)).toHaveAttribute("data-tv-state", "opening", {
    timeout: 15_000,
  });
  await still(tv, "02-opening");

  // The TV is the room's, as a seat: its lobby, with the room's join QR (the invite code is
  // served to a seat in the lobby only).
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "lobby", {
    timeout: 30_000,
  });
  await expect(tv.locator(".tv-join .tv-qr")).toBeVisible();
  const seatToken = await tv.evaluate(() =>
    localStorage.getItem("crossy.tv.seat"),
  );
  expect(seatToken).not.toBeNull();
  // The seat never travels in a URL.
  expect(tv.url()).not.toContain(JSON.parse(seatToken as string).token);
  await still(tv, "03-lobby");

  // A second TV, under Reduce Motion, for its still.
  const calm = await context({ viewport: TV_VIEW, reducedMotion: "reduce" });
  if (STILLS !== undefined) {
    const calmCode = await openTv(calm);
    await showOnTv(a, calmCode);
    await expect(tvRoot(calm)).toHaveAttribute("data-phase", "lobby", {
      timeout: 30_000,
    });
  }

  // A reload reconnects without a new code.
  await tv.unroute(`${harness.apiUrl}/games/${game.gameId}`);
  await tv.reload();
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "lobby", {
    timeout: 30_000,
  });

  // The room is solved; the TV sees the finish live, then rests on the finished board.
  await solve(a);
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", /finish|rest/, {
    timeout: 30_000,
  });
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "rest", {
    timeout: 20_000,
  });

  // A member presses play: the TV screens the replay with the room and names who moved it.
  const play = a.locator(".er-play");
  await expect(play).toBeVisible({ timeout: 30_000 });
  await play.click();
  await expect(tvRoot(tv)).toHaveAttribute("data-screening", "playing", {
    timeout: 20_000,
  });
  await expect(tv.locator(".tv-mover")).toHaveText("Ada pressed play");
  if (STILLS !== undefined) {
    await expect(tvRoot(calm)).toHaveAttribute(
      "data-screening",
      /playing|paused/,
      { timeout: 20_000 },
    );
    await still(calm, "07-reduced-motion-screening");
  }
  await tv.waitForTimeout(1_500);
  await still(tv, "04-playing");

  // The other member scrubs the log forward: the TV follows to where the scrub let go, paused
  // with the room, and names them.
  const before = await tvRow(tv);
  const log = await b.locator(".ec-page").boundingBox();
  if (log === null) throw new Error("the log is not drawn");
  await b.mouse.move(log.x + log.width / 2, log.y + log.height / 2);
  // One step: the 5 by 5's log is short, and the scrub should leave the room mid-replay.
  await b.mouse.wheel(0, 120);
  await expect(tv.locator(".tv-mover")).toHaveText("Bo moved it", {
    timeout: 20_000,
  });
  // The TV rests exactly where the room was let go, in the shared row index, paused with it.
  const released = await roomRow(b);
  expect(released).not.toBeNull();
  expect(released as number).toBeGreaterThan(before);
  await expect.poll(() => tvRow(tv), { timeout: 20_000 }).toBe(released);
  await expect(tvRoot(tv)).toHaveAttribute("data-screening", "paused");
  await tv.waitForTimeout(1_500);
  await still(tv, "05-paused");

  // Play on to the end: Front row sees the room out.
  await a.locator(".er-play").click();
  await expect(tvRoot(tv)).toHaveAttribute("data-screening", "end", {
    timeout: 120_000,
  });
  await expect(tv.locator(".tv-front-row")).toBeVisible();
  await tv.waitForTimeout(1_500);
  await still(tv, "06-end");

  // A member disconnects the TV: within the session's re-read it is sent away, forgets its seat
  // and shows a new code.
  await roomMenu(a).click();
  const door = a.locator("[data-part=show-on-tv]");
  await door.getByRole("button", { name: "Disconnect" }).first().click();
  await a.keyboard.press("Escape");
  // Oldest first: the first TV listed is this one.
  await expect(tvRoot(tv)).toHaveAttribute("data-tv-state", "showing", {
    timeout: 60_000,
  });
  await expect(tv.locator(".tv-pair-lost")).toBeVisible();
  expect(
    await tv.evaluate(() => localStorage.getItem("crossy.tv.seat")),
  ).toBeNull();
});

test("a TV takes the room off itself from its corner with a remote's arrows and OK", async () => {
  test.setTimeout(120_000);
  const tv = await context({ viewport: TV_VIEW });
  const a = await context({ viewport: { width: 1440, height: 900 } });
  await openRoom(a, game.hostToken);
  await showOnTv(a, await openTv(tv));
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "rest", {
    timeout: 30_000,
  });
  const { seatId } = JSON.parse(
    (await tv.evaluate(() => localStorage.getItem("crossy.tv.seat"))) ?? "{}",
  ) as { seatId?: string };
  await still(tv, "08-disconnect");
  // An arrow lands on Sound; the right arrow goes on to Disconnect….
  await tv.keyboard.press("ArrowDown");
  await tv.keyboard.press("ArrowRight");
  await expect(tv.locator(".tv-leave")).toBeFocused();
  await still(tv, "09-disconnect-focused");
  // One OK only asks, on Keep showing; the left arrow and OK disconnect.
  await tv.keyboard.press("Enter");
  await expect(tv.locator(".tv-leave-ask")).toBeVisible();
  await still(tv, "10-disconnect-ask");
  await tv.keyboard.press("ArrowLeft");
  await tv.keyboard.press("Enter");
  await expect(tvRoot(tv)).toHaveAttribute("data-tv-state", "showing", {
    timeout: 15_000,
  });
  await expect(tv.locator(".tv-pair-lost")).toHaveCount(0);
  expect(
    await tv.evaluate(() => localStorage.getItem("crossy.tv.seat")),
  ).toBeNull();
  await still(tv, "11-pairing-after-disconnect");
  const listed = await fetch(`${harness.apiUrl}/games/${game.gameId}/screens`, {
    headers: { authorization: `Bearer ${game.hostToken}` },
  }).then((r) => r.json() as Promise<{ screens: { seatId: string }[] }>);
  expect(seatId).toBeDefined();
  expect(listed.screens.map((x) => x.seatId)).not.toContain(seatId);
});

/** Open a word from the clue list, as a person would. */
async function openWord(page: Page, name: string): Promise<void> {
  await page.locator(".er-clues").click();
  const list = page.getByRole("region", { name: "Clues" });
  await expect(list).toBeVisible();
  await list.getByRole("button", { name: new RegExp(`^${name}\\. `) }).click();
  await expect(list).toHaveCount(0);
  await expect(page.locator(".ec-close")).toHaveAttribute(
    "aria-label",
    `Close ${name}`,
  );
}

test("a member shows a word on the TV from a phone, shows it again, and closes it", async () => {
  test.setTimeout(240_000);
  const tv = await context({
    viewport: TV_VIEW,
    ...(STILLS === undefined
      ? {}
      : { recordVideo: { dir: `${STILLS}/clip`, size: TV_VIEW } }),
  });
  // A second TV the server refuses the play log: it has no screening, and still shows the word.
  const bare = await context({ viewport: TV_VIEW });
  await bare.route(`**/games/${game.gameId}/keystrokes*`, (route) =>
    route.fulfill({ status: 403, body: "{}" }),
  );
  const phone = await context({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const other = await context({ viewport: { width: 1440, height: 900 } });
  await openRoom(phone, game.hostToken);
  await openRoom(other, game.bToken);
  await showOnTv(other, await openTv(tv));
  await showOnTv(other, await openTv(bare));
  for (const t of [tv, bare])
    await expect(tvRoot(t)).toHaveAttribute("data-phase", "rest", {
      timeout: 30_000,
    });

  // The word view offers Show on TV, named for the word.
  await openWord(phone, "1 Across");
  const show = phone.getByRole("button", { name: "Show 1 Across on the TV" });
  await expect(show).toHaveText("Show on TV");
  await still(phone, "20-phone-word-detail-show-on-tv");

  // Show: both TVs lift the word, name it and who showed it; the phones say who is showing it.
  await show.click();
  for (const t of [tv, bare]) {
    await expect(tvRoot(t)).toHaveAttribute("data-word", "true", {
      timeout: 20_000,
    });
    await expect(t.locator(".tv-word-label")).toHaveText("1 Across");
    await expect(t.locator(".tv-word-by")).toHaveText("Shown by Ada");
    await expect(t.locator(".tv-lifted")).toBeVisible();
  }
  await expect(phone.locator("[data-part=shown-word]")).toHaveText(
    "You’re showing 1 Across",
  );
  await expect(other.locator("[data-part=shown-word]")).toHaveText(
    "Ada is showing 1 Across",
  );
  // The TV that cannot screen holds the finished answer, with no tries.
  await expect(bare.locator(".tv-lifted")).toHaveAttribute(
    "data-phase",
    "held",
    { timeout: 10_000 },
  );
  await expect(bare.locator(".tv-lifted-sq text").last()).toHaveText("E");
  await expect(tv.locator(".tv-lifted")).toHaveAttribute("data-phase", "held", {
    timeout: 30_000,
  });
  await still(phone, "21-phone-sender-line");
  await still(other, "22-member-other-line");
  await still(tv, "23-tv-word-held");
  await still(bare, "24-tv-no-screening-word");

  // The other member's line opens the word on their screen.
  await other.locator("[data-part=shown-word]").click();
  await expect(other.locator(".ec-close")).toHaveAttribute(
    "aria-label",
    "Close 1 Across",
  );

  // Show again: the screening TV plays the word's tries again, without rising again.
  const again = phone.getByRole("button", {
    name: "Show 1 Across on the TV again",
  });
  await expect(again).toHaveText("Show again");
  await still(phone, "25-phone-word-up-show-again-close");
  await again.click();
  await expect(tv.locator(".tv-lifted")).toHaveAttribute(
    "data-phase",
    /lead|tries/,
    { timeout: 10_000 },
  );
  await expect(tv.locator(".tv-lifted")).toHaveAttribute("data-phase", "held", {
    timeout: 30_000,
  });

  // Close: the word goes back into the board on both TVs, and the sender's line says so.
  await phone.getByRole("button", { name: "Close 1 Across on the TV" }).click();
  for (const t of [tv, bare]) {
    await expect(tvRoot(t)).not.toHaveAttribute("data-word", "true", {
      timeout: 20_000,
    });
    await expect(t.locator(".tv-lifted")).toHaveCount(0, { timeout: 10_000 });
  }
  await expect(phone.locator(".remote-line")).toHaveText("You closed the word");
  await expect(show).toBeVisible();
  await still(phone, "26-phone-after-close");
  await still(tv, "27-tv-after-close");
});
