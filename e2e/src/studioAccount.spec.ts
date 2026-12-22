// A maker's puzzles in their account (PROTOCOL.md section 12c; design/studio/ARCHITECTURE.md,
// section 4.3): the built client in two browsers of one account, against the real API and a real
// Postgres. Nothing waits for a time: each step waits for what a page says or the account holds.

import { randomUUID } from "node:crypto";
import { chromium, expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { SmokeHarness } from "./harness";
import { PINNED } from "./settle";

const harness = new SmokeHarness();
let browser: Browser;
let maker: { userId: string; token: string };
const errors: string[] = [];

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({ features: ["studio"] });
  maker = await harness.account("Ada");
  browser = await chromium.launch();
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});
test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

/** A browser with storage of its own, signed in to the account. */
async function device(): Promise<BrowserContext> {
  const day = 24 * 60 * 60;
  const session = {
    access_token: maker.token,
    refresh_token: "unused",
    token_type: "bearer",
    expires_in: day,
    expires_at: Math.floor(Date.now() / 1000) + day,
    user: {
      id: maker.userId,
      aud: "authenticated",
      is_anonymous: false,
      app_metadata: {},
      user_metadata: {},
    },
  };
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width: 1440, height: 900 },
    storageState: {
      cookies: [],
      origins: [
        {
          origin: harness.webUrl,
          localStorage: [
            { name: "sb-127-auth-token", value: JSON.stringify(session) },
          ],
        },
      ],
    },
  });
  context.setDefaultTimeout(15_000);
  await context.route("**/config.json", (route) =>
    route.fulfill({
      json: {
        supabaseUrl: harness.identityUrl,
        supabasePublishableKey: "e2e",
        apiBase: harness.apiUrl,
        guestsEnabled: false,
      },
    }),
  );
  await context.route("**/auth/v1/logout*", (route) =>
    route.fulfill({
      status: 204,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  context.on("page", (page) =>
    page.on("pageerror", (error) => errors.push(error.message)),
  );
  return context;
}

const SIDE = 5;
const grid = (page: Page) => page.getByRole("grid");
const letters = (page: Page) => page.locator('[data-layer="letters"]');
const says = (page: Page, text: string) =>
  expect(page.getByText(text, { exact: true })).toBeVisible();

async function open(context: BrowserContext, id: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${harness.webUrl}/studio/${id}`);
  await expect(grid(page)).toBeVisible();
  return page;
}
/** Make a mini, and wait for the account to have it. */
async function make(context: BrowserContext): Promise<[Page, string]> {
  const page = await context.newPage();
  await page.goto(`${harness.webUrl}/studio`);
  await says(page, "New puzzles are saved to your account.");
  await page.getByRole("button", { name: "New puzzle" }).click();
  await page.getByText("Mini", { exact: true }).click();
  await page.getByRole("button", { name: "Create puzzle" }).click();
  await expect(grid(page)).toBeVisible();
  const id = new URL(page.url()).pathname.split("/")[2]!;
  await expect.poll(() => status(id)).toBe(200);
  return [page, id];
}
async function press(page: Page, row: number, col: number): Promise<void> {
  const box = (await grid(page).boundingBox())!;
  await grid(page).click({
    position: {
      x: ((col + 0.5) * box.width) / SIDE,
      y: ((row + 0.5) * box.height) / SIDE,
    },
  });
}
async function type(page: Page, row: number, word: string): Promise<void> {
  await press(page, row, 0);
  await page.keyboard.type(word);
}
/** Come back to the page from another window. */
const comeBack = (page: Page): Promise<void> =>
  page.evaluate(() => void window.dispatchEvent(new Event("focus")));

// ---- what the account holds, asked of the API
const ask = (path: string): Promise<Response> =>
  fetch(`${harness.apiUrl}/studio/puzzles/${path}`, {
    headers: { authorization: `Bearer ${maker.token}` },
  });
const status = async (id: string): Promise<number> => (await ask(id)).status;
interface Saved {
  document: { grid: { squares: { kind: string; fill?: string }[] } };
}
const rowsOf = ({ document }: Saved): string => {
  const all = document.grid.squares.map(({ kind, fill }) =>
    kind === "open" ? (fill ?? ".") : "#",
  );
  return Array.from({ length: SIDE }, (_, r) =>
    all.slice(r * SIDE, (r + 1) * SIDE).join(""),
  ).join(" ");
};
const held = async (id: string): Promise<string> =>
  rowsOf((await (await ask(id)).json()) as Saved);
const holds = (id: string, rows: string): Promise<void> =>
  expect.poll(() => held(id)).toBe(rows);

// The first test makes a puzzle by hand; the others start from copies of it. So they run in order.
test.describe.configure({ mode: "serial" });
const HELLO = "HELLO ..... ##### ..... .....";
let here: BrowserContext;
let there: BrowserContext;
let made: string;
test.beforeAll(async () => {
  [here, there] = [await device(), await device()];
});

/** A copy of the first test's puzzle, in the account and open on both devices. The row of black
 * squares is so that its two halves share no entry. */
async function openOnBoth(): Promise<[Page, Page, string]> {
  const id = randomUUID();
  const copied = await fetch(`${harness.apiUrl}/studio/puzzles/${id}`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${maker.token}`,
      "content-type": "application/json",
      "if-none-match": "*",
    },
    body: JSON.stringify({ document: (JSON.parse(made) as Saved).document }),
  });
  expect(copied.status).toBe(201);
  const pages = await Promise.all([open(here, id), open(there, id)]);
  for (const page of pages) {
    await expect(letters(page)).toHaveText("HELLO");
    await says(page, "Saved");
  }
  return [...pages, id];
}

