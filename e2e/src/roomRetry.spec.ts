// A room that won't open says why, truthfully. A 404 is the only "no such room": a server error
// (a 5xx, as during a deploy) or a network failure says something went wrong and offers to try
// again, and trying again after the server recovers opens the room. Signed in (the Lost Plinth in the
// shell's place) and on the standalone projector screen alike. No backend: the built client served
// as static files, the API answered here, and the room counted open once its view has loaded.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";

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

const ROOM = "6f1c1d1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f";
const API = "http://127.0.0.1:9/api";
const SIGNED_IN = `/game/${ROOM}?token=t&api=${encodeURIComponent(API)}`;
const PROJECTOR = `/game/${ROOM}?party=1&token=t&api=${encodeURIComponent(API)}`;

const NOT_FOUND = "That link doesn’t match any room.";
const UNKNOWN = "Something went wrong. Try again.";
const NETWORK = "Couldn’t reach Crossy. Check your connection and try again.";

/** What GET /games/{id} answers right now; the test flips it mid-run. */
type ViewAnswer = 404 | 503 | "abort" | "open";

/** A 3 x 3 open grid with no members: enough for the client to open the room. */
const VIEW = {
  puzzle: { rows: 3, cols: 3, blocks: [] },
  members: [],
  session: { ws: "ws://127.0.0.1:9/ws" },
};

async function open(
  path: string,
  first: ViewAnswer,
): Promise<{
  page: Page;
  answer: (a: ViewAnswer) => void;
  reads: () => number;
}> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  let now = first;
  let reads = 0;
  await page.route(`${API}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== `/api/games/${ROOM}`) {
      // Everything else the signed-in shell asks for (the recents, the account) is not here.
      return route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ error: "NOT_FOUND", message: "not here" }),
      });
    }
    reads += 1;
    if (now === "abort") return route.abort("connectionrefused");
    if (now === "open") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(VIEW),
      });
    }
    return route.fulfill({
      status: now,
      contentType: "application/json",
      body: JSON.stringify(
        now === 404
          ? { error: "GAME_NOT_FOUND", message: "no such game" }
          : { error: "UNAVAILABLE", message: "upstream unavailable" },
      ),
    });
  });
  await page.goto(`${web.url}${path}`);
  await expect(page.locator('[data-lost-frame="page"]')).toBeVisible();
  return {
    page,
    answer: (a) => {
      now = a;
    },
    reads: () => reads,
  };
}

const opened = (page: Page): Promise<unknown> =>
  page.waitForFunction(
    () =>
      (window as unknown as Record<string, unknown>)["__crossy"] !== undefined,
    null,
    { timeout: 20_000 },
  );

for (const [where, path] of [
  ["signed in", SIGNED_IN],
  ["on the projector screen", PROJECTOR],
] as const) {
  test(`${where}, a 503 opening a room is not "no such room": it offers a retry, and the retry opens the room once the server is back`, async () => {
    const { page, answer, reads } = await open(path, 503);
    const scene = page.locator('[data-lost-frame="page"]');
    await expect(scene.getByText(UNKNOWN)).toBeVisible();
    await expect(scene.getByText(NOT_FOUND)).toHaveCount(0);
    const retry = scene.getByRole("button", { name: "Try again" });
    await expect(retry).toBeVisible();

    const before = reads();
    answer("open");
    await retry.click();
    await opened(page);
    expect(reads()).toBeGreaterThan(before);
    await expect(page.locator('[data-lost-frame="page"]')).toHaveCount(0);
    await page.context().close();
  });

  test(`${where}, a 404 still says the link matches no room, with no retry`, async () => {
    const { page } = await open(path, 404);
    const scene = page.locator('[data-lost-frame="page"]');
    await expect(scene.getByText(NOT_FOUND)).toBeVisible();
    await expect(scene.getByRole("button", { name: "Try again" })).toHaveCount(
      0,
    );
    await expect(
      scene.getByRole("button", { name: "Back to start" }),
    ).toBeVisible();
    await page.context().close();
  });

  test(`${where}, a network failure says Crossy could not be reached and offers a retry that opens the room`, async () => {
    const { page, answer } = await open(path, "abort");
    const scene = page.locator('[data-lost-frame="page"]');
    await expect(scene.getByText(NETWORK)).toBeVisible();
    await expect(scene.getByText(NOT_FOUND)).toHaveCount(0);
    answer("open");
    await scene.getByRole("button", { name: "Try again" }).click();
    await opened(page);
    await page.context().close();
  });

  test(`${where}, a retry that fails again lands back on the same page, still offering a retry`, async () => {
    const { page, reads } = await open(path, 503);
    const before = reads();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect.poll(reads).toBeGreaterThan(before);
    const scene = page.locator('[data-lost-frame="page"]');
    await expect(scene.getByText(UNKNOWN)).toBeVisible();
    await expect(
      scene.getByRole("button", { name: "Try again" }),
    ).toBeVisible();
    await page.context().close();
  });
}
