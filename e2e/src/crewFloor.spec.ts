// A crew's solved puzzles on the built client, against the real API: the server lays the puzzle, the page has a
// picture of it, a press gives that the whole screen at an address of its own, and a keyboard takes the puzzle
// up and goes into its room. How any of it looks and moves is not held here: this browser draws with the
// processor, which the product would not do, and so the product's check for that is taken away.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { fill, live, solved } from "./room";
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
  await button("Show a list of solved puzzles").click();
  await expect(page.locator("button.crew-row")).toContainText(
    "Second Breakfast",
  );
});

test("a keyboard takes the puzzle up, puts it back, and opens its room", async () => {
  await page.goto(`${harness.webUrl}/crews/${crewId}/puzzles`);
  const puzzle = page.getByRole("button", { name: /^Second Breakfast\. / });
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

test("where only the processor can draw, the page is its table and the list", async () => {
  const context = page.context();
  const plain = await context.newPage();
  await plain.goto(`${harness.webUrl}/crews/${crewId}/puzzles`);
  await expect(plain).toHaveURL(new RegExp(`/crews/${crewId}$`));
  await expect(plain.locator("button.crew-row")).toContainText(
    "Second Breakfast",
  );
  await expect(plain.locator("dialog canvas")).toHaveCount(0);
  await plain.close();
});
