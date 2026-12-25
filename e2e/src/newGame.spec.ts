// New game on the built client, against the real API and session service: each way in to a room somebody
// can solve in, and what only a real page can show. That one press is enough; that the board stands still
// whatever is chosen; that twelve crews in a short window can all be reached; and that each person sits in
// the exact middle of their chair, with their name centred on the chair.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { signedIn } from "./signedIn";
import { settle } from "./settle";

const harness = new SmokeHarness();
let browser: Browser;
let maya: { userId: string; token: string };
let context: BrowserContext;
let page: Page;
const errors: string[] = [];

/** A 5 by 5 with one word in every row. */
const rows = (word: string): string[] =>
  Array.from({ length: 25 }, (_, cell) => word[cell % 5]!);

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({ features: ["crews"] });
  maya = await harness.account("Maya Lindqvist");
  await harness.createPuzzle(maya.token, {
    title: "Slow Burn",
    grid: rows("KLMNO"),
  });
  await harness.createPuzzle(maya.token, {
    title: "Second Breakfast",
    grid: rows("FGHIJ"),
  });
  browser = await launchBrowser();
  context = await signedIn(browser, harness, maya, errors);
  page = await context.newPage();
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});
test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

const button = (on: Page | Locator, name: string) =>
  on.getByRole("button", { name, exact: true });
const title = (on: Page) => on.getByRole("heading", { level: 1 });
const live = (on: Page) =>
  on.waitForFunction(
    () =>
      (window as unknown as { __crossy?: { store: { sync: string } } }).__crossy
        ?.store.sync === "live",
  );
async function startsARoom(on: Page): Promise<void> {
  await button(on, "Start game").click();
  await on.waitForURL(/\/game\//);
  await live(on);
}

test("from the sidebar with nothing chosen to a room, in one press", async () => {
  await page.goto(`${harness.webUrl}/`);
  await button(page, "New game").first().click();
  await expect(title(page)).toHaveText("Second Breakfast");
  await expect(
    page.getByRole("radio", { name: /^Second Breakfast/ }),
  ).toBeChecked();
  await startsARoom(page);
  const room = await fetch(
    `${harness.apiUrl}${new URL(page.url()).pathname.replace("/game/", "/games/")}`,
    { headers: { authorization: `Bearer ${maya.token}` } },
  );
  expect(await room.json()).toMatchObject({ puzzleTitle: "Second Breakfast" });
});

test("a puzzle's cover opens New game with the puzzle chosen, and nothing starts before the press", async () => {
  await page.goto(`${harness.webUrl}/puzzles`);
  const started: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/games"))
      started.push(request.url());
  });
  await expect(page.getByText("Slow Burn").first()).toBeVisible();
  // Newest first: Second Breakfast, then Slow Burn.
  await page
    .locator("div", { hasText: /^Slow Burn/ })
    .getByRole("button", { name: "New game", exact: true })
    .first()
    .click();
  await expect(title(page)).toHaveText("Slow Burn");
  expect(started).toEqual([]);
  await startsARoom(page);
  expect(started).toHaveLength(1);
});

test("no puzzles: a file dropped on the page is a puzzle to play", async () => {
  const lena = await harness.account("Lena Hoffmann");
  await harness.takePuzzles(lena.userId);
  const hers = await signedIn(browser, harness, lena, errors);
  const her = await hers.newPage();
  await her.goto(`${harness.webUrl}/new`);
  await expect(title(her)).toHaveText("Add your first puzzle");
  await expect(button(her, "Start game")).toHaveCount(0);

  const drop = (name: string, text: string) =>
    her.evaluate(
      ([name, text]) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File([text!], name!));
        for (const kind of ["dragover", "drop"])
          document.body.dispatchEvent(
            new DragEvent(kind, {
              bubbles: true,
              cancelable: true,
              dataTransfer,
            }),
          );
      },
      [name, text],
    );
  await drop("shopping.json", "milk, eggs");
  await expect(her.getByRole("alert")).toHaveText(
    /^shopping\.json: Crossy couldn’t find a crossword/,
  );
  await expect(title(her)).toHaveText("Add your first puzzle");
  await drop(
    "field-work.json",
    JSON.stringify({
      title: "Field Work",
      size: { rows: 5, cols: 5 },
      grid: rows("ABCDE"),
      clues: {
        across: ["1. a", "6. b", "7. c", "8. d", "9. e"],
        down: ["1. a", "2. b", "3. c", "4. d", "5. e"],
      },
    }),
  );
  await expect(title(her)).toHaveText("Field Work");
  await startsARoom(her);
  await hers.close();
});

