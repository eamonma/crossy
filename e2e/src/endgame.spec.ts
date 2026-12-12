// The endgame on the web, end to end (ROADMAP Phase 18, Wave 18.3; design/post-game/
// ENDGAME.md). Real API + real session service + Testcontainers Postgres + real Chromium on
// the BUILT web client, so the two routes the surface reads are the real ones:
// GET /games/{id}/keystrokes and GET /games/{id}/picks.
//
// It holds three things no unit test can:
//   - the surface ships dark: a finished room draws it only in a browser that opted in
//     (`?endgame=1`), and everyone else still gets today's post-game;
//   - the web's readers and sentence table agree with what the server really sends, through
//     a live finish (the bloom, then the log), a reopened room and a full play;
//   - INV-6 on the device: a person who joined after the game completed is refused the
//     keystrokes and gets the picks as a list on the finished board, with no play.

import { chromium, expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";

interface CrossyStore {
  readonly sync: string;
  readonly status: string;
  renderValue(cell: number): string | null;
}

let harness: SmokeHarness;
let browser: Browser;
let game: CreatedGame;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start();
  browser = await chromium.launch();
  game = await harness.createGame();
});

test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

async function open(page: Page, token: string, extra = ""): Promise<void> {
  await page.goto(
    `${harness.webUrl}/game/${game.gameId}` +
      `?api=${encodeURIComponent(harness.apiUrl)}` +
      `&token=${encodeURIComponent(token)}${extra}`,
  );
  await page.waitForFunction(
    () =>
      (window as unknown as { __crossy?: { store: CrossyStore } }).__crossy
        ?.store.sync === "live",
    null,
    { timeout: 30_000 },
  );
}

const board = (page: Page): Promise<(string | null)[]> =>
  page.evaluate(() => {
    const s = (window as unknown as { __crossy?: { store: CrossyStore } })
      .__crossy?.store;
    return s ? Array.from({ length: 25 }, (_, i) => s.renderValue(i)) : [];
  });

const status = (page: Page): Promise<string | undefined> =>
  page.evaluate(
    () =>
      (window as unknown as { __crossy?: { store: CrossyStore } }).__crossy
        ?.store.status,
  );

const endgame = (page: Page) => page.locator("[data-testid=endgame]");
const rows = (page: Page, kind: string) =>
  page.locator(`.eg-log [data-row][data-kind=${kind}]`);
const playButton = (page: Page) =>
  page.locator(".eg-head .eg-btn[data-kind=primary]");

test("ships dark: the opted-in browser gets the endgame through a live finish; the other keeps today's post-game", async () => {
  const a = await browser.newPage();
  const b = await browser.newPage();
  const problems: string[] = [];
  a.on("pageerror", (e) => problems.push(e.message));
  a.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });

  // A opts in once, by the query parameter. B never does.
  await open(a, game.hostToken, "&endgame=1");
  await open(b, game.bToken);

  // The room is solved from A's keyboard, after B leaves one wrong letter in the first
  // square: the log then holds a keystroke that was not correct, and one written over.
  await b.locator("[data-testid=grid]").focus();
  await b.keyboard.type("Q", { delay: 40 });
  await expect.poll(() => board(a).then((v) => v[0])).toBe("Q");
  await a.locator("[data-testid=grid]").focus();
  for (let row = 0; row < 5; row++) {
    await a.keyboard.type("ABCDE", { delay: 40 });
    await expect
      .poll(() => board(a).then((v) => v.slice(row * 5, row * 5 + 5).join("")))
      .toBe("ABCDE");
    if (row < 4) await a.keyboard.press("Tab");
  }
  await expect.poll(() => status(a), { timeout: 20_000 }).toBe("completed");
  await expect.poll(() => status(b), { timeout: 20_000 }).toBe("completed");

  // B, who did not opt in, sees no trace of the new surface.
  await expect(b.locator(".board-mosaic")).toBeVisible();
  await expect(endgame(b)).toHaveCount(0);

  // A: the stage takes the room's body at once, the bloom plays in the board's place, and
  // the log appears in the bay once it settles.
  await expect(endgame(a)).toBeVisible();
  await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
  // One row per finished word: the four upper rows, the four left columns, and the last
  // keystroke, which finished 9 Across and 5 Down together.
  await expect(rows(a, "word")).toHaveCount(9);
  // The opening and the finish, in the server's words through the web's catalog.
  await expect(rows(a, "pick")).toHaveCount(2);
  await expect(rows(a, "pick").first()).toContainText(
    "placed the first square in 1 Across. The first word, 1 Across, was finished at",
  );
  await expect(rows(a, "pick").last()).toContainText(
    "finishing 9 Across and 5 Down.",
  );
  await expect(a.locator(".eg-head-count")).toHaveText("25 / 25");
  await expect(a.locator(".eg-board")).toHaveAttribute(
    "aria-label",
    /with 25 of 25 squares in place/,
  );
  // At rest every picked square carries its dot.
  await expect(a.locator(".eg-board[data-rest] .eg-dots circle")).toHaveCount(
    2,
  );

  expect(problems).toEqual([]);
  await a.close();
  await b.close();
});

