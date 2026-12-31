// A crew's solved puzzles on the built client, against the real API: the server lays the puzzle, the page has a
// picture of it, a press gives that the whole screen at an address of its own, and a keyboard takes the puzzle
// up and goes into its room. How any of it looks and moves is not held here: this browser draws with the
// processor, which the product would not do, and so the product's check for that is taken away.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { fill, live, solved } from "./room";
import { frames } from "./settle";
import { signedIn } from "./signedIn";

const ROW = "FGHIJ";
const harness = new SmokeHarness();
let browser: Browser;
let page: Page;
let crewId = "";
const errors: string[] = [];

test.describe.configure({ mode: "serial" });

const button = (name: string) =>
  page.getByRole("button", { name, exact: true });
/** The puzzle where it lies. The row of the latest in the crew's page has it too. */
const inFloor = () =>
  page.locator("dialog").getByRole("button", { name: /^Second Breakfast\. / });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  await harness.start({ features: ["crews"] });
  const maya = await harness.account("Maya Lindqvist");
  await harness.createPuzzle(maya.token, {
    title: "Second Breakfast",
    grid: Array.from({ length: 25 }, (_, cell) => ROW[cell % 5]!),
  });
  const made = await fetch(`${harness.apiUrl}/crews`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${maya.token}`,
      "content-type": "application/json",
    },
    body: "{}",
  });
  ({ crewId } = ((await made.json()) as { crew: { crewId: string } }).crew);
  browser = await launchBrowser(["--enable-unsafe-swiftshader"]);
  const context = await signedIn(browser, harness, maya, errors);
  // Few pixels, since the processor draws them.
  page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 500 });
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      how?: object,
    ) {
      return real.call(this, kind, {
        ...how,
        failIfMajorPerformanceCaveat: false,
      });
    } as typeof real;
  });

  await page.goto(`${harness.webUrl}/crews/${crewId}`);
  await button("Start the first puzzle").click();
  await button("Change puzzle").click();
  await page.getByRole("radio", { name: "Second Breakfast" }).click();
  await button("Start game").click();
  await page.waitForURL(/\/game\//);
  await live(page);
  await fill(page, ROW);
  await solved(page);
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});
test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

test("the page has a picture that leads to the whole screen, and the browser's way back leads out of it", async () => {
  await page.goto(`${harness.webUrl}/crews/${crewId}`);
  await button("See 1 puzzle").click();
  await expect(page).toHaveURL(new RegExp(`/crews/${crewId}/puzzles$`));
  await expect(page.locator("dialog canvas")).toBeVisible();
  await expect(page.locator("dialog h2")).toHaveText(/Today|Second Breakfast/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/crews/${crewId}$`));
  await expect(button("See 1 puzzle")).toBeVisible();
  await button("Show details").click();
  await expect(page.locator("button.crew-row")).toContainText(
    "Second Breakfast",
  );
});

test("a puzzle in the row of the latest is taken up where it lies, and the way back is to the row", async () => {
  await page.goto(`${harness.webUrl}/crews/${crewId}`);
  const cover = page.locator(".crew-strip button.crew-cover");
  await expect(cover).toContainText("Second Breakfast");
  await cover.click();
  await expect(page).toHaveURL(new RegExp(`/crews/${crewId}/puzzles$`));
  await expect(inFloor()).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(inFloor()).toHaveAttribute("aria-pressed", "false");
  await page.goBack();
  await expect(cover).toBeFocused();
});

