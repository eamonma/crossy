// The Studio inside the app: its link for an account that has it, the sidebar over an open puzzle, and
// Review from nothing done to nothing in the way. The built client as static files, signed in, with
// the few answers it needs from the API given here: no backend. What is held is what only a browser
// can say: where the grid stands, and which element a key goes to.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

const API = "http://127.0.0.1:9/api";
const DAY = 24 * 60 * 60;

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
});
test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

/** A page of someone with an account that has these features. */
async function open(
  path: string,
  { features = ["studio"], width = 1440, height = 900 } = {},
): Promise<Page> {
  const now = Math.floor(Date.now() / 1000);
  const user = { id: "ada", aud: "authenticated", is_anonymous: false };
  const session = {
    access_token: "token",
    refresh_token: "unused",
    token_type: "bearer",
    expires_in: DAY,
    expires_at: now + DAY,
    user: { ...user, app_metadata: {}, user_metadata: {} },
  };
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width, height },
    reducedMotion: "reduce",
    storageState: {
      cookies: [],
      origins: [
        {
          origin: web.url,
          localStorage: [
            { name: "sb-127-auth-token", value: JSON.stringify(session) },
          ],
        },
      ],
    },
  });
  await context.route("**/config.json", (route) =>
    route.fulfill({
      json: {
        supabaseUrl: "http://127.0.0.1:9",
        supabasePublishableKey: "e2e",
        apiBase: API,
        guestsEnabled: false,
      },
    }),
  );
  await context.route(`${API}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization, content-type",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (pathname.endsWith("/me"))
      return route.fulfill({
        headers,
        json: {
          userId: "ada",
          displayName: "Ada",
          isAnonymous: false,
          avatarUrl: null,
          needsName: false,
          reactionSet: null,
          features,
        },
      });
    if (pathname.endsWith("/games"))
      return route.fulfill({ headers, json: { games: [] } });
    // The Studio keeps on this device what the account does not take.
    return route.fulfill({ status: 503, headers, json: {} });
  });
  const page = await context.newPage();
  await page.goto(`${web.url}${path}`);
  return page;
}

const sidebar = (page: Page) => page.locator('[data-slot="sidebar-container"]');
const link = (page: Page) =>
  sidebar(page).getByRole("button", { name: "Studio", exact: true });
const grid = (page: Page) => page.getByRole("grid");
const letters = (page: Page) => page.locator('[data-layer="letters"]');
const step = (page: Page, name: string) =>
  page
    .getByRole("radiogroup", { name: "Steps" })
    .getByRole("radio", { name: new RegExp(`^${name}(,|$)`) });
/** The app goes by the browser's own word for what it runs on, not by the machine the test is on. */
async function chord(page: Page, key: string): Promise<void> {
  const mac = await page.evaluate(() => navigator.userAgent.includes("Mac"));
  await page.keyboard.press(`${mac ? "Meta" : "Control"}+${key}`);
}

async function mini(page: Page): Promise<void> {
  await page.getByRole("button", { name: "New puzzle" }).click();
  await page.getByText("Mini", { exact: true }).click();
  await page.getByRole("button", { name: "Create puzzle" }).click();
  await expect(grid(page)).toBeFocused();
  // It is read only until this tab has the puzzle to edit.
  await expect(grid(page)).toHaveAttribute("aria-readonly", "false");
}

test("an account without the feature sees no trace of it, and one with it finds it in the sidebar", async () => {
  const without = await open("/", { features: [] });
  await expect(
    sidebar(without).getByRole("button", { name: "Puzzles", exact: true }),
  ).toBeVisible();
  await expect(link(without)).toHaveCount(0);
  await without.context().close();

  const page = await open("/");
  await expect(link(page)).toBeVisible();
  // Known now, the row is there as the page is drawn, and nothing moves for it.
  const rule = () => sidebar(page).locator("hr").boundingBox();
  const at = await rule();
  await page.route(`${API}/me`, () => {});
  await page.reload();
  await expect(link(page)).toBeVisible();
  expect(await rule()).toEqual(at);
  await link(page).click();
  await expect(
    page.getByRole("heading", { name: "Your puzzles" }),
  ).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/studio");
  await page.context().close();
});

test("the sidebar opens over an open puzzle, and a letter goes where the maker was", async () => {
  const page = await open("/studio");
  await mini(page);
  await page.keyboard.type("AB");
  await expect(letters(page)).toHaveText("AB");
  await settle(page);
  const at = await grid(page).boundingBox();

  await chord(page, "b");
  await expect(link(page)).toBeFocused();
  expect(await grid(page).boundingBox()).toEqual(at);
  await page.keyboard.type("XY");
  await expect(letters(page)).toHaveText("AB");

  await page.keyboard.press("Escape");
  await expect(grid(page)).toBeFocused();
  await page.keyboard.type("C");
  await expect(letters(page)).toHaveText("ABC");

  // The Studio's commands are in the app's menu, ahead of the app's own places.
  await chord(page, "k");
  await expect(page.getByRole("combobox")).toBeFocused();
  const groups = page.locator("[cmdk-group-heading]");
  await expect(groups.first()).toHaveText("Undo and redo");
  await expect(page.getByRole("option", { name: "Go home" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(grid(page)).toBeFocused();
  await page.context().close();
});

test("the grid keeps its size beside the sidebar, and its place through the four steps", async () => {
  // What a window this size gives a 15 by 15 with no sidebar.
  for (const [width, height, size] of [
    [1280, 720, 584],
    [1440, 900, 708],
    [1920, 1080, 888],
  ] as const) {
    const page = await open("/studio", { width, height });
    await page.getByRole("button", { name: "New puzzle" }).click();
    await page.getByRole("button", { name: "Create puzzle" }).click();
    const boxes: unknown[] = [];
    for (const name of ["Theme", "Fill", "Clues", "Review"]) {
      await step(page, name).click();
      await settle(page);
      const box = (await grid(page).boundingBox())!;
      expect(Math.round(box.width), `${name} at ${width}`).toBe(size);
      boxes.push(box);
    }
    expect(new Set(boxes.map((box) => JSON.stringify(box))).size).toBe(1);
    await page.context().close();
  }
});

test("Review says what is in the way, and marks the places on the grid", async () => {
  const page = await open("/studio");
  await mini(page);
  await step(page, "Review").click();
  const panel = page.locator('[data-panel="problems"]');
  const verdict = panel.getByRole("heading", { level: 2 });
  await expect(verdict).toHaveText("Not ready to publish");
  await expect(panel).toContainText("2 things to do first.");
  await expect(step(page, "Review")).toHaveAccessibleName("Review, 2 left");
  const rings = page.locator('[data-layer="corners"] circle');
  await expect(rings).toHaveCount(25);

  const empty = panel.getByRole("button", { name: /25 squares are empty/ });
  await empty.click();
  await empty.click();
  await expect(empty).toContainText("2 of 25");
  await panel.getByRole("button", { name: /needs a title/ }).click();
  await page.keyboard.type("Small one");
  await expect(panel).toContainText("1 thing to do first.");
  await expect(panel).not.toContainText("needs a title");

  // In another step the grid has that step's marks.
  await step(page, "Fill").click();
  await expect(rings).toHaveCount(0);
  await page.context().close();
});