test("an old room opens at rest, stays opted in without the parameter, and plays through to the finished board", async () => {
  const context = await browser.newContext();
  const a = await context.newPage();
  await open(a, game.hostToken, "&endgame=1");
  await expect(rows(a, "end")).toHaveCount(1);
  // The flag is remembered: the same browser, a plain link.
  await open(a, game.hostToken);
  await expect(endgame(a)).toBeVisible();
  await expect(rows(a, "word")).toHaveCount(9);
  await expect(a.locator(".eg-row[data-now][data-kind=end]")).toHaveCount(1);

  const letters = (): Promise<number> =>
    a.evaluate(
      () =>
        Array.from(document.querySelectorAll(".eg-board [data-letter]")).filter(
          (t) => t.textContent !== "",
        ).length,
    );
  expect(await letters()).toBe(25);
  await playButton(a).click();
  await expect(playButton(a)).toHaveAttribute("aria-label", "Pause");
  // Play starts from the top: the board empties and fills in the order it was solved.
  await expect.poll(letters).toBeLessThan(25);
  await expect(playButton(a)).toHaveAttribute("aria-label", "Play the solve", {
    timeout: 60_000,
  });
  expect(await letters()).toBe(25);
  await expect(a.locator(".eg-row[data-now][data-kind=end]")).toHaveCount(1);

  // The first square was B's wrong Q, written over by A: its word's detail holds that try. A
  // word row is one target (ENDGAME-SURFACE.md section 2.4): a click on its time opens it.
  await rows(a, "word").first().locator(".eg-row-time").click();
  await expect(a.locator(".eg-detail")).toHaveAttribute(
    "aria-label",
    "1 Across",
  );
  await expect(a.locator(".eg-facts")).toContainText("6 letters typed");
  await a.keyboard.press("Escape");
  await expect(a.locator(".eg-detail")).toHaveCount(0);

  // A screen reader reaches every row in order (section 3): a word row names its clues, a
  // further word is a control of its own, and a sentence row reads its time and sentence.
  const log = a.getByRole("group", { name: "The solve, word by word" });
  await expect(
    log.getByRole("button", { name: "1 Across. Open word detail" }),
  ).toHaveCount(1);
  await expect(
    log.getByRole("button", { name: "9 Across, 5 Down. Open word detail" }),
  ).toHaveCount(1);
  await expect(
    log.getByRole("button", { name: /Finished board$/ }),
  ).toHaveCount(1);
  await expect(a.getByRole("list", { name: "Moments" })).toHaveCount(0);
  await log.getByRole("button", { name: "Open 5 Down" }).focus();
  await a.keyboard.press("Enter");
  await expect(a.locator(".eg-detail")).toHaveAttribute("aria-label", "5 Down");
  await a.keyboard.press("Escape");
  await expect(a.locator(".eg-detail")).toHaveCount(0);

  // A click on a sentence row brings it under the line.
  await rows(a, "pick").first().click();
  await expect(a.locator(".eg-row[data-now][data-kind=pick]")).toHaveCount(1);
  await expect(a.locator(".eg-detail")).toHaveCount(0);

  // Opting out returns today's post-game.
  await open(a, game.hostToken, "&endgame=0");
  await expect(a.locator(".board-mosaic")).toBeVisible();
  await expect(endgame(a)).toHaveCount(0);
  await context.close();
});