test("a keyboard takes the puzzle up, puts it back, and opens its room", async () => {
  await page.goto(`${harness.webUrl}/crews/${crewId}/puzzles`);
  const puzzle = inFloor();
  await puzzle.press("Enter");
  await expect(puzzle).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(puzzle).toHaveAttribute("aria-pressed", "false");
  await expect(page).toHaveURL(/\/puzzles$/);
  await puzzle.press("Enter");
  await button("Open puzzle").press("Enter");
  await page.waitForURL(/\/game\//, { timeout: 60_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/puzzles$/);
  // Opened by its address there is no page behind it, and the way back is to the crew's all the same.
  await page.getByRole("button", { name: /^Back to / }).click();
  await expect(page).toHaveURL(new RegExp(`/crews/${crewId}$`));
});

test("a slow hand on the glass shows a month, one that throws it shows none, and a key goes from month to month", async () => {
  test.setTimeout(240_000);
  // The crew has solved one puzzle. Another, of long before, lies across the table from it.
  const tiles = new RegExp(`/crews/${crewId}/tiles`);
  const way = { x: 0, y: 0 };
  await page.route(tiles, async (route) => {
    const answer = await route.fetch();
    const page_ = (await answer.json()) as {
      tiles: Record<string, unknown>[];
      stones: { x: number; y: number; cols: number; rows: number }[];
      places: unknown[];
    };
    const [tile, stone] = [page_.tiles[0]!, page_.stones[0]!];
    const { cols, rows } = stone;
    const old = { x: -stone.x - cols, y: -stone.y - rows };
    const [x, y] = [old.x + cols / 2, old.y + rows / 2];
    Object.assign(way, { x: x / Math.hypot(x, y), y: y / Math.hypot(x, y) });
    await route.fulfill({
      response: answer,
      json: {
        ...page_,
        places: [{ x: 9, y: 9 }, ...page_.places],
        stones: [
          { ...stone, ...old, number: 1 },
          { ...stone, number: 2 },
        ],
        tiles: [
          { ...tile, number: 2 },
          {
            ...tile,
            number: 1,
            gameId: "00000000-0000-4000-8000-000000000001",
            title: "Low Tide",
            at: { x: 9, y: 9 },
            stone: old,
            completedAt: "2024-10-12T12:00:00.000Z",
          },
        ],
      },
    });
  });
  const open = async (): Promise<{ x: number; y: number }> => {
    await page.goto(`${harness.webUrl}/crews/${crewId}/puzzles`);
    await expect(
      page.locator("dialog").getByRole("button", { name: /^Low Tide\. / }),
    ).toBeAttached();
    // The glass is in the middle of what the page leaves the picture (insets.ts).
    const { width, height } = page.viewportSize()!;
    return { x: width / 2, y: 92 + (height - 92 - 128) / 2 };
  };
  const name = page.locator(".crew-floor-month[data-on]");

  // All of the throw is between two frames, however long this browser takes for one.
  const from = await open();
  await page.evaluate(
    ([x, y, dx, dy]) => {
      const canvas = document.querySelector<HTMLElement>("dialog canvas")!;
      canvas.setPointerCapture = () => undefined;
      const seen: string[] = ((
        window as unknown as { months: string[] }
      ).months = []);
      const month = document.querySelector(".crew-floor-month")!;
      new MutationObserver(() => {
        if (month.hasAttribute("data-on")) seen.push(month.textContent);
      }).observe(month, { attributes: true });
      const goes = (type: string, by: number): boolean =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 1,
            pointerType: "mouse",
            clientX: x! + dx! * by,
            clientY: y! + dy! * by,
          }),
        );
      goes("pointerdown", 0);
      for (const by of [20, 40, 60, 80]) goes("pointermove", by);
      goes("pointerup", 80);
    },
    [from.x, from.y, way.x, way.y],
  );
  // The glass goes on by frames, and has come to rest within these.
  await frames(page, 150);
  const months = (): Promise<string[]> =>
    page.evaluate(() => (window as unknown as { months: string[] }).months);
  expect(await months()).toEqual([]);
  // It was thrown: the card says what the glass came to.
  await expect(page.locator("dialog h2")).not.toHaveText("Today");

  const slider = page.getByRole("slider", { name: "Month in the light" });
  await slider.press("ArrowLeft");
  await slider.press("ArrowLeft");
  await expect(name).toHaveText("October 2024");
  await expect(slider).toHaveAttribute(
    "aria-valuetext",
    "October 2024. 1 puzzle",
  );
  // And what was watching for one from the throw does see a month that comes.
  expect(await months()).not.toEqual([]);
  await slider.press("ArrowRight");
  await slider.press("ArrowRight");
  await expect(name).toHaveCount(0);

  const { x, y } = await open();
  await page.mouse.move(x, y);
  await page.mouse.down();
  let by = 0;
  await expect(async () => {
    by += 4;
    await page.mouse.move(x + way.x * by, y + way.y * by);
    await expect(name).toHaveText("October 2024", { timeout: 100 });
  }).toPass({ timeout: 90_000, intervals: [20] });
  await page.mouse.up();
  await expect(name).toHaveCount(0);
  await page.unroute(tiles);
});

