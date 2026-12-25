// Every look Slop has, over a whole run of the real service with a stand-in for the model (slop.spec.ts).
// Whatever the art is, the plain line, the board and the game after it are the same; the words somebody
// keeps stay out of all of it; and a page whose art does not come works without. The looks are the folders
// there are, so a new one is played by being there.

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { repoRoot, SmokeHarness } from "./harness";
import { signedIn } from "./signedIn";

const LOOKS = readdirSync(join(repoRoot, "apps/web/src/slop/looks"), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory() && entry.name !== "kit")
  .map(({ name }) => name);
const FIELD = "What should the puzzle be about?";

const harness = new SmokeHarness();
let browser: Browser;
const errors: string[] = [];
test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({
    features: ["slop", "slopmaking"],
    maker: true,
  });
  browser = await launchBrowser();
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
const room = (page: Page) => page.getByTestId("waiting-room");
const pattern = (page: Page) => page.getByTestId("slop-pattern");
const art = (page: Page) => page.locator(".slop-art");
const boxOf = async (page: Page, selector: string) =>
  (await page.locator(selector).first().boundingBox())!;

async function person(
  name: string,
  how: (context: BrowserContext) => Promise<void> = async () => {},
): Promise<Page> {
  const context = await signedIn(
    browser,
    harness,
    await harness.account(name),
    errors,
  );
  await how(context);
  return context.newPage();
}

/** Ask with a look by name, and be in the waiting room. Answers with its address, less the look. */
async function ask(
  page: Page,
  {
    look,
    words,
    keep = false,
  }: { look: string; words: string; keep?: boolean },
): Promise<string> {
  await page.goto(`${harness.webUrl}/slop?look=${look}`);
  await page.getByLabel(FIELD).fill(words);
  await page.getByRole("radio", { name: "9 × 9" }).click();
  await page.getByRole("radio", { name: "Easy" }).click();
  if (keep)
    await page
      .getByRole("switch", { name: "Show the prompt to friends" })
      .click();
  await button(page, "Make the puzzle").click();
  await expect(room(page)).toBeVisible();
  return page.url().split("?")[0]!;
}