test("on a phone the log takes one gesture: a drag from a word scrolls and opens nothing, a tap in a row's gap opens its word", async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const a = await context.newPage();
  await open(a, game.hostToken, "&endgame=1");
  await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
  const cdp = await context.newCDPSession(a);
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    x: number,
    y: number,
  ) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const scrollTop = () =>
    a.evaluate(() => document.querySelector(".eg-log")?.scrollTop ?? 0);

  // Bring the last word row, 9 Across and 5 Down, near the line.
  const row = rows(a, "word").last();
  await row.scrollIntoViewIfNeeded();
  await a.waitForTimeout(600);
  const word = await row.locator(".eg-wordbtn").first().boundingBox();
  const box = await row.boundingBox();
  if (word === null || box === null) throw new Error("the row is not drawn");

  // A drag that starts on the word's squares scrolls the log and opens nothing.
  const before = await scrollTop();
  const x = word.x + word.width - 6;
  const y = word.y + word.height / 2;
  await touch("touchStart", x, y);
  for (let i = 1; i <= 10; i++) {
    await touch("touchMove", x, y + i * 12);
    await a.waitForTimeout(16);
  }
  await touch("touchEnd", x, y + 120);
  await a.waitForTimeout(500);
  expect(Math.abs((await scrollTop()) - before)).toBeGreaterThan(40);
  await expect(a.locator(".eg-detail")).toHaveCount(0);

  // A clear tap in the row's trailing space opens the word nearest it, the last.
  await row.scrollIntoViewIfNeeded();
  await a.waitForTimeout(600);
  const again = await row.boundingBox();
  const last = await row.locator(".eg-wordbtn").last().boundingBox();
  if (again === null || last === null) throw new Error("the row is not drawn");
  await a.touchscreen.tap(again.x + again.width - 12, last.y + last.height / 2);
  await expect(a.locator(".eg-detail")).toHaveAttribute("aria-label", "5 Down");
  await context.close();
});

test("INV-6: a person who joined after completion is refused the keystrokes and gets the picks as a list, with no play", async () => {
  const lateToken = await harness.joinGame(game);
  const context = await browser.newContext();
  const c = await context.newPage();
  const answers = new Map<string, number>();
  c.on("response", (r) => {
    const m = /\/games\/[^/]+\/(keystrokes|picks)$/.exec(
      new URL(r.url()).pathname,
    );
    if (m?.[1] !== undefined) answers.set(m[1], r.status());
  });
  await open(c, lateToken, "&endgame=1");
  await expect(endgame(c)).toBeVisible();
  await expect(c.locator(".eg-moments .eg-moment")).toHaveCount(3);
  expect(answers.get("picks")).toBe(200);
  expect(answers.get("keystrokes")).toBe(403);
  // No play control, no log, and a board with letters and no owner tint.
  await expect(c.locator(".eg-head")).toHaveCount(0);
  await expect(c.locator(".eg-log")).toHaveCount(0);
  expect(
    await c.evaluate(
      () =>
        Array.from(document.querySelectorAll(".eg-board [data-letter]")).filter(
          (t) => t.textContent !== "",
        ).length,
    ),
  ).toBe(25);
  expect(
    await c.evaluate(
      () =>
        Array.from(
          document.querySelectorAll<SVGElement>(".eg-board [data-wash]"),
        ).filter((r) => r.style.opacity !== "0").length,
    ),
  ).toBe(0);
  // Choosing a pick lights its square; the board does not change.
  await c.locator(".eg-moment").first().click();
  await expect(c.locator(".eg-board [data-outline]")).toHaveCSS("opacity", "1");
  await context.close();
});
