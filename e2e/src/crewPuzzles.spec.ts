// A solved puzzle joining a crew at its finish and being taken out again (PROTOCOL.md section 12d, "At a
// finish"), on the built client against the real API and a real Postgres. Here because each of these needs a
// server that remembers: a press that lost to another crew's, the same row on somebody else's screen, and
// the crew's own page. Which crews are offered and every sentence are the unit suites'.
//
// CROSSY_STILLS=<dir> also writes a still of each state there, at a phone's width and at a desk, light and
// dark, with the longest names the page can hold.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { fill, live, solved } from "./room";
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
/** A room of no crew that these two have solved. */
async function solvedRoom(
  title: string,
  row: string,
  host: Account,
  other: Account,
): Promise<string> {
  const { puzzleId } = await harness.createPuzzle(host.token, {
    title,
    grid: Array.from({ length: 25 }, (_, cell) => row[cell % 5]!),
  });
  const { gameId, inviteCode } = await api<{
    gameId: string;
    inviteCode: string;
  }>(host, "POST", "/games", { puzzleId });
  await api(other, "POST", `/games/${gameId}/join`, { code: inviteCode });
  const context = await signedIn(browser, harness, host, errors);
  const page = await context.newPage();
  await page.goto(`${harness.webUrl}/game/${gameId}`);
  await live(page);
  await fill(page, row);
  await solved(page);
  await context.close();
  return gameId;
}
/** The finished room as somebody comes back to it, at rest. */
async function finish(
  who: Account,
  gameId: string,
): Promise<[Page, BrowserContext]> {
  const context = await signedIn(browser, harness, who, errors);
  const page = await context.newPage();
  await page.goto(`${harness.webUrl}/game/${gameId}`);
  return [page, context];
}
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
/** The puzzle's own row, above the next one. */
const row = (page: Page) => page.locator(".ec-page .crew-finish").first();
const titled = (page: Page, name: string) =>
  expect(row(page).getByRole("heading")).toHaveText(name, { timeout: 60_000 });

test("one crew: added, undone, added again, and taken out from the crew's own list", async () => {
  test.setTimeout(240_000);
  const [maya, theo, priya] = [
    await harness.account("Maya Lindqvist"),
    await harness.account("Theo Adeyemi"),
    await harness.account("Priya Raman"),
  ];
  const crewId = await crewOf("Sunday crew", maya, theo, priya);
  const gameId = await solvedRoom("Tuesday Mini", "FGHIJ", maya, theo);
  const [her, hers] = await finish(maya, gameId);
  const [him, his] = await finish(theo, gameId);
  await titled(her, "Add Tuesday Mini to Sunday crew?");
  await expect(row(her)).toContainText(
    "Priya Raman will see who solved which squares. No letters.",
  );
  await button(her, "Add puzzle to Sunday crew").click();
  await titled(her, "Tuesday Mini is in Sunday crew.");
  await expect(button(her, "Undo")).toBeFocused();
  await button(her, "Undo").click();
  await titled(her, "Add Tuesday Mini to Sunday crew?");
  await button(her, "Add puzzle to Sunday crew").click();
  await titled(her, "Tuesday Mini is in Sunday crew.");

  // He was there too. He finds it where she put it as he comes back to his page, and can take it out.
  await titled(him, "Add Tuesday Mini to Sunday crew?");
  await him.evaluate(() => window.dispatchEvent(new Event("focus")));
  await titled(him, "Tuesday Mini is in Sunday crew.");
  await expect(button(him, "Remove puzzle from crew…")).toBeVisible();

  // Somebody who was not there reads it in the crew, and has no way to take it out.
  const [there, theirs] = [
    await his.newPage(),
    await signedIn(browser, harness, priya, errors),
  ];
  const absent = await theirs.newPage();
  for (const page of [there, absent]) {
    await page.goto(`${harness.webUrl}/crews/${crewId}`);
    const list = button(page, "Show a list of solved puzzles");
    const alone = page.getByText("Tuesday Mini").first();
    await expect(list.or(alone).first()).toBeVisible();
    if (await list.isVisible()) await list.click();
    await expect(alone).toBeVisible();
  }
  await expect(button(absent, "Remove Tuesday Mini from crew…")).toHaveCount(0);
  await button(there, "Remove Tuesday Mini from crew…").click();
  await expect(there.getByRole("alertdialog")).toContainText(
    "Remove Tuesday Mini from Sunday crew?",
  );
  await button(there, "Remove puzzle").click();
  await expect(
    there.getByText("Tuesday Mini was removed from the crew."),
  ).toBeVisible();
  await her.evaluate(() => window.dispatchEvent(new Event("focus")));
  await titled(her, "Add Tuesday Mini to Sunday crew?");
  for (const context of [hers, his, theirs]) await context.close();
});