test("air hockey is begun and left by a keyboard, played by a mouse with no button held, and goes on after a reload", async () => {
  test.setTimeout(240_000);
  const open = async (): Promise<void> => {
    await page.goto(`${harness.webUrl}/crews/${crewId}/puzzles`);
    // The crew's page has a row for it too, once it has been found, behind the puzzles.
    await page
      .locator("dialog")
      .getByRole("button", { name: "Air hockey", exact: true })
      .press("Enter");
    await expect(button("Leave air hockey")).toBeFocused();
  };
  const score = page.getByRole("status").filter({ hasText: /^You \d, / });
  await open();
  // Against whichever animal the puzzle has earned, or a mallet by itself.
  const NONE = /^You 0, .+ 0$/;
  await expect(score).toHaveText(NONE);
  // The rink is as high as the window allows, and the glass lies a little below its middle to be served.
  const { width, height } = page.viewportSize()!;
  const place = (height - 58 - 8) / 7.567;
  const [x, middle] = [width / 2, 58 + (height - 58 - 8) / 2];
  // A match is written down when the page goes away, and only once a mallet has touched the glass. Nobody has to score for
  // it: where the processor draws every frame that can take longer than anybody waits.
  const written = (): Promise<string | null> =>
    page.evaluate(() => {
      window.dispatchEvent(new Event("pagehide"));
      const key = Object.keys(localStorage).find((one) =>
        one.startsWith("crossy.crew.hockey.match."),
      );
      return key ?? null;
    });
  expect(await written()).toBeNull();
  await expect(async () => {
    for (let k = 10; k >= 0; k -= 1)
      await page.mouse.move(x, middle + place * (0.6 + k * 0.2));
    // Out of the way of what comes back.
    await page.mouse.move(x - place * 1.5, middle + place * 2);
    expect(await written()).not.toBeNull();
  }).toPass({ timeout: 90_000 });

  await page.reload();
  // The score it is gone on with is the one that was written down.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((one) =>
      one.startsWith("crossy.crew.hockey.match."),
    )!;
    const kept = JSON.parse(localStorage.getItem(key)!) as {
      match: { score: { mine: number } };
    };
    kept.match.score.mine = 3;
    localStorage.setItem(key, JSON.stringify(kept));
  });
  await open();
  await expect(score).toHaveText(/^You 3, /);

  await page.keyboard.press("Escape");
  await expect(button("Leave air hockey")).toHaveCount(0);
  await expect(page).toHaveURL(/\/puzzles$/);
  await open();
  // Left on purpose, it is over.
  await expect(score).toHaveText(NONE);
  await button("Leave air hockey").click();
  await page.goto(`${harness.webUrl}/crews/${crewId}`);
  await button("Turn off air hockey").click();
  await expect(button("Turn on air hockey")).toBeVisible();
});

test("where only the processor can draw, the page is its table and the row, and a press goes into the room", async () => {
  const context = page.context();
  const plain = await context.newPage();
  await plain.goto(`${harness.webUrl}/crews/${crewId}/puzzles`);
  await expect(plain).toHaveURL(new RegExp(`/crews/${crewId}$`));
  const cover = plain.locator("button.crew-cover");
  await expect(cover).toContainText("Second Breakfast");
  await expect(plain.locator("dialog canvas")).toHaveCount(0);
  await cover.click();
  await plain.waitForURL(/\/game\//);
  await plain.close();
});