test("a puzzle made on one device opens on the other, letters and clue included", async () => {
  const [page, id] = await make(here);
  await type(page, 0, "HELLO");
  await page.getByRole("radio", { name: "Add black squares" }).click();
  for (let col = 0; col < SIDE; col += 1) await press(page, 2, col);
  await page.getByRole("radio", { name: "Type letters" }).click();
  await expect(letters(page)).toHaveText("HELLO");
  await page.getByRole("radio", { name: "Clues", exact: true }).click();
  await page.getByRole("button", { name: "Next without a clue" }).click();
  await page.getByRole("textbox", { name: /^Clue for / }).click();
  await page.keyboard.type("A greeting");
  await expect
    .poll(async () => (made = await (await ask(id)).text()))
    .toContain("A greeting");
  expect(rowsOf(JSON.parse(made) as Saved)).toBe(HELLO);
  await says(page, "Saved");

  const other = await there.newPage();
  await other.goto(`${harness.webUrl}/studio`);
  await other
    .getByRole("link", { name: /Untitled/ })
    .first()
    .click();
  await expect(letters(other)).toHaveText("HELLO");
  await other.getByRole("radio", { name: "Clues", exact: true }).click();
  await expect(other.getByText("A greeting").first()).toBeVisible();
  await page.close();
  await other.close();
});

test("two devices that change different entries end with both changes", async () => {
  const [one, two, id] = await openOnBoth();
  await there.setOffline(true);
  await type(two, 3, "WORLD");
  await type(one, 0, "HOWDY");
  await holds(id, "HOWDY ..... ##### ..... .....");
  await there.setOffline(false);
  await holds(id, "HOWDY ..... ##### WORLD .....");
  await expect(letters(two)).toHaveText("HOWDYWORLD");
  await comeBack(one);
  await expect(letters(one)).toHaveText("HOWDYWORLD");
  for (const page of [one, two]) {
    await says(page, "Saved");
    await page.close();
  }
});

test("two devices that change the same entry: one stays, and the other is a version", async () => {
  const [one, two, id] = await openOnBoth();
  await there.setOffline(true);
  await type(two, 0, "HAPPY");
  await type(one, 0, "HOWDY");
  await holds(id, HELLO.replace("HELLO", "HOWDY"));
  await there.setOffline(false);
  await says(
    two,
    "This puzzle was also changed on another device. That copy is saved as a version.",
  );
  await expect(letters(two)).toHaveText("HAPPY");
  await holds(id, HELLO.replace("HELLO", "HAPPY"));

  const { versions } = (await (await ask(`${id}/versions`)).json()) as {
    versions: { id: string; kind: string }[];
  };
  const clashes = versions.filter(({ kind }) => kind === "clash");
  expect(clashes).toHaveLength(1);
  const kept = await ask(`${id}/versions/${clashes[0]!.id}`);
  expect(rowsOf((await kept.json()) as Saved)).toBe(
    HELLO.replace("HELLO", "HOWDY"),
  );
  await comeBack(one);
  await expect(letters(one)).toHaveText("HAPPY");
  await one.close();
  await two.close();
});

test("what is typed offline is all in the account after coming back, its page closed or not", async () => {
  const [page, other, id] = await openOnBoth();
  await here.setOffline(true);
  await type(page, 3, "WORLD");
  await says(page, "Saved on this device");
  await type(page, 4, "AGAIN");
  await expect(letters(page)).toHaveText("HELLOWORLDAGAIN");
  // Back to the list, still offline: the puzzle is no longer open anywhere.
  await page.getByRole("button", { name: "Your puzzles" }).click();
  await expect(grid(page)).toBeHidden();
  await here.setOffline(false);
  await holds(id, "HELLO ..... ##### WORLD AGAIN");
  await page.goto(`${harness.webUrl}/studio/${id}`);
  await expect(letters(page)).toHaveText("HELLOWORLDAGAIN");
  await comeBack(other);
  await expect(letters(other)).toHaveText("HELLOWORLDAGAIN");
  await page.close();
  await other.close();
});

test("INV-S10: signed out, the account's puzzle is not listed and does not open", async () => {
  const context = await device();
  const [page, id] = await make(context);
  await page.goto(`${harness.webUrl}/settings`);
  await page
    .locator("#account")
    .getByRole("button", { name: "Sign out" })
    .click();
  await expect(page.locator("#account")).toBeHidden();
  await page.goto(`${harness.webUrl}/studio`);
  await says(page, "No puzzles yet.");
  await page.goto(`${harness.webUrl}/studio/${id}`);
  await says(page, "This puzzle isn’t in this browser.");
  await expect(grid(page)).toBeHidden();
  expect(await status(id)).toBe(200);
  await context.close();
});
