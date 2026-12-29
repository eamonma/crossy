// Inviting a crew to a puzzle that is already being solved (PROTOCOL.md section 12d, "Inviting a crew midway"),
// on the built client against the real API, the real session service and a real Postgres. Here because each of
// these needs a server that remembers: nobody hears before the time for Undo is over, the card on somebody
// else's home with how full the board is, a seat by it, the finish that knows whose the puzzle is, and the
// wrong crew put right. Which crews are offered and every sentence are the unit suites'.
//
// CROSSY_STILLS=<dir> also writes a still of each state there, at a phone's width and at a desk, light and
// dark, with the longest names the panel can hold.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { beenBefore, fill, live, solved } from "./room";
import { settle } from "./settle";
import { signedIn } from "./signedIn";

type Account = { readonly userId: string; readonly token: string };
const stills = process.env["CROSSY_STILLS"];
const harness = new SmokeHarness();
const errors: string[] = [];
let browser: Browser;
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({ features: ["crews"] });
  browser = await launchBrowser();
  if (stills) mkdirSync(stills, { recursive: true });
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});
test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

async function api<T>(
  who: Account,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const answer = await fetch(`${harness.apiUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${who.token}`,
      "content-type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await answer.text();
  if (!answer.ok)
    throw new Error(`${method} ${path}: ${answer.status} ${text}`);
  return (text === "" ? null : JSON.parse(text)) as T;
}
/** A crew of these people, all of them in it. */
async function crewOf(
  name: string | null,
  first: Account,
  ...others: Account[]
): Promise<string> {
  const { crew } = await api<{ crew: { crewId: string } }>(
    first,
    "POST",
    "/crews",
    { name },
  );
  const { link } = await api<{ link: string }>(
    first,
    "GET",
    `/crews/${crew.crewId}`,
  );
  for (const other of others)
    await api(other, "POST", "/crews/join", { token: link.split("/").at(-1) });
  return crew.crewId;
}
/** A room that these people have come into, of a crew or of none. */
async function room(
  title: string,
  row: string,
  crewId: string | null,
  host: Account,
  ...others: Account[]
): Promise<string> {
  const { puzzleId } = await harness.createPuzzle(host.token, {
    title,
    grid: Array.from({ length: 25 }, (_, cell) => row[cell % 5]!),
  });
  const { gameId, inviteCode } = await api<{
    gameId: string;
    inviteCode: string;
  }>(host, "POST", "/games", {
    puzzleId,
    ...(crewId !== null && { crewId }),
  });
  for (const other of others)
    await api(other, "POST", `/games/${gameId}/join`, { code: inviteCode });
  return gameId;
}
/** Somebody's page on a room, at its board. */
async function at(
  who: Account,
  gameId: string,
): Promise<[Page, BrowserContext]> {
  const context = await signedIn(browser, harness, who, errors);
  const page = await context.newPage();
  await beenBefore(page, gameId);
  await page.goto(`${harness.webUrl}/game/${gameId}`);
  await live(page);
  return [page, context];
}
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
/** Share this room, by the button at the right of the bar. */
async function share(page: Page): Promise<void> {
  await page.locator("[data-part=phase]").click();
  await expect(page.getByText("Share this room")).toBeVisible();
}
/** What it says of crews. */
const crews = (page: Page) =>
  page.locator("[data-slot=popover-content] section[aria-label=Crews]");
const has = async (who: Account, gameId: string) =>
  (
    await api<{ crew: { crewId: string } | null }>(
      who,
      "GET",
      `/games/${gameId}`,
    )
  ).crew?.crewId ?? null;

test("ten minutes in: the crew is invited once the time to undo it is over, somebody comes by the card, and the puzzle is the crew's", async () => {
  test.setTimeout(240_000);
  const [maya, theo, priya] = [
    await harness.account("Maya Lindqvist"),
    await harness.account("Theo Adeyemi"),
    await harness.account("Priya Raman"),
  ];
  const crewId = await crewOf("Sunday crew", maya, theo, priya);
  const gameId = await room("Tuesday Mini", "FGHIJ", null, maya, theo);
  const [her, hers] = await at(maya, gameId);
  const [him, his] = await at(theo, gameId);
  // Eight squares of twenty-five.
  await her.evaluate(() => {
    for (let cell = 0; cell < 8; cell += 1)
      window.__crossy!.store.placeLetter(cell, "FGHIJ"[cell % 5]!);
  });

  await share(him);
  await expect(crews(him)).toContainText(
    "Anyone in the crew can join until the puzzle is solved.",
  );
  await button(him, "Invite Sunday crew").click();
  await expect(crews(him)).toContainText("Inviting Sunday crew");
  await expect(button(him, "Undo")).toBeFocused();
  await button(him, "Undo").click();
  await expect(button(him, "Invite Sunday crew")).toBeFocused();
  await button(him, "Invite Sunday crew").click();
  await expect(crews(him)).toContainText("Inviting Sunday crew");
  expect(await has(maya, gameId)).toBeNull();
  await expect(crews(him)).toContainText("Sunday crew is invited.");
  expect(await has(maya, gameId)).toBe(crewId);
  // He did not start the puzzle, and she did. She reads it as she opens the panel.
  await expect(button(him, "Remove puzzle from crew…")).toHaveCount(0);
  await share(her);
  await expect(crews(her)).toContainText("Tuesday Mini is in Sunday crew.");
  await expect(button(her, "Remove puzzle from crew…")).toBeVisible();
  await her.keyboard.press("Escape");

  const theirs = await signedIn(browser, harness, priya, errors);
  const home = await theirs.newPage();
  await home.goto(harness.webUrl);
  await expect(
    home.getByText("Maya Lindqvist started Tuesday Mini"),
  ).toBeVisible();
  // The session writes the board down within five seconds, and home asks every thirty.
  await expect(
    home.getByText(/^For Sunday crew\..* About a third filled in\.$/),
  ).toBeVisible({ timeout: 45_000 });
  await button(home, "Join puzzle").click();
  await home.waitForURL(new RegExp(`/game/${gameId}`));
  await live(home);

  await fill(her, "FGHIJ");
  for (const page of [her, home]) await solved(page);
  const row = home.locator(".ec-page .crew-finish").first();
  await expect(row).toContainText("Solve another puzzle with Sunday crew?", {
    timeout: 60_000,
  });
  const page = await api<{ games: { gameId: string }[] }>(
    priya,
    "GET",
    `/crews/${crewId}`,
  );
  expect(page.games.map((game) => game.gameId)).toEqual([gameId]);
  for (const context of [hers, his, theirs]) await context.close();
});

test("the wrong crew: taken out from the room, the right one invited, and the one who was wanted by both has one card", async () => {
  test.setTimeout(240_000);
  const [maya, ines, priya] = [
    await harness.account("Maya Lindqvist"),
    await harness.account("Ines Duarte"),
    await harness.account("Priya Raman"),
  ];
  const office = await crewOf("Office crew", maya, ines, priya);
  const sunday = await crewOf("Sunday crew", maya, priya);
  const gameId = await room("Slow Burn", "KLMNO", office, maya);
  const [her, hers] = await at(maya, gameId);
  // By the room's name this time.
  await her.locator("[data-part=room-name]").click();
  await button(her, "Invite people").click();
  await expect(crews(her)).toContainText("Slow Burn is in Office crew.");
  await button(her, "Remove puzzle from crew…").click();
  await expect(her.getByRole("alertdialog")).toContainText(
    "Remove Slow Burn from Office crew?",
  );
  await button(her, "Remove puzzle").click();
  await expect(
    her.getByText("Slow Burn was removed from the crew."),
  ).toBeVisible();
  const list = async (who: Account) =>
    (
      await api<{ waiting: { crew: { crewId: string } }[] }>(
        who,
        "GET",
        "/invitations",
      )
    ).waiting.map((row) => row.crew.crewId);
  for (const who of [ines, priya]) expect(await list(who)).toEqual([]);

  await share(her);
  await expect(crews(her).getByRole("button")).toHaveCount(2);
  await button(her, "Invite Sunday crew").click();
  await expect(button(her, "Invite Office crew")).toBeDisabled();
  // Going out of the room is not Undo.
  await her.keyboard.press("Escape");
  await her.locator("[data-part=back]").click();
  await expect(her.getByText("Sunday crew is invited.")).toBeVisible();
  expect(await list(priya)).toEqual([sunday]);
  expect(await list(ines)).toEqual([]);
  await hers.close();
});

test("a still of each state", async () => {
  test.skip(stills === undefined, "CROSSY_STILLS names no folder");
  test.setTimeout(900_000);
  const maya = await harness.account("Maya Lindqvist");
  const theo = await harness.account("Theo Adeyemi");
  const priya = await harness.account("Priya Raman");
  const rest: Account[] = [];
  for (const name of [
    "Bartholomew Featherstonehaugh-Cholmondly",
    "Wolfeschlegelsteinhausenbergerdorff",
    "Maximiliana Konstantinopoulou",
    "Sam Okafor",
  ])
    rest.push(await harness.account(name));

  const shoot = async (
    name: string,
    gameId: string,
    act: (page: Page, context: BrowserContext) => Promise<void> = () =>
      Promise.resolve(),
    from: "share" | "name" = "share",
  ): Promise<void> => {
    for (const [width, height] of [
      [390, 844],
      [1280, 800],
    ] as const)
      for (const theme of ["light", "dark"] as const) {
        const [page, context] = await at(maya, gameId);
        await page.setViewportSize({ width, height });
        await page.evaluate(
          (to) => localStorage.setItem("crossy-theme", to),
          theme,
        );
        await page.emulateMedia({
          colorScheme: theme,
          reducedMotion: "reduce",
        });
        await page.reload();
        await live(page);
        if (from === "share") await share(page);
        else {
          await page.locator("[data-part=room-name]").click();
          await button(page, "Invite people").click();
        }
        await act(page, context);
        await settle(page);
        const panel = page.locator("[data-slot=popover-content]");
        if (await panel.isVisible()) {
          const box = (await panel.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
          expect(box.y + box.height).toBeLessThanOrEqual(height);
          expect(
            await panel.evaluate((it) => it.scrollWidth <= it.clientWidth),
          ).toBe(true);
        }
        await page.screenshot({
          path: `${stills}/${name}-${width}-${theme}.png`,
        });
        await context.close();
      }
  };
  const row = (page: Page) => crews(page);
  const press = async (page: Page, name: string) => {
    await button(page, name).click();
    await expect(button(page, "Undo")).toBeVisible();
  };

  const alone = await room("Loose Change", "UVWXY", null, maya, theo);
  await shoot("0-no-crew", alone);
  const sunday = await crewOf("Sunday crew", maya, theo, priya);
  await shoot("1-one-crew", alone, async (page) =>
    expect(row(page)).toBeVisible(),
  );
  await shoot(
    "2-one-crew-by-the-rooms-name",
    alone,
    async (page) => expect(row(page)).toBeVisible(),
    "name",
  );
  await shoot("3-pressed", alone, (page) => press(page, "Invite Sunday crew"));
  await shoot("4-undone", alone, async (page) => {
    await press(page, "Invite Sunday crew");
    await button(page, "Undo").click();
    await expect(button(page, "Invite Sunday crew")).toBeVisible();
  });
  await shoot("5-failed", alone, async (page, context) => {
    await context.route("**/invite", (route) => route.abort());
    await press(page, "Invite Sunday crew");
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await expect(row(page).getByRole("alert")).toBeVisible();
  });
  const takeOut = () =>
    api(maya, "DELETE", `/crews/${sunday}/games/${alone}`).catch(() => null);
  await shoot("6-invited", alone, async (page) => {
    await takeOut();
    await page.reload();
    await live(page);
    await share(page);
    await press(page, "Invite Sunday crew");
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await expect(row(page)).toContainText("Sunday crew is invited.");
  });
  await shoot("7-later-in-the-crew", alone, async (page) =>
    expect(row(page)).toContainText("Loose Change is in Sunday crew."),
  );
  await shoot("8-asks-before-removing", alone, async (page) => {
    await button(page, "Remove puzzle from crew…").click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
  });
  await takeOut();
  await crewOf("The Thursday night crossword and biscuit", maya, ...rest);
  await crewOf(null, maya, ...rest, priya);
  await shoot("9-three-crews", alone, async (page) =>
    expect(row(page).getByRole("button")).toHaveCount(3),
  );
  // On a small phone the panel scrolls, and its last button can be reached.
  const [small, smalls] = await at(maya, alone);
  await small.setViewportSize({ width: 320, height: 568 });
  await share(small);
  await expect(crews(small).getByRole("button")).toHaveCount(3);
  await button(small, "Party mode").scrollIntoViewIfNeeded();
  await expect(button(small, "Party mode")).toBeInViewport({ ratio: 1 });
  await small.screenshot({ path: `${stills}/9-three-crews-320-light.png` });
  await smalls.close();
  await shoot("10-three-crews-pressed", alone, (page) =>
    press(page, "Invite The Thursday night crossword and biscuit"),
  );
  const other = await harness.account("Wilhelmina Cholmondeley-Featherstone");
  const one = await crewOf(
    "The Thursday night crossword and biscuit",
    other,
    ...rest,
  );
  expect(one).not.toBe(sunday);
  const hosted = await room("Small Hours", "PQRST", null, rest[0]!, maya);
  await crewOf(null, rest[0]!, maya, rest[1]!, rest[2]!, priya);
  await shoot("11-long-names", hosted, async (page) =>
    expect(row(page)).toBeVisible(),
  );

  // The card on somebody else's home, with how full the board is.
  const full = await room("Tuesday Mini", "FGHIJ", null, maya, theo);
  const [her, hers] = await at(maya, full);
  await her.evaluate(() => {
    for (let cell = 0; cell < 13; cell += 1)
      window.__crossy!.store.placeLetter(cell, "FGHIJ"[cell % 5]!);
  });
  await api(maya, "POST", `/crews/${sunday}/games/${full}/invite`);
  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ] as const)
    for (const theme of ["light", "dark"] as const) {
      const context = await signedIn(browser, harness, priya, errors);
      const page = await context.newPage();
      await page.setViewportSize({ width, height });
      await page.addInitScript(
        (to) => localStorage.setItem("crossy-theme", to),
        theme,
      );
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto(harness.webUrl);
      await expect(page.getByText(/About half filled in\./)).toBeVisible({
        timeout: 45_000,
      });
      await settle(page);
      await page.screenshot({
        path: `${stills}/12-the-card-${width}-${theme}.png`,
      });
      await context.close();
    }
  await hers.close();
});
