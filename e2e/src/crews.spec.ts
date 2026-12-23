// Crews end to end (PROTOCOL.md section 12d): two people on the built client, against the real API, the
// real session service and a real Postgres, from one finish to the next. It holds what no unit test
// can: that the titles play before anything is offered, that the invitation one of them starts is on
// the other's finish without a reload, and that a puzzle solved without somebody tells them who and
// how long and lets them into nothing (INV-6). Nothing waits for a time: each step waits for what a
// page says.

import { chromium, expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { SmokeHarness } from "./harness";
import { signedIn } from "./signedIn";

interface CrossyStore {
  readonly sync: string;
  readonly status: string;
  placeLetter(cell: number, value: string): void;
  renderValue(cell: number): string | null;
}
type Crossy = { __crossy?: { store: CrossyStore } };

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
  browser = await chromium.launch();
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

async function inRoom(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as Crossy).__crossy?.store.sync === "live",
  );
}
/** Fill the board from this page. */
async function solve(page: Page, row = "ABCDE"): Promise<void> {
  await inRoom(page);
  await page.evaluate((letters) => {
    const { store } = (window as unknown as Crossy).__crossy!;
    for (let cell = 0; cell < 25; cell += 1)
      store.placeLetter(cell, letters[cell % 5]!);
  }, row);
}
const solved = (page: Page): Promise<unknown> =>
  page.waitForFunction(
    () => (window as unknown as Crossy).__crossy?.store.status === "completed",
  );
/** New game: pick one of the puzzles, and start. */
async function start(page: Page, title: keyof typeof PUZZLES): Promise<string> {
  await page.getByRole("radio", { name: title }).check({ force: true });
  await button(page, "Start game").click();
  await page.waitForURL(/\/game\//);
  await inRoom(page);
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
    await inRoom(page);
  }
  // Two hands on it, so there are titles to give.
  await him.evaluate(() =>
    (window as unknown as Crossy).__crossy!.store.placeLetter(0, "A"),
  );
  await expect
    .poll(() =>
      her.evaluate(() =>
        (window as unknown as Crossy).__crossy!.store.renderValue(0),
      ),
    )
    .toBe("A");
  await solve(her);
  await solved(her);
  // The titles are a ceremony: nothing is offered over them.
  await expect(
    her.getByRole("heading", { name: "Solve another puzzle together?" }),
  ).toHaveCount(0);
  await expect(
    her.getByRole("heading", { name: "Solve another puzzle together?" }),
  ).toBeVisible({ timeout: 90_000 });
  await says(
    her,
    "Theo gets an invitation when you start. You can begin without waiting.",
  );

  await button(her, "Choose next puzzle").click();
  await expect(
    her.getByRole("radio", { name: /^Everyone from the last puzzle/ }),
  ).toBeChecked();
  const next = await start(her, "Second Breakfast");

  // His finish is still on screen. What she started comes to it, by itself.
  await says(him, "Maya started Second Breakfast");
  expect(gameOf(him)).toBe(room.gameId);
  // Seen here, so the count says nothing of it.
  await expect(count(him)).toHaveCount(0);
  await button(him, "Join puzzle").click();
  await him.waitForURL(new RegExp(next));

  // Joining a puzzle is not joining a crew. The question is held back while they solve, and comes back at
  // this finish, once the titles have played.
  await inRoom(him);
  await expect(count(him)).toHaveCount(0);
  await solve(her, PUZZLES["Second Breakfast"]);
  await expect(
    him.getByText("Maya invited you to a crew", { exact: true }).first(),
  ).toBeVisible({ timeout: 90_000 });
  expect(gameOf(him)).toBe(next);
  await expect(count(him)).toHaveCount(0);
  await button(him, "Join crew").click();
  await him.waitForURL(/\/crews\//);
  await expect(him.getByRole("heading", { level: 1 })).toHaveText("Maya");
  await says(her, "Solve another puzzle?");
});

test("away from a finish: a toast that stays, a count on a board, and home", async () => {
  const crew = new URL(him.url()).pathname;
  await him.goto(`${harness.webUrl}/puzzles`);
  await her.goto(`${harness.webUrl}${crew}`);
  await expect(her.getByRole("heading", { level: 1 })).toHaveText("Theo");
  await button(her, "Start a puzzle").click();
  await start(her, "Slow Burn");

  const toast = him.getByTestId("crew-stay");
  await expect(toast).toContainText("Maya started Slow Burn", {
    timeout: 45_000,
  });
  // On a board there is the count and nothing else.
  const other = await harness.createGame(undefined, {
    host: theo.token,
    other: maya.token,
  });
  await him.goto(`${harness.webUrl}/game/${other.gameId}`);
  await inRoom(him);
  await expect(count(him)).toBeVisible();
  await expect(toast).toHaveCount(0);
  await him.goto(`${harness.webUrl}/puzzles`);
  await button(him, "Hide. The invitation stays on your home page.").click();
  await expect(toast).toHaveCount(0);

  await count(him).click();
  const band = him.getByRole("region", { name: "Invitations" });
  await expect(band).toContainText("Maya started Slow Burn");
  await button(him, "Not now").click();
  await expect(band).toHaveCount(0);
  await says(him, "You chose Not now for Slow Burn");
  await button(him, "Undo").click();
  await expect(band).toContainText("Maya started Slow Burn");
});

test("INV-6: solved without him, he hears who and how long, and is let into nothing", async () => {
  const room = gameOf(her);
  await solve(her, PUZZLES["Slow Burn"]);
  await solved(her);
  await him.reload();
  const over = him.getByRole("region", { name: "While you were away" });
  await expect(over).toContainText("Slow Burn is solved");
  await expect(over).toContainText("Maya finished in under a minute.");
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
  await says(page, "Maya and Theo solve crosswords together.");
  await button(page, "Join crew").click();
  await page.waitForURL(/\/crews\//);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Maya and Theo",
  );
  await context.close();
});