for (const look of LOOKS)
  test(`${look}: a whole wait, to the game, with the words kept`, async () => {
    test.setTimeout(180_000);
    await harness.holdModel("clues");
    const her = await person("Mara Lindqvist");
    // He has asked for less motion, and has no say in the look.
    const him = await person("Ivo Brandt");
    await him.emulateMedia({ reducedMotion: "reduce" });

    // A picture puts its words in the field, and asks for nothing.
    await her.goto(`${harness.webUrl}/slop?look=${look}`);
    await expect(her.locator(".slop-page[data-dressed]")).toBeVisible();
    await button(her, "Use the words “shrimp law”").click();
    await expect(her.getByLabel(FIELD)).toHaveValue("shrimp law");
    await expect(her.getByLabel(FIELD)).toBeFocused();
    expect(new URL(her.url()).pathname).toBe("/slop");

    const address = await ask(her, {
      look,
      words: "Priya hates coriander",
      keep: true,
    });
    await him.goto(address);
    await button(him, "Join the waiting room").click();
    for (const page of [her, him])
      await expect(room(page)).toHaveAttribute("data-dressed", "up");
    // She reads her own words where only she is told them, and no picture says them.
    await expect(her.getByText("Priya hates coriander")).toBeVisible();

    const said = new Set<string>();
    const lines = new Set<string>();
    await expect
      .poll(
        async () => {
          for (const page of [her, him]) {
            for (const text of await art(page).allTextContents())
              said.add(text);
            said.add(await page.title());
          }
          lines.add((await room(him).getAttribute("data-line"))!);
          return pattern(her)
            .getAttribute("data-picks", { timeout: 100 })
            .catch(() => null);
        },
        { timeout: 90_000, intervals: [250] },
      )
      .toBe("true");
    expect([...said].join("\n")).not.toMatch(/priya|coriander|field work/i);
    expect([...lines]).toContain("placing");
    const board = await boxOf(her, "[data-testid=slop-pattern] svg");
    // The plain line says what there is to do, over the board and as wide as it.
    const line = await boxOf(her, ".slop-line");
    expect(Math.abs(line.x - board.x)).toBeLessThan(1);
    expect(Math.abs(line.width - board.width)).toBeLessThan(1);
    expect(board.y - (line.y + line.height)).toBeGreaterThanOrEqual(0);
    expect(board.y - (line.y + line.height)).toBeLessThan(4);
    // There is no bar: its two parts stand on the art, as far from the window's edges as each other, and
    // no gold goes under them.
    const [left, right] = await Promise.all(
      [0, 1].map(
        async (i) => (await her.locator(".slop-tag").nth(i).boundingBox())!,
      ),
    );
    const window = her.viewportSize()!;
    const main = await boxOf(her, "[data-testid=waiting-room]");
    expect(Math.abs(left!.x - main.x - left!.y)).toBeLessThan(1);
    expect(
      Math.abs(window.width - right!.x - right!.width - right!.y),
    ).toBeLessThan(1);
    const frame = her.locator(".art-board-frame");
    if ((await frame.count()) > 0)
      expect((await frame.boundingBox())!.y).toBeGreaterThan(
        left!.y + left!.height,
      );

    // Nothing but the board is where the board is.
    expect(
      await her.evaluate(
        ([x, y, side]) =>
          [0.1, 0.35, 0.6, 0.9].every((share) => {
            const top = document.elementFromPoint(
              x! + side! * share,
              y! + side! * share,
            );
            return top?.closest("[data-testid=slop-pattern]") !== null;
          }),
        [board.x, board.y, board.width],
      ),
    ).toBe(true);
    // With less motion all of it is still.
    expect(
      await him.evaluate(
        () =>
          document
            .getAnimations()
            .filter((one) =>
              ((one.effect as KeyframeEffect).target as Element).closest(
                ".slop-art",
              ),
            ).length,
      ),
    ).toBe(0);

    // She steers the snake, and where its head stops is where her cursor starts. He is given no snake.
    const snake = her.getByTestId("slop-snake");
    await expect(him.getByTestId("slop-snake")).toHaveCount(0);
    await expect(
      him.getByText("Pick a square to start on").first(),
    ).toBeVisible();
    await expect(her.getByText("Longest snake:")).toHaveCount(0);
    const head = () =>
      snake.locator("[data-part=head]").first().getAttribute("transform");
    for (const turn of ["ArrowDown", "ArrowRight", "ArrowDown", "ArrowLeft"]) {
      const was = await head();
      await her.keyboard.press(turn);
      await expect.poll(head).not.toBe(was);
    }
    await expect(her.getByText(/^Longest snake: \d+$/)).toBeVisible();
    await harness.letModelGo();
    await expect(room(her)).toHaveAttribute("data-line", "ready", {
      timeout: 60_000,
    });
    const at = await head();
    const [col, row] = at!
      .match(/-?[\d.]+/g)!
      .map((n) => (Math.round(Number(n) / 36 - 0.5) + 9) % 9);

    for (const page of [her, him]) {
      await page.waitForURL(/\/game\//, { timeout: 60_000 });
      await expect(page.getByTestId("grid")).toBeVisible();
    }
    const landed = await boxOf(her, "[data-testid=grid] svg");
    for (const side of ["x", "y", "width", "height"] as const)
      expect(Math.abs(landed[side] - board[side]), side).toBeLessThan(0.5);
    await expect(
      her.locator(`[data-testid=grid] [data-square="${row! * 9 + col!}"]`),
    ).toHaveAttribute("fill", "var(--cell-current)");
    await expect(her.getByTestId("grid")).toBeFocused();
    // All the art has gone.
    for (const page of [her, him]) {
      await expect(art(page)).toHaveCount(0);
      await expect(page.locator(".slop-mascot")).toHaveCount(0);
      await page.context().close();
    }
  });

test("words refused: the friend reads what a failure says, and no look says otherwise", async () => {
  test.setTimeout(120_000);
  for (const look of LOOKS) {
    const her = await person("Mara Lindqvist");
    const him = await person("Ivo Brandt");
    await harness.holdModel("words");
    const address = await ask(her, { look, words: "too unkind to print" });
    await him.goto(address);
    await button(him, "Join the waiting room").click();
    await expect(room(him)).toBeVisible();
    await harness.letModelGo();
    await expect(
      her.getByText("Slop won’t make a puzzle from the words").first(),
    ).toBeVisible();
    await expect(
      him.getByText("Slop couldn’t finish the puzzle").first(),
    ).toBeVisible();
    const seen = await him.locator("body").textContent();
    expect(seen).not.toMatch(/unkind|refus|won.t make/i);
    expect((await art(her).allTextContents()).join()).not.toMatch(/unkind/);
    await her.context().close();
    await him.context().close();
  }
});

test("art that does not come leaves rooms that work, and none is asked for outside Slop", async () => {
  test.setTimeout(120_000);
  const asked: string[] = [];
  const her = await person("Mara Lindqvist", async (context) => {
    await context.route("**/assets/*.webp", (route) => route.abort());
    context.on("request", (request) => asked.push(request.url()));
  });
  await her.goto(harness.webUrl);
  await expect(button(her, "Slop")).toBeVisible();
  await her.waitForLoadState("networkidle");
  expect(
    asked.filter((url) =>
      /(webp|bowlby|anton|saira|SlopPages)/i.test(new URL(url).pathname),
    ),
  ).toEqual([]);

  await harness.holdModel("clues");
  await ask(her, { look: LOOKS[0]!, words: "a quiet farm" });
  await expect(pattern(her)).toHaveAttribute("data-picks", "true", {
    timeout: 60_000,
  });
  await expect(art(her)).toHaveCount(0);
  await expect(her.getByRole("heading", { name: "Field Work" })).toBeVisible();
  await harness.letModelGo();
  await her.waitForURL(/\/game\//, { timeout: 60_000 });
  await expect(her.getByTestId("grid")).toBeVisible();
});
