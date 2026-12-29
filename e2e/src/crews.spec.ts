// Crews end to end (PROTOCOL.md section 12d): two people on the built client, against the real API, the
// real session service and a real Postgres, from one finish to the next. It holds what no unit test
// can: that the titles play before anything is offered, that the invitation one of them starts is on
// the other's finish without a reload, and that a puzzle solved without somebody tells them who and
// how long and lets them into nothing (INV-6). Nothing waits for a time: each step waits for what a
// page says.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { signedIn } from "./signedIn";
import { fill, live, solved } from "./room";

/** Her puzzles, by the word in each of their five rows. Two alike would be one puzzle. */
const PUZZLES = { "Second Breakfast": "FGHIJ", "Slow Burn": "KLMNO" } as const;

const harness = new SmokeHarness();
let browser: Browser;
let maya: { userId: string; token: string };
let theo: { userId: string; token: string };
let hers: BrowserContext;
let his: BrowserContext;
let her: Page;
let him: Page;
const errors: string[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({ features: ["crews"] });
  maya = await harness.account("Maya Lindqvist");
  theo = await harness.account("Theo Adeyemi");
  for (const [title, row] of Object.entries(PUZZLES))
    await harness.createPuzzle(maya.token, {
      title,
      grid: Array.from({ length: 25 }, (_, cell) => row[cell % 5]!),
    });
  browser = await launchBrowser();
  [hers, his] = [
    await signedIn(browser, harness, maya, errors),
    await signedIn(browser, harness, theo, errors),
  ];
  [her, him] = [await hers.newPage(), await his.newPage()];
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});
test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const says = (page: Page, text: string) =>
  expect(page.getByText(text, { exact: true }).first()).toBeVisible({
    // The invitation is asked for every ten seconds at a finish and every thirty elsewhere.
    timeout: 45_000,
  });
/** The way home that says how many are waiting. */
const count = (page: Page) =>
  page.getByRole("button", { name: /^\d+ invitations? on your home page/ });
const gameOf = (page: Page): string =>
  new URL(page.url()).pathname.split("/")[2]!;

