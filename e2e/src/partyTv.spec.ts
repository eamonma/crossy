// The party TV, end to end (PROTOCOL.md §9a, §12b): real API, real session, Testcontainers Postgres
// and real Chromium on the BUILT web client. Two members and a TV at `/tv`, a screen seat with its
// own credential and no person's sign-in:
//
//   - the TV shows a code; a member types it into Show on a TV, one small dialog from the room's
//     door, where the sixth square sends; the dialog closes itself and the room's toast says the
//     rest; the TV opens the room as a seat and shows its lobby;
//   - a refused code stands in the dialog and the next key starts over; Use this screen instead
//     opens Party mode, whose row of controls leaves it;
//   - the room is solved; a member presses play and the TV screens the replay with the room,
//     naming who moved it, and paces the room with cues;
//   - the other member scrubs the log and the TV follows to where the scrub let go;
//   - a member disconnects the TV and it returns to the pairing screen;
//   - a TV's row of controls (Footlights) comes up for any key or a move of the mouse, says its
//     sound's state, asks before it takes the room off, goes away on Escape or six quiet seconds
//     with the cursor, and takes the room off itself, and the room stops listing it;
//   - a member on a phone shows a word on the TV from the word view: it rises out of the board on
//     a TV that screens the replay and on one refused the play log alike, the line on each phone
//     says who is showing it, Show again replays it and Close takes it down;
//   - the TV stages, the phones glance: while the room plays on the TV the phone keeps the board,
//     the one-line strip and the bar; the TV's board stands still on a wrong letter; at rest the
//     phone lifts that moment's word to the TV.
//
// With TV_STILLS set to a folder, the TV is captured at 1920 by 1080 in each state, and a second TV
// under Reduce Motion mid-screening; the phone at 390 px in each of its word states, and the
// shown word's TV recorded as a clip; Show on a TV's dialog in light and dark, in each state; and
// the TV's row of controls in each of its states. Chromium runs with no audio output: the TV's sound would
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