test("two crews: the second press is told which has the puzzle, and from outside only that nothing was added", async () => {
  test.setTimeout(240_000);
  const [maya, theo, ines] = [
    await harness.account("Maya Lindqvist"),
    await harness.account("Theo Adeyemi"),
    await harness.account("Ines Duarte"),
  ];
  await crewOf("Sunday crew", maya, theo);
  await crewOf("Office crew", theo, maya, ines);
  const gameId = await solvedRoom("Slow Burn", "KLMNO", maya, theo);
  const [her, hers] = await finish(maya, gameId);
  const [him, his] = await finish(theo, gameId);
  for (const page of [her, him])
    await expect(row(page).getByRole("button")).toHaveText(
      ["Add puzzle to Sunday crew", "Add puzzle to Office crew"],
      { timeout: 60_000 },
    );
  await button(him, "Add puzzle to Office crew").click();
  await titled(him, "Slow Burn is in Office crew.");
  await button(her, "Add puzzle to Sunday crew").click();
  await titled(her, "Slow Burn is in Office crew.");
  await expect(row(her)).toContainText("Someone else added Slow Burn first.");
  for (const context of [hers, his]) await context.close();

  // The same, where the one that has it is a crew she is not in.
  const other = await solvedRoom("Small Hours", "PQRST", maya, theo);
  await crewOf("Night crew", theo, ines);
  const nights = await api<{ crews: { crewId: string; name: string }[] }>(
    theo,
    "GET",
    "/crews",
  );
  const night = nights.crews.find((crew) => crew.name === "Night crew")!;
  const [late, context] = await finish(maya, other);
  await titled(late, "Add Small Hours to a crew?");
  await api(theo, "POST", `/crews/${night.crewId}/people`, {
    fromGameId: other,
    people: [],
  });
  await button(late, "Add puzzle to Sunday crew").click();
  await expect(row(late).getByRole("alert")).toHaveText(
    "Couldn’t add Small Hours to Sunday crew.",
  );
  await expect(late.getByText("Night crew")).toHaveCount(0);
  // And one that never arrives.
  await context.route("**/crews/*/people", (route) => route.abort());
  await button(late, "Add puzzle to Sunday crew").click();
  await expect(row(late).getByRole("alert")).toHaveText(
    "Couldn’t reach Crossy. Check your connection and try again.",
  );
  await context.close();
});

test("choosing the next puzzle adds this one where exactly the crew solved, and says so on the next page", async () => {
  test.setTimeout(240_000);
  const [maya, theo] = [
    await harness.account("Maya Lindqvist"),
    await harness.account("Theo Adeyemi"),
  ];
  const crewId = await crewOf("Sunday crew", maya, theo);
  const gameId = await solvedRoom("Loose Change", "UVWXY", maya, theo);
  const [her, hers] = await finish(maya, gameId);
  await titled(her, "Add Loose Change to Sunday crew?");
  await expect(row(her)).not.toContainText("will see");
  await button(her, "Choose next puzzle").click();
  await her.waitForURL(/\/new|create/);
  await expect(her.getByText("Loose Change is in Sunday crew.")).toBeVisible();
  const has = async () =>
    (
      await api<{ crew: { crewId: string } | null }>(
        maya,
        "GET",
        `/games/${gameId}`,
      )
    ).crew?.crewId;
  expect(await has()).toBe(crewId);
  await button(her, "Undo").click();
  await expect(
    her.getByText("Loose Change was removed from the crew."),
  ).toBeVisible();
  expect(await has()).toBeUndefined();
  await hers.close();
});