/** Fill the board from this page. */
async function solve(page: Page, row?: string): Promise<void> {
  await live(page);
  await fill(page, row);
}
/** New game: pick one of the puzzles, and start. */
async function start(page: Page, title: keyof typeof PUZZLES): Promise<string> {
  await button(page, "Change puzzle").click();
  await page.getByRole("radio", { name: title }).click();
  await button(page, "Start game").click();
  await page.waitForURL(/\/game\//);
  await live(page);
  return gameOf(page);
}

test("from one finish to the next: one asks, the other is asked where they are, and they are a crew", async () => {
  test.setTimeout(240_000);
  const room = await harness.createGame(undefined, {
    host: maya.token,
    other: theo.token,
  });
  for (const page of [her, him]) {
    await page.goto(`${harness.webUrl}/game/${room.gameId}`);
    await live(page);
  }
  // Two hands on it, so there are titles to give.
  await him.evaluate(() => window.__crossy!.store.placeLetter(0, "A"));
  await expect
    .poll(() => her.evaluate(() => window.__crossy!.store.renderValue(0)))
    .toBe("A");
  await solve(her);
  await solved(her);
  // The titles are a ceremony: nothing is offered over them.
  await expect(
    her.getByRole("heading", { name: "Make a crew with Theo Adeyemi?" }),
  ).toHaveCount(0);
  await expect(
    her.getByRole("heading", { name: "Make a crew with Theo Adeyemi?" }),
  ).toBeVisible({ timeout: 90_000 });
  await expect(button(her, "Make a crew")).toBeVisible();

  await button(her, "Choose next puzzle").click();
  await expect(
    her.getByRole("radio", { name: /^Everyone from the last puzzle/ }),
  ).toBeChecked();
  const next = await start(her, "Second Breakfast");

  // His finish is still on screen. What she started comes to it, by itself.
  await says(him, "Maya Lindqvist started Second Breakfast");
  expect(gameOf(him)).toBe(room.gameId);
  // Seen here, so the count says nothing of it.
  await expect(count(him)).toHaveCount(0);
  await button(him, "Join puzzle").click();
  await him.waitForURL(new RegExp(next));

  // Joining a puzzle is not joining a crew. The question is held back while they solve, and comes back at
  // this finish, once the titles have played.
  await live(him);
  await expect(count(him)).toHaveCount(0);
  await solve(her, PUZZLES["Second Breakfast"]);
  await expect(
    him
      .getByText("Maya Lindqvist invited you to a crew", { exact: true })
      .first(),
  ).toBeVisible({ timeout: 90_000 });
  expect(gameOf(him)).toBe(next);
  await expect(count(him)).toHaveCount(0);
  await button(him, "Join crew").click();
  await him.waitForURL(/\/crews\//);
  await expect(him.getByRole("heading", { level: 1 })).toHaveText(
    "Maya Lindqvist",
  );
  await says(her, "Solve another puzzle with Theo Adeyemi?");
  // It is a row of the log, with one way on and nothing to put away.
  await expect(
    her.locator(".ec-page .crew-finish").last().getByRole("button"),
  ).toHaveText(["Choose next puzzle"]);
  // She started this one with the crew, so the way to take it out is hers.
  await says(her, "Second Breakfast is in your crew with Theo Adeyemi.");
});

test("away from a finish: a toast that stays, a count on a board, and home", async () => {
  const crew = new URL(him.url()).pathname;
  await him.goto(`${harness.webUrl}/puzzles`);
  await her.goto(`${harness.webUrl}${crew}`);
  await expect(her.getByRole("heading", { level: 1 })).toHaveText(
    "Theo Adeyemi",
  );
  await button(her, "Start a puzzle").click();
  await start(her, "Slow Burn");

  const toast = him.getByTestId("crew-stay");
  await expect(toast).toContainText("Maya Lindqvist started Slow Burn", {
    timeout: 45_000,
  });
  // On a board there is the count and nothing else.
  const other = await harness.createGame(undefined, {
    host: theo.token,
    other: maya.token,
  });
  await him.goto(`${harness.webUrl}/game/${other.gameId}`);
  await live(him);
  await expect(count(him)).toBeVisible();
  await expect(toast).toHaveCount(0);
  await him.goto(`${harness.webUrl}/puzzles`);
  await button(him, "Hide. The invitation stays on your home page.").click();
  await expect(toast).toHaveCount(0);

  await count(him).click();
  const band = him.getByRole("region", { name: "Invitations" });
  await expect(band).toContainText("Maya Lindqvist started Slow Burn");
  await button(him, "Not now").click();
  await expect(band).toHaveCount(0);
  await says(him, "You chose Not now for Slow Burn");
  await button(him, "Undo").click();
  await expect(band).toContainText("Maya Lindqvist started Slow Burn");
});

test("INV-6: solved without him, he hears who and how long, and is let into nothing", async () => {
  const room = gameOf(her);
  // Away before she solves. A page of his that is still open could hear of the end by itself, say so, and
  // have nothing left to say: it is said once. His Undo has to have arrived first.
  await expect
    .poll(async () => {
      const answer = await fetch(`${harness.apiUrl}/invitations`, {
        headers: { authorization: `Bearer ${theo.token}` },
      });
      const { waiting } = (await answer.json()) as {
        waiting: { game: { gameId: string } | null }[];
      };
      return waiting.map((one) => one.game?.gameId);
    })
    .toContain(room);
  await him.goto("about:blank");
  await solve(her, PUZZLES["Slow Burn"]);
  await solved(her);
  await him.goto(`${harness.webUrl}/`);
  const over = him.getByRole("region", { name: "While you were away" });
  await expect(over).toContainText("Slow Burn is solved");
  await expect(over).toContainText(
    "Maya Lindqvist finished in under a minute.",
  );
  await expect(button(him, "Join puzzle")).toHaveCount(0);
  await over.getByRole("button", { name: "Done" }).click();
  await expect(over).toHaveCount(0);
  const view = await fetch(`${harness.apiUrl}/games/${room}`, {
    headers: { authorization: `Bearer ${theo.token}` },
  });
  expect(view.status).toBe(403);
});

test("a crew's link: a page of its own that names nobody to a chat, and a chair for whoever opens it", async () => {
  await hers.grantPermissions(["clipboard-read", "clipboard-write"]);
  await her.goto(`${harness.webUrl}/`);
  await her.getByTestId("crew-card").first().click();
  await button(her, "Copy crew link").click();
  await says(her, "Copied");
  const link = await her.evaluate(() => navigator.clipboard.readText());
  const path = new URL(link).pathname;
  expect(path).toMatch(/^\/crew\/[\w-]{22}$/);

  const head = await (await fetch(`${harness.webUrl}${path}`)).text();
  expect(head).toContain("You’re invited to a crew on Crossy");
  expect(head).toContain('content="noindex"');
  expect(head).not.toContain("Maya");

  const lena = await harness.account("Lena Hoffmann");
  const context = await signedIn(browser, harness, lena, errors);
  const page = await context.newPage();
  await page.goto(`${harness.webUrl}${path}`);
  await says(
    page,
    "Maya Lindqvist and Theo Adeyemi solve crosswords together.",
  );
  await button(page, "Join crew").click();
  await page.waitForURL(/\/crews\//);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Maya Lindqvist and Theo Adeyemi",
  );
  await context.close();
});

test("a crew of two and somebody who came by the room's link: added at the finish, and in the crew", async () => {
  test.setTimeout(240_000);
  const [ines, omar, oskar] = [
    await harness.account("Ines Duarte"),
    await harness.account("Omar Haddad"),
    await harness.account("Oskar Berg"),
  ];
  const api = async <T>(
    who: { token: string },
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> => {
    const answer = await fetch(`${harness.apiUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${who.token}`,
        "content-type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    expect(answer.ok).toBe(true);
    return (await answer.json()) as T;
  };
  const { crew } = await api<{ crew: { crewId: string } }>(
    ines,
    "POST",
    "/crews",
    {},
  );
  const { link } = await api<{ link: string }>(
    ines,
    "GET",
    `/crews/${crew.crewId}`,
  );
  await api(omar, "POST", "/crews/join", { token: link.split("/").at(-1) });
  await harness.createPuzzle(ines.token, {
    title: "Slow Burn",
    grid: Array.from(
      { length: 25 },
      (_, cell) => PUZZLES["Slow Burn"][cell % 5]!,
    ),
  });

  const contexts = [
    await signedIn(browser, harness, ines, errors),
    await signedIn(browser, harness, oskar, errors),
  ];
  const [host, guest] = [
    await contexts[0]!.newPage(),
    await contexts[1]!.newPage(),
  ];
  await host.goto(`${harness.webUrl}/crews/${crew.crewId}`);
  await button(host, "Start the first puzzle").click();
  await start(host, "Slow Burn");
  // The crew's own room, and he has its link and is not in the crew.
  await guest.goto(host.url());
  await live(guest);
  await solve(host, PUZZLES["Slow Burn"]);
  await solved(guest);

  await expect(
    host.getByRole("heading", {
      name: "Add Oskar Berg to your crew with Omar Haddad?",
    }),
  ).toBeVisible({ timeout: 90_000 });
  // He is told nothing of a crew he is not in.
  await expect(
    guest.getByRole("heading", { name: "Make a crew with Ines Duarte?" }),
  ).toBeVisible({ timeout: 90_000 });
  await expect(guest.getByText("Omar")).toHaveCount(0);

  await button(host, "Add Oskar Berg").click();
  await expect(
    host.getByRole("heading", {
      name: "Solve another puzzle with Omar Haddad and Oskar Berg?",
    }),
  ).toBeVisible();
  await expect(button(host, "Choose next puzzle")).toBeFocused();

  await says(guest, "Ines Duarte invited you to a crew");
  await button(guest, "Join crew").click();
  await guest.waitForURL(new RegExp(crew.crewId));
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText(
    "Ines Duarte and Omar Haddad",
  );
  for (const context of contexts) await context.close();
});