async function openRoom(
  page: Page,
  token: string,
  gameId = game.gameId,
): Promise<void> {
  await page.goto(
    `${harness.webUrl}/game/${gameId}` +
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

const entry = (page: Page) =>
  page.getByRole("dialog", { name: "Show on a TV" });
const toastCard = (page: Page) =>
  page.locator(".toast-card", {
    hasText: "The TV will show the room in a moment.",
  });

/** Open Show on a TV's dialog from the room's door. */
async function openEntry(page: Page): Promise<void> {
  await roomMenu(page).click();
  await page
    .locator("[data-part=show-on-tv]")
    .getByRole("button", { name: "Show on a TV" })
    .click();
  await expect(entry(page)).toBeVisible();
  await expect(entry(page).getByLabel("Code on the TV")).toBeFocused();
}

/** Show on a TV, from inside the room: the only way a room reaches a screen (§12b). The sixth
 * square sends; the dialog closes itself and the room's toast says the rest. */
async function showOnTv(page: Page, code: string): Promise<void> {
  await openEntry(page);
  await entry(page).getByLabel("Code on the TV").fill(code);
  await expect(entry(page)).toBeHidden({ timeout: 15_000 });
  await expect(toastCard(page)).toBeVisible();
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

/** The TV's seat, as it keeps it. */
const seatOf = async (tv: Page): Promise<string | undefined> =>
  (
    JSON.parse(
      (await tv.evaluate(() => localStorage.getItem("crossy.tv.seat"))) ?? "{}",
    ) as { seatId?: string }
  ).seatId;

for (const scheme of STILLS === undefined
  ? (["light"] as const)
  : (["light", "dark"] as const)) {
  test(`Show on a TV is one small dialog: a refused code stands, the next key starts over, the sixth square sends and it closes itself (${scheme})`, async () => {
    test.setTimeout(120_000);
    const tv = await context({ viewport: TV_VIEW });
    const a = await context({
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
    });
    await openRoom(a, game.hostToken);
    const code = await openTv(tv);

    // The door carries one row for TVs; Party mode is inside the dialog.
    await roomMenu(a).click();
    const door = a.locator("[data-part=show-on-tv]");
    await expect(
      door.getByRole("button", { name: "Show on a TV" }),
    ).toBeVisible();
    await expect(a.getByRole("button", { name: "Party mode" })).toHaveCount(0);
    await still(a, `30-entry-door-${scheme}`);
    await a.keyboard.press("Escape");

    await openEntry(a);
    const field = entry(a).getByLabel("Code on the TV");
    await expect(
      entry(a).getByRole("button", { name: "Use this screen instead" }),
    ).toBeVisible();
    // Five squares send nothing.
    await a.keyboard.type(code.slice(0, 4), { delay: 40 });
    await expect(field).toHaveValue(code.slice(0, 4));
    await still(a, `31-entry-typing-${scheme}`);

    // A code no TV shows: refused, it stands, quiet, with its one sentence.
    const wrong = code.startsWith("XYZ") ? "QRS479" : "XYZ479";
    await field.fill(wrong);
    const line = entry(a).locator("[data-part=tv-line]");
    await expect(line).toHaveText(
      "That code didn’t work. Check the TV and try again.",
    );
    await expect(field).toHaveValue(wrong);
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await still(a, `32-entry-refused-${scheme}`);

    // The next key starts over, and the sixth sends.
    await a.keyboard.type(code, { delay: 40 });
    await expect(line).toHaveText("The TV will show the room in a moment.");
    if (STILLS !== undefined)
      await a.screenshot({
        path: `${STILLS}/33-entry-accepted-${scheme}.png`,
      });
    // It holds a beat, then closes itself, and the room's toast says the rest.
    await expect(entry(a)).toBeHidden({ timeout: 5_000 });
    await expect(toastCard(a)).toBeVisible();
    if (STILLS !== undefined)
      await a.screenshot({ path: `${STILLS}/34-entry-closed-${scheme}.png` });
    await expect(tvRoot(tv)).toHaveAttribute("data-phase", "rest", {
      timeout: 30_000,
    });

    // The room's TVs stay in the door, with Disconnect.
    await roomMenu(a).click();
    await expect(door.getByText("Shown by you").first()).toBeVisible({
      timeout: 15_000,
    });
    await a.keyboard.press("Escape");

    // Use this screen instead: Party mode here, and its row of controls leaves it.
    await openEntry(a);
    await entry(a)
      .getByRole("button", { name: "Use this screen instead" })
      .click();
    await expect(a).toHaveURL(/party=1/);
    await expect(tvRoot(a)).toBeVisible({ timeout: 30_000 });
    await a.keyboard.press("ArrowDown");
    const controls = a.getByRole("toolbar", { name: "Controls" });
    await expect(controls).toHaveAttribute("data-up", "true");
    const leave = controls.getByRole("button", { name: "Leave party mode" });
    await leave.click();
    await expect(a).not.toHaveURL(/party=1/);
    await expect(roomMenu(a)).toBeVisible({ timeout: 30_000 });

    // Leave the room's TVs as they were, for the specs after this one (a room holds four).
    const seatId = await seatOf(tv);
    const res = await fetch(
      `${harness.apiUrl}/games/${game.gameId}/screens/${seatId}`,
      {
        method: "DELETE",
        headers: { authorization: `Bearer ${game.hostToken}` },
      },
    );
    expect(res.ok).toBe(true);
  });
}

test("a TV's row of controls comes up for any key or the mouse, and takes the room off the TV", async () => {
  test.setTimeout(120_000);
  const tv = await context({ viewport: TV_VIEW });
  const a = await context({ viewport: { width: 1440, height: 900 } });
  await openRoom(a, game.hostToken);
  await showOnTv(a, await openTv(tv));
  await expect(tvRoot(tv)).toHaveAttribute("data-phase", "rest", {
    timeout: 30_000,
  });
  const seatId = await seatOf(tv);

  // Arriving, one line says how to reach the controls, and the row is down.
  const hint = tv.locator("[data-part=tv-hint]");
  const controls = tv.getByRole("toolbar", { name: "Controls" });
  await expect(hint).toHaveText("Move the mouse or press a key for controls");
  await expect(hint).toHaveAttribute("data-shown", "true");
  await expect(controls).not.toHaveAttribute("data-up", "true");
  await still(tv, "40-controls-arrival-hint");

  // Six quiet seconds: the hint goes, and the cursor hides.
  await expect(hint).not.toHaveAttribute("data-shown", "true", {
    timeout: 10_000,
  });
  await expect(controls).toHaveAttribute("data-quiet", "true");
  await still(tv, "41-controls-at-rest");

  // Any key raises the row, lit on Sound; the cursor comes back.
  await tv.keyboard.press("ArrowDown");
  await expect(controls).toHaveAttribute("data-up", "true");
  await expect(controls).not.toHaveAttribute("data-quiet", "true");
  const sound = controls.getByRole("button", { name: /^Sound (on|off)$/ });
  await expect(sound).toBeFocused();
  await expect(sound).toHaveText("Sound on");
  await still(tv, "42-controls-up");

  // Sound says its state in its own key.
  await tv.keyboard.press("Enter");
  await expect(sound).toHaveText("Sound off");
  await still(tv, "43-controls-sound-off");
  await tv.keyboard.press("Enter");
  await expect(sound).toHaveText("Sound on");

  // Right, to Take the room off this TV (past Full screen, where the browser offers it). It asks
  // first, in the row, Keep showing lit.
  const off = controls.getByRole("button", {
    name: "Take the room off this TV",
  });
  for (
    let i = 0;
    i < 3 && !(await off.evaluate((b) => b === document.activeElement));
    i++
  )
    await tv.keyboard.press("ArrowRight");
  await expect(off).toBeFocused();
  await tv.keyboard.press("Enter");
  await expect(controls).toContainText("Take the room off this screen?");
  const keep = controls.getByRole("button", { name: "Keep showing" });
  await expect(keep).toBeFocused();
  await expect(keep).toHaveAttribute("data-at", "true");
  await still(tv, "44-controls-question");

  // Escape puts the question away, then the row.
  await tv.keyboard.press("Escape");
  await expect(off).toBeFocused();
  await tv.keyboard.press("Escape");
  await expect(controls).not.toHaveAttribute("data-up", "true");
  await still(tv, "45-controls-after-escape");

  // A move of the mouse raises it too, and six quiet seconds put it away with the cursor.
  await tv.mouse.move(600, 500);
  await tv.mouse.move(640, 520, { steps: 4 });
  await expect(controls).toHaveAttribute("data-up", "true");
  await expect(controls).not.toHaveAttribute("data-up", "true", {
    timeout: 10_000,
  });
  await expect(controls).toHaveAttribute("data-quiet", "true");

  // Take the room off: the question, Right to Disconnect, Enter.
  await tv.keyboard.press("ArrowDown");
  for (
    let i = 0;
    i < 3 && !(await off.evaluate((b) => b === document.activeElement));
    i++
  )
    await tv.keyboard.press("ArrowRight");
  await tv.keyboard.press("Enter");
  await tv.keyboard.press("ArrowRight");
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

/** Every screen in the room hears one more moment than the server picked: a wrong letter in
 * `cell`, put right at keystroke `fix`, named for `clue`. The server picks two moments on a 5 by
 * 5 (the opening and the finish); the staging needs a wrong state to stand still on. Every device
 * gets the same picks, so they agree on every row. */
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