test("a still of each state", async () => {
  test.skip(stills === undefined, "CROSSY_STILLS names no folder");
  test.setTimeout(900_000);
  const NAMES = [
    "Bartholomew Featherstonehaugh-Cholmondly",
    "Wolfeschlegelsteinhausenbergerdorff",
    "李小龙",
    "Maximiliana Konstantinopoulou",
    "X",
    "Priya Raman",
    "Oskar Lindqvist",
    "Ines Duarte",
    "Omar Haddad",
    "Lena Fischer",
    "Sam Okafor",
  ];
  const maya = await harness.account("Wilhelmina Cholmondeley-Featherstone");
  const rest: Account[] = [];
  for (const name of NAMES) rest.push(await harness.account(name));
  const [theo, ...more] = rest;
  const long = await crewOf(
    "The Thursday night crossword and biscuit",
    maya,
    theo!,
    more[0]!,
    more[4]!,
  );
  const short = await solvedRoom("Tuesday Mini", "FGHIJ", maya, theo!);

  const shoot = async (
    name: string,
    gameId: string,
    act: (page: Page, context: BrowserContext) => Promise<void> = () =>
      Promise.resolve(),
    part: "row" | "page" = "row",
  ): Promise<void> => {
    for (const width of [440, 1440])
      for (const theme of ["light", "dark"] as const) {
        const [page, context] = await finish(maya, gameId);
        await page.setViewportSize({
          width,
          height: width === 440 ? 956 : 900,
        });
        await page.evaluate(
          (to) => localStorage.setItem("crossy-theme", to),
          theme,
        );
        await page.emulateMedia({
          colorScheme: theme,
          reducedMotion: "reduce",
        });
        await page.reload();
        await expect(row(page)).toBeVisible({ timeout: 60_000 });
        await act(page, context);
        if (part === "row") await row(page).scrollIntoViewIfNeeded();
        await settle(page);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: `${stills}/${name}-${width}-${theme}.png`,
        });
        await context.close();
      }
  };
  const tidy = async (crewId: string, gameId: string): Promise<void> => {
    await fetch(`${harness.apiUrl}/crews/${crewId}/games/${gameId}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${maya.token}` },
    });
  };

  await shoot("1-one-crew-some-missing", short);
  await shoot("2-added-with-undo", short, async (page) => {
    await tidy(long, short);
    await page.reload();
    await row(page).getByRole("button").first().click();
    await expect(button(page, "Undo")).toBeVisible();
  });
  await shoot("3-in-the-crew-and-may-remove", short);
  await shoot(
    "4-asks-before-removing",
    short,
    async (page) => {
      await button(page, "Remove puzzle from crew…").click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
    },
    "page",
  );
  await tidy(long, short);
  await shoot("5-a-failure", short, async (page, context) => {
    await context.route("**/crews/*/people", (route) => route.abort());
    await row(page).getByRole("button").first().click();
    await expect(row(page).getByRole("alert")).toBeVisible();
  });
  const dozen = await crewOf(null, maya, ...rest);
  await shoot("6-two-crews-one-of-twelve-nobody-named", short);
  await shoot("7-lost-to-another-crew", short, async (page) => {
    await tidy(dozen, short);
    await tidy(long, short);
    await page.reload();
    await expect(row(page).getByRole("button").first()).toBeVisible({
      timeout: 60_000,
    });
    await api(theo!, "POST", `/crews/${dozen}/people`, {
      fromGameId: short,
      people: [],
    });
    await row(page).getByRole("button").first().click();
    await expect(row(page)).toContainText("first.");
  });

  const pair = await harness.account("Theo Adeyemi");
  const sunday = await crewOf("Sunday crew", maya, pair);
  const both = await solvedRoom(
    "The Quick Brown Fox Jumps Over the Lazy Dog Again",
    "KLMNO",
    maya,
    pair,
  );
  await shoot("8-nobody-missing", both);
  await shoot(
    "9-said-on-the-next-page",
    both,
    async (page) => {
      await tidy(sunday, both);
      await page.reload();
      await button(page, "Choose next puzzle").click({ timeout: 60_000 });
      await expect(button(page, "Undo")).toBeVisible();
    },
    "page",
  );

  // The crew's page, with its list open.
  await api(maya, "POST", `/crews/${long}/people`, {
    fromGameId: short,
    people: [],
  }).catch(() => undefined);
  const { crew } = await api<{ crew: { crewId: string } }>(
    maya,
    "GET",
    `/games/${short}`,
  );
  for (const width of [440, 1440])
    for (const theme of ["light", "dark"] as const) {
      const context = await signedIn(browser, harness, maya, errors);
      const page = await context.newPage();
      await page.setViewportSize({ width, height: width === 440 ? 956 : 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto(`${harness.webUrl}/crews/${crew.crewId}`);
      const list = button(page, "Show a list of solved puzzles");
      const alone = page.getByRole("button", {
        name: /^Remove .* from crew…$/,
      });
      await expect(list.or(alone).first()).toBeVisible();
      if (await list.isVisible()) await list.click();
      await alone.first().scrollIntoViewIfNeeded();
      await settle(page);
      await page.screenshot({
        path: `${stills}/10-the-crews-list-${width}-${theme}.png`,
      });
      await context.close();
    }
});
