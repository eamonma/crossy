// A puzzle dressed by its maker, from nothing to the finish somebody else sees (design/studio/ARCHITECTURE.md, section
// 3.8): made by hand in the built client, a look put on, squares colored and a line to end on, published, and read
// back: in the Studio after a reload, in a room while a friend solves, and once the last letter is in. Then another
// color alone is published. Against the real API, session service and Postgres.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { makerPage } from "./makerPage";
import { live } from "./room";
import { signedIn } from "./signedIn";

const harness = new SmokeHarness();
let browser: Browser;
let maker: BrowserContext;
let friend: BrowserContext;
let token: string;
const errors: string[] = [];

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({ features: ["studio"] });
  browser = await launchBrowser();
  const [ada, bo] = [await harness.account("Ada"), await harness.account("Bo")];
  token = bo.token;
  maker = await signedIn(browser, harness, ada, errors);
  friend = await signedIn(browser, harness, bo, errors);
  // An ending is there at once, so no step of this waits for one.
  for (const context of [maker, friend])
    context.on(
      "page",
      (page) => void page.emulateMedia({ reducedMotion: "reduce" }),
    );
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});

const ROWS = ["CAT", "ORE", "WED"];
const button = (within: Page | Locator, name: string | RegExp) =>
  within.getByRole("button", { name, exact: typeof name === "string" });

/** Everything the API tells the friend of a game, and of how it ends. */
async function told(gameId: string): Promise<{
  readonly view: string;
  readonly art: readonly { readonly colors: { readonly day: string[] } }[];
  readonly ending: number;
  readonly strip: unknown;
}> {
  const ask = (path: string) =>
    fetch(`${harness.apiUrl}/games/${gameId}${path}`, {
      headers: { authorization: `Bearer ${token}` },
    });
  const view = await (await ask("")).text();
  const ending = await ask("/ending");
  return {
    view,
    art: (JSON.parse(view) as { puzzle: { art?: never[] } }).puzzle.art ?? [],
    ending: ending.status,
    strip: ending.ok
      ? ((await ending.json()) as { strip: unknown }).strip
      : null,
  };
}

/** Start a room from Publish, and open it as the friend does. */
async function room(page: Page): Promise<{ page: Page; gameId: string }> {
  await button(page, "Start a room").click();
  const link = await page.getByLabel("Link to the room").inputValue();
  const own = await page
    .getByRole("link", { name: "Open the room" })
    .getAttribute("href");
  const theirs = await friend.newPage();
  await theirs.goto(`${harness.webUrl}${own}?code=${link.split("/").at(-1)}`);
  await live(theirs);
  return { page: theirs, gameId: /games?\/([0-9a-f-]{36})/.exec(own!)![1]! };
}

