// The party TV's Roll call, end to end: real API, real session, Testcontainers Postgres and real
// Chromium on the BUILT web client. A paired TV and four members, three of whom arrive after the
// TV opened the room (as people do at a party: the TV goes up first). Each person's row in the roll
// carries the clue they are on, whether they typed or only moved, at once, after a minute of their
// own quiet (resting, still named), after the TV reloads, and after the session redeploys, including
// the host who sat still through it. The TV once memoized the roster by identity while the store changed
// it in place, so anyone who arrived after the TV's snapshot was a name alone until a reload.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";
import { PINNED } from "./settle";

let harness: SmokeHarness;
let browser: Browser;
let game: CreatedGame;
const contexts: BrowserContext[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  harness = new SmokeHarness();
  await harness.start();
  browser = await launchBrowser(["--disable-audio-output"]);
  game = await harness.createGame();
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

async function page(viewport = { width: 1440, height: 900 }): Promise<Page> {
  const c = await browser.newContext({ ...PINNED, viewport });
  contexts.push(c);
  return c.newPage();
}

async function openRoom(p: Page, token: string): Promise<void> {
  await p.goto(
    `${harness.webUrl}/game/${game.gameId}` +
      `?api=${encodeURIComponent(harness.apiUrl)}` +
      `&token=${encodeURIComponent(token)}`,
  );
  await p.waitForFunction(
    () =>
      (window as unknown as { __crossy?: { store: { sync: string } } }).__crossy
        ?.store.sync === "live",
    null,
    { timeout: 30_000 },
  );
}

async function pairTv(tv: Page, member: Page): Promise<void> {
  await tv.goto(
    `${harness.webUrl}/tv?api=${encodeURIComponent(harness.apiUrl)}`,
  );
  const squares = tv.locator(".tv-code-group");
  await expect(squares).toHaveCount(2);
  await expect(tv.locator(".tv")).toHaveAttribute("data-tv-state", "showing");
  const code = (await squares.allTextContents()).join("");
  await member.locator("[data-part=room-name]").first().click();
  await member
    .locator("[data-part=show-on-tv]")
    .getByRole("button", { name: "Show on a TV" })
    .click();
  const dialog = member.getByRole("dialog", { name: "Show on a TV" });
  await dialog.getByLabel("Code on the TV").fill(code);
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(tv.locator(".tv").first()).toHaveAttribute(
    "data-phase",
    "lobby",
    { timeout: 30_000 },
  );
}

/** Each roll row as the TV draws it: the name, where they are (null: a name only), and whether
 * the row rests. */
const roll = (tv: Page) =>
  tv.evaluate(() =>
    Array.from(document.querySelectorAll(".tv-roll-list .tv-roll-row"))
      .filter((li) => !li.classList.contains("tv-roll-seat"))
      .map((li) => ({
        name: li.querySelector(".tv-roll-name")?.textContent ?? "",
        where:
          Array.from(li.querySelectorAll(".tv-roll-where"))
            .map((s) => s.textContent)
            .join("") || null,
        rest: li.hasAttribute("data-rest"),
      })),
  );

/** Move `n` clues on with Tab, from the room's opening square. */
async function moveTo(p: Page, n: number): Promise<void> {
  await p.locator("[data-testid=grid]").focus();
  for (let i = 0; i < n; i++) await p.keyboard.press("Tab");
}

test("every person present shows their clue in the roll, typed or only moved, lit, resting, after a reload and after a redeploy", async () => {
  test.setTimeout(400_000);
  const ada = await page();
  await name(game.hostToken, "Ada");
  await openRoom(ada, game.hostToken);
  const tv = await page({ width: 1920, height: 1080 });
  await pairTv(tv, ada);

  // Three more arrive after the TV opened the room.
  await name(game.bToken, "Bo");
  const cyToken = await harness.joinGame(game);
  await name(cyToken, "Cy");
  const deeToken = await harness.joinGame(game);
  await name(deeToken, "Dee");
  const bo = await page();
  const cy = await page();
  const dee = await page();
  await openRoom(bo, game.bToken);
  await openRoom(cy, cyToken);
  await openRoom(dee, deeToken);

  // Ada, Bo and Cy each take a clue and type; Dee only moves.
  await moveTo(ada, 0);
  await ada.keyboard.type("A");
  await moveTo(bo, 1);
  await bo.keyboard.type("B");
  await moveTo(cy, 2);
  await cy.keyboard.type("C");
  await moveTo(dee, 3);

  const tvRoot = tv.locator(".tv").first();
  await expect(tvRoot).toHaveAttribute("data-mode", "roll", {
    timeout: 15_000,
  });
  const everyone = ["Ada", "Bo", "Cy", "Dee"];
  const placed = async (): Promise<string[]> =>
    (await roll(tv))
      .filter((r) => r.where !== null)
      .map((r) => r.name)
      .sort();
  await expect.poll(placed, { timeout: 10_000 }).toEqual(everyone);

  // A minute of quiet for Bo, Cy and Dee while Ada keeps the room from stalling: their rows rest
  // and keep their clues.
  for (let i = 0; i < 4; i++) {
    await ada.waitForTimeout(18_000);
    await ada.keyboard.type("A");
  }
  await expect(tvRoot).toHaveAttribute("data-mode", "roll");
  const idle = await roll(tv);
  expect(
    idle
      .filter((r) => r.where !== null)
      .map((r) => r.name)
      .sort(),
  ).toEqual(everyone);
  for (const who of ["Bo", "Cy", "Dee"])
    expect(idle.find((r) => r.name === who)?.rest).toBe(true);

  // The TV reloads: the roll knows everyone again from the room's snapshot.
  await tv.reload();
  await ada.keyboard.type("A");
  await expect(tvRoot).toHaveAttribute("data-mode", "roll", {
    timeout: 30_000,
  });
  await expect.poll(placed, { timeout: 10_000 }).toEqual(everyone);

  // Ada moves off the word she typed in, so her cursor and her letters name different clues: from
  // here on, the roll can place her on this clue only from her cursor.
  const where = async (who: string): Promise<string | null> =>
    (await roll(tv)).find((r) => r.name === who)?.where ?? null;
  /** Press Tab on `p` until the TV places `person` somewhere new: a row that is briefly empty (the
   * TV reconnecting) is not a move. */
  const moveOn = async (p: Page, person: string): Promise<string> => {
    const was = await where(person);
    await expect
      .poll(
        async () => {
          await p.keyboard.press("Tab");
          const now = await where(person);
          return now !== null && now !== was;
        },
        { timeout: 30_000, intervals: [1_000] },
      )
      .toBe(true);
    return (await where(person)) ?? "";
  };
  const adaWas = await moveOn(ada, "Ada");

  // The session redeploys with the phones away and forgets every cursor. Ada's phone stays open
  // and she sits still: it puts her back on her clue itself once it reconnects. The others return
  // one by one and are placed again without a reload.
  for (const p of [bo, cy, dee]) await p.goto("about:blank");
  await harness.restartSession();
  await openRoom(bo, game.bToken);
  await openRoom(cy, cyToken);
  await openRoom(dee, deeToken);
  await moveTo(bo, 1);
  await bo.keyboard.type("B");
  await moveTo(cy, 2);
  await moveTo(dee, 3);
  // Ada's phone may still be walking its reconnect backoff (PROTOCOL.md section 7).
  await expect
    .poll(async () => ({ placed: await placed(), ada: await where("Ada") }), {
      timeout: 30_000,
    })
    .toEqual({ placed: everyone, ada: adaWas });

  // And a move after the redeploy reaches the TV live.
  await moveOn(ada, "Ada");
  await expect.poll(placed, { timeout: 10_000 }).toEqual(everyone);
});