test("from a crew's finish to the crew's next puzzle, in two presses", async () => {
  test.setTimeout(180_000);
  const theo = await harness.account("Theo Adeyemi");
  const room = await harness.createGame(undefined, {
    host: maya.token,
    other: theo.token,
  });
  const made = await fetch(`${harness.apiUrl}/crews`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${maya.token}`,
      "content-type": "application/json",
    },
    body: "{}",
  });
  const { crew } = (await made.json()) as { crew: { crewId: string } };
  const opened = await fetch(`${harness.apiUrl}/crews/${crew.crewId}`, {
    headers: { authorization: `Bearer ${maya.token}` },
  });
  const { link } = (await opened.json()) as { link: string };
  await fetch(`${harness.apiUrl}/crews/join`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${theo.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ token: link.split("/").at(-1) }),
  });

  await page.goto(`${harness.webUrl}/game/${room.gameId}`);
  await live(page);
  await page.evaluate(() => {
    const { store } = (
      window as unknown as {
        __crossy: { store: { placeLetter(cell: number, value: string): void } };
      }
    ).__crossy;
    for (let cell = 0; cell < 25; cell += 1)
      store.placeLetter(cell, "ABCDE"[cell % 5]!);
  });
  await button(page, "Choose next puzzle").click({ timeout: 90_000 });
  await expect(page.getByRole("radio", { name: "Theo" })).toBeChecked();
  await startsARoom(page);
  const { games } = (await (
    await fetch(`${harness.apiUrl}/games`, {
      headers: { authorization: `Bearer ${maya.token}` },
    })
  ).json()) as { games: { gameId: string; crew: { crewId: string } | null }[] };
  const now = new URL(page.url()).pathname.split("/")[2];
  expect(games.find((game) => game.gameId === now)?.crew?.crewId).toBe(
    crew.crewId,
  );
});

/* ---- What only a real page can show ---- */

/** Twelve crews, of one person more each time, in the reader's own browser: more than one test could make. */
async function withCrews(on: Page): Promise<void> {
  const person = (i: number) => ({
    userId:
      i === 0 ? maya.userId : `00000000-0000-4000-8000-0000000000${10 + i}`,
    name: ["Maya", "Theo", "Bartholomew", "Io", "Wes", "Mae"][i % 6]!,
    avatarUrl: null,
    slot: i,
    joinedAt: "2026-12-20T10:00:00.000Z",
    asked: false,
  });
  const crews = Array.from({ length: 12 }, (_, i) => ({
    crewId: `10000000-0000-4000-8000-0000000000${10 + i}`,
    name: `Crew of ${i + 1}`,
    madeBy: maya.userId,
    canRemove: maya.userId,
    people: Array.from({ length: i + 1 }, (_, p) => person(p)),
    you: { invitations: "on", asked: [] },
    on: [],
    lastSolvedAt: null,
  }));
  const headers = { "access-control-allow-origin": "*" };
  await on.route(/\/crews$/, (route) =>
    route.request().method() === "GET" &&
    route.request().resourceType() === "fetch"
      ? route.fulfill({ json: { crews }, headers })
      : route.fallback(),
  );
  await on.route(/\/crews\/1000/, (route) =>
    route.request().method() === "GET" &&
    route.request().resourceType() === "fetch"
      ? route.fulfill({
          json: {
            crew: crews.find((crew) =>
              route.request().url().endsWith(crew.crewId),
            ),
            link: "https://crossy.party/crew/abcdefghijklmnopqrstuv",
            games: [],
            nextBefore: null,
          },
          headers,
        })
      : route.fallback(),
  );
}

test("twelve crews in a window 900 px high: every choice, the room's name and Start game can be reached", async () => {
  await withCrews(page);
  await page.goto(`${harness.webUrl}/new`);
  await button(page, "Show all 12 crews").click();
  const start = button(page, "Start game");
  for (let people = 1; people <= 12; people += 1) {
    const crew = page.getByRole("radio", {
      name: new RegExp(`^Crew of ${people}(?!\\d)`),
    });
    // A press like anybody's: Playwright scrolls to it and refuses what something covers.
    await crew.click();
    await expect(crew).toBeChecked();
    await expect(start).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole("radio", { name: /^Anyone with the link/ }).click();
  const name = page.getByRole("textbox", { name: /^Room name/ });
  await name.click();
  await expect(name).toBeInViewport({ ratio: 1 });
});

for (const [width, height] of [
  [1440, 900],
  [820, 1180],
  [390, 844],
] as const)
  test(`the board stands still whatever is chosen, at ${width}`, async () => {
    const hers = await signedIn(browser, harness, maya, errors);
    const her = await hers.newPage();
    await her.setViewportSize({ width, height });
    await withCrews(her);
    await harness.createPuzzle(maya.token, {
      title:
        "Everything I Know About Boats I Learned From One Very Long Afternoon on the Wrong Boat",
      grid: rows("PQRST"),
    });
    await her.goto(`${harness.webUrl}/new`);
    const board = her.locator(".ng-board-top");
    await settle(her);
    const box = await board.boundingBox();
    for (const puzzle of ["Slow Burn", "Second Breakfast", "Everything I"]) {
      await her
        .getByRole("radio", { name: new RegExp(`^${puzzle}`) })
        .first()
        .check({ force: true });
      await settle(her);
      expect(await board.boundingBox()).toEqual(box);
    }
    if (width === 1440)
      for (const people of [1, 2, 5]) {
        await her
          .getByRole("radio", { name: new RegExp(`^Crew of ${people}(?!\\d)`) })
          .click();
        await settle(her);
        expect(await board.boundingBox()).toEqual(box);
      }
    expect(
      await her.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await hers.close();
  });

interface Off {
  readonly side: string;
  readonly name: string;
  readonly face: readonly [number, number];
  readonly letter: readonly [number, number];
  /** Across only: a name is over or under its chair. Null where there is no name, or no room to centre it. */
  readonly called: number | null;
}
/** How far each person's face, letter and name are from the middle of their chair, in px. */
const offCentre = (
  on: Page,
  seat: string,
  name: string,
): Promise<readonly Off[]> =>
  on.evaluate(
    ([seat, name]) => {
      const middle = (el: Element): [number, number] => {
        const box = el.getBoundingClientRect();
        return [box.left + box.width / 2, box.top + box.height / 2];
      };
      const names = Array.from(document.querySelectorAll(name!));
      return Array.from(document.querySelectorAll(seat!)).map((one, i) => {
        // The shell as it is drawn, wherever the chair is turned: the middle of its own shape.
        const shell = one.querySelector<SVGPathElement>(".crew-chair-shell")!;
        const own = shell.getBBox();
        const at = new DOMPoint(
          own.x + own.width / 2,
          own.y + own.height / 2,
        ).matrixTransform(shell.getScreenCTM()!);
        const from = (el: Element): [number, number] => {
          const [x, y] = middle(el);
          return [x - at.x, y - at.y];
        };
        const called = one.querySelector(name!) ?? names[i];
        const words = called?.querySelector("span");
        const fits =
          called != null &&
          words != null &&
          words.getBoundingClientRect().width > 0 &&
          words.getBoundingClientRect().width <=
            called.getBoundingClientRect().width;
        return {
          side: one.getAttribute("data-side") ?? "",
          name: words?.textContent ?? "",
          face: from(one.querySelector(".crew-chair-face")!),
          letter: from(one.querySelector(".crew-chair-face > span")!),
          called: fits ? middle(words)[0] - at.x : null,
        };
      });
    },
    [seat, name],
  );

for (const [where, path, seat, name] of [
  ["New game", "/new?crew=", ".ng-seat", ".ng-seat-name"],
  ["a crew's page", "/crews/", ".crew-page .crew-seat", ".crew-name"],
] as const)
  test(`on ${where} each person is in the middle of their chair, on every side and at every size`, async () => {
    const hers = await signedIn(browser, harness, maya, errors);
    const her = await hers.newPage();
    await withCrews(her);
    const sides = new Set<string>();
    for (const [width, people] of [
      [1440, 12],
      [1440, 5],
      [1280, 4],
      [390, 12],
      [390, 4],
    ] as const) {
      await her.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await her.goto(
        `${harness.webUrl}${path}10000000-0000-4000-8000-0000000000${9 + people}`,
      );
      await expect(her.locator(seat)).toHaveCount(people);
      await settle(her);
      for (const off of await offCentre(her, seat, name)) {
        const says = `${off.name || "somebody"} of ${people} at ${width}`;
        sides.add(off.side);
        for (const by of [...off.face, ...off.letter])
          expect(Math.abs(by), says).toBeLessThan(0.75);
        if (off.called !== null)
          expect(Math.abs(off.called), says).toBeLessThan(0.75);
      }
    }
    if (path.startsWith("/new"))
      expect([...sides].sort()).toEqual(["0", "1", "2", "3"]);
    await hers.close();
  });