test("a puzzle is dressed from nothing, published, and read back", async () => {
  const page = await maker.newPage();
  await page.goto(`${harness.webUrl}/studio`);
  await button(page, "Another size").click();
  await page.getByLabel("Columns").fill("3");
  await page.getByLabel("Rows").fill("3");
  await button(page.getByRole("dialog"), "Create puzzle").click();
  const typed = page.locator('[data-panel="grid"] [role="grid"]');
  await expect(typed).toHaveAttribute("aria-readonly", "false");
  const box = (await typed.boundingBox())!;
  for (const [row, word] of ROWS.entries()) {
    const position = { x: box.width / 6, y: ((row + 0.5) * box.height) / 3 };
    await typed.click({ position });
    await page.keyboard.type(word);
  }
  await page.getByPlaceholder("Untitled").fill("Pets");
  await page.getByRole("radio", { name: /^Clues,/ }).click();
  for (let n = 1; n <= ROWS.length * 2; n += 1) {
    await button(page, "Next without a clue").click();
    await page.getByRole("textbox", { name: /^Clue for / }).click();
    await page.keyboard.type(`Clue number ${n}`);
  }

  // One press dresses both boards.
  await page.getByRole("radio", { name: "Look", exact: true }).click();
  await page.getByRole("radio", { name: "Window Box" }).click();
  await button(page, "Solved").click();
  await button(page, "Colour squares").click();
  const board = page.locator('.st-look [role="grid"]');
  const at = (await board.boundingBox())!;
  const middle = at.y + at.height / 6;
  await page.mouse.move(at.x + at.width / 6, middle);
  await page.mouse.down();
  await page.mouse.move(at.x + (at.width * 5) / 6, middle, { steps: 6 });
  await page.mouse.up();
  await expect(board.getByRole("gridcell").first()).toHaveAccessibleName(
    "1, C, coloured Peach",
  );
  await button(page, /^Letters/).click();
  const line = page.getByLabel("Type a line, or press letters on the grid");
  await line.fill("tea pot");
  await expect(
    page.getByText("Not enough P’s and T’s in this grid"),
  ).toBeVisible();

  // What is wrong with it is said in Review, and leads back to it.
  await page.getByRole("radio", { name: /^Review,/ }).click();
  const review = page.locator('[data-panel="problems"]');
  await button(review, /^TEA POT can’t light up at the end/).click();
  await line.fill("tea");
  await expect(
    page.getByRole("radio", { name: "Look, nothing left" }),
  ).toBeVisible();

  await page.getByRole("radio", { name: /^Review,/ }).click();
  await button(review, "Publish puzzle").click();
  await expect(review.getByText(/^Published just now$/)).toBeVisible();

  const first = await room(page);
  const before = await told(first.gameId);
  expect(before.art).toHaveLength(1);
  // INV-6: what comes after the first board is told to nobody, nor that anything does.
  expect(before.ending).toBe(404);
  // An id is made of hexadecimal, which can spell a bee.
  const said = before.view.replace(
    /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,
    "id",
  );
  expect(said).not.toMatch(/TEA"|bee|open|boards|ending|ffc9a3/i);
  await expect(first.page.locator("canvas[data-drawn]")).toBeVisible();
  await first.page.locator("[data-testid=grid]").focus();
  await first.page.evaluate((letters) => {
    for (const [cell, letter] of [...letters].entries())
      window.__crossy!.store.placeLetter(cell, letter);
  }, ROWS.join(""));
  await expect
    .poll(() => first.page.evaluate(() => window.__crossy?.store.status))
    .toBe("completed");
  const after = await told(first.gameId);
  expect(after.ending).toBe(200);
  expect(JSON.stringify(after.strip)).toContain('"line":"TEA"');
  expect(JSON.stringify(after.strip)).toContain("#ffc9a3");

  // All of it is there after a reload, in the account and not only on this device.
  await page.reload();
  await page.getByRole("radio", { name: /^Look,/ }).click();
  await expect(page.getByRole("radio", { name: "Window Box" })).toBeChecked();
  await button(page, "Solved").click();
  await expect(board.getByRole("gridcell").first()).toHaveAccessibleName(
    /coloured Peach/,
  );

  // Another color alone is for the rooms to come.
  await button(page, "While solving").click();
  await page.getByRole("radio", { name: "Honey" }).click();
  await page.getByRole("radio", { name: /^Review,/ }).click();
  await button(review, "Publish the changes").click();
  await expect(review.getByText(/^Published just now$/)).toBeVisible();
  // The first room is over, so there is none to go back to.
  const second = await room(page);
  const green = "#2f7d4f";
  expect((await told(second.gameId)).art[0]!.colors.day).not.toContain(green);
  expect((await told(first.gameId)).art[0]!.colors.day).toContain(green);
  expect(errors).toEqual([]);
});

test("an account without the feature has no such step", async () => {
  const page = await makerPage(browser, harness.webUrl, "/studio/new", {
    width: 1440,
    height: 900,
  });
  await button(page, "Another size").click();
  await page.getByLabel("Columns").fill("3");
  await page.getByLabel("Rows").fill("3");
  await button(page.getByRole("dialog"), "Create puzzle").click();
  const steps = page.getByRole("radiogroup", { name: "Steps" });
  await expect(steps.getByRole("radio", { name: /^Review/ })).toBeVisible();
  await expect(steps.getByRole("radio", { name: /^Look/ })).toHaveCount(0);
  await page.context().close();
});
