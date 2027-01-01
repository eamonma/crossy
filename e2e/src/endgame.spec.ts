// The endgame on the web, end to end (ROADMAP Phase 18; design/post-game/ENDGAME.md,
// ENDGAME-WEB-ROOM-PROTO.md). Real API + real session service + Testcontainers Postgres + real
// Chromium on the BUILT web client, so the two routes the surface reads are the real ones:
// GET /games/{id}/keystrokes and GET /games/{id}/picks.
//
// It holds what no unit test can:
//   - the surface is on by default: every finished room draws it, and a browser that opted out
//     (`?endgame=0`, remembered; `?endgame=1` clears it) still gets today's post-game;
//   - no jump at completion: the board's frame in the endgame is the solve's, to the pixel;
//   - the web's readers and sentence table agree with what the server really sends, through
//     a live finish (the handover and the bloom), a reopened room and a full play;
//   - the log as one gesture and every row spoken (ENDGAME-SURFACE.md sections 2.4 and 3);
//   - INV-6 on the device: a person who joined after the game completed is refused the
//     keystrokes and gets the picks as a list on the finished board, with no play.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import type { CreatedGame } from "./harness";
import { expectToolbarClear } from "./toolbar";
import { atRest, frames, PINNED, settle } from "./settle";
import { noEnding, openRoom, solved, squares, typeRows } from "./room";

let harness: SmokeHarness;
let browser: Browser;
let game: CreatedGame;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start();
  browser = await launchBrowser();
  game = await harness.createGame();
});

test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

const open = (
  page: Page,
  token: string,
  more = "",
  room: CreatedGame = game,
): Promise<void> => openRoom(page, harness, room.gameId, token, more);

/** The 5 by 5 but its last square (row 5's E). */
const ALL_BUT_THE_LAST = [...Array<string>(4).fill("ABCDE"), "ABCD"];

const endgame = (page: Page) => page.locator("[data-testid=endgame]");
const rows = (page: Page, kind: string) =>
  page.locator(`.ec-rows [data-row][data-kind=${kind}]`);
const playButton = (page: Page) => page.locator(".er-play");
const storyClose = (page: Page) => page.locator(".ec-close");
/** The board's rect, in CSS pixels. */
const frameOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    });

/** A row near the line, where the log shows it, by kind. */
async function rowOnPage(page: Page, kind: string) {
  const index = await page.evaluate((k) => {
    const tick = document.querySelector(".ec-tick")?.getBoundingClientRect();
    let best = -1;
    let bestD = Infinity;
    document
      .querySelectorAll<HTMLElement>(`.ec-rows [data-row][data-kind=${k}]`)
      .forEach((r, i) => {
        const b = r.getBoundingClientRect();
        const d = Math.abs(b.top + b.height / 2 - (tick?.top ?? 0));
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
    return best;
  }, kind);
  return rows(page, kind).nth(index);
}

/** Bring a word row under the line with the keys (Up lands one row at once), and return it. */
async function wordOnLine(page: Page) {
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  for (let i = 0; i < 12; i++) {
    const kind = await page.evaluate(() => {
      const tick = document.querySelector(".ec-tick")?.getBoundingClientRect();
      let best: string | undefined;
      let bestD = Infinity;
      document
        .querySelectorAll<HTMLElement>(".ec-rows [data-row]")
        .forEach((r) => {
          const b = r.getBoundingClientRect();
          const d = Math.abs(b.top + b.height / 2 - (tick?.top ?? 0));
          if (d < bestD) {
            bestD = d;
            best = r.dataset["kind"];
          }
        });
      return best;
    });
    if (kind === "word") break;
    await page.keyboard.press("ArrowUp");
    await frames(page);
  }
  return rowOnPage(page, "word");
}

/** The brightest the mosaic's crisp tints get over `ms`. A bloom drives them to the full field
 * (1); the settled record a revisit lands on keeps them at 0 under its blurred layer. */
const mosaicPeak = (page: Page, ms: number): Promise<number> =>
  page.evaluate(
    (span) =>
      new Promise<number>((resolve) => {
        let peak = 0;
        const end = performance.now() + span;
        const sample = (): void => {
          document
            .querySelectorAll(".board-mosaic .mosaic-color")
            .forEach((r) => {
              peak = Math.max(peak, Number(getComputedStyle(r).opacity));
            });
          if (performance.now() < end) requestAnimationFrame(sample);
          else resolve(peak);
        };
        sample();
      }),
    ms,
  );

test("on by default: a browser that never asked gets the endgame through a live finish, the board never moving; one that opted out keeps today's post-game", async () => {
  const a = await browser.newPage();
  const b = await browser.newPage();
  const problems: string[] = [];
  a.on("pageerror", (e) => problems.push(e.message));
  a.on("console", (m) => {
    if (m.type() === "error" && !noEnding(m)) problems.push(m.text());
  });

  // A never asks. B opts out once, by the query parameter.
  await open(a, game.hostToken);
  await open(b, game.bToken, "&endgame=0");

  // The room is solved from A's keyboard, after B leaves one wrong letter in the first
  // square: the log then holds a keystroke that was not correct, and one written over.
  await b.locator("[data-testid=grid]").focus();
  await b.keyboard.type("Q", { delay: 40 });
  await expect.poll(() => squares(a).then((v) => v[0])).toBe("Q");
  await typeRows(a, ALL_BUT_THE_LAST);
  // One keystroke before the end: the solve's board frame, then the last letter.
  const solving = await frameOf(a, ".board-fit");
  await a.keyboard.type("E");
  await solved(a);
  await solved(b);

  // B, who opted out, sees no trace of the new surface, and the finish blooms (INV-3:
  // the live edge, which a revisit never replays).
  await expect(b.locator(".board-mosaic")).toBeVisible();
  await expect(endgame(b)).toHaveCount(0);
  const bPeak = mosaicPeak(b, 2500);

  // A: the endgame takes the room's body at once, in the solve's own frame: the board's rect
  // is the solving grid's to the pixel, through the handover, the bloom and at rest.
  await expect(endgame(a)).toBeVisible();
  await expect(a.locator(".er-bloom")).toHaveCount(1);
  expect(await bPeak).toBeGreaterThan(0.9);
  expect(await frameOf(a, ".board-fit")).toEqual(solving);
  await expect(endgame(a)).toHaveAttribute("data-handover", "done");
  await expect(endgame(a)).toHaveAttribute("data-bloom", "gone", {
    timeout: 15_000,
  });
  expect(await frameOf(a, ".board-fit")).toEqual(solving);
  await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
  // One row per finished word, less the two the finish names: the last keystroke finished
  // 9 Across and 5 Down together, and the finish takes them in.
  await expect(rows(a, "word")).toHaveCount(8);
  // The opening, ten to go and the finish, in the server's words through the web's catalog.
  // The opening is B's wrong Q, the game's first letter, and says one sentence: no first word.
  // Ten to go is the last ten squares on every grid that has more.
  await expect(rows(a, "pick")).toHaveCount(3);
  await expect(rows(a, "pick").first()).toContainText(
    "placed the first square in 1 Across.",
  );
  await expect(rows(a, "pick").first()).not.toContainText("The first word");
  await expect(rows(a, "pick").nth(1)).toContainText("10 to go.");
  await expect(rows(a, "pick").last()).toContainText(
    "finishing 9 Across and 5 Down.",
  );
  await expect(a.locator(".eg-board")).toHaveAttribute(
    "aria-label",
    /with 25 of 25 squares in place/,
  );
  // At rest every picked square carries its dot.
  await expect(a.locator(".eg-board[data-rest]")).toHaveCount(1);
  expect(
    await a.locator(".eg-board[data-rest] .eg-dots circle").count(),
  ).toBeGreaterThan(0);

  expect(problems).toEqual([]);
  await a.close();
  await b.close();
});

test("the board's frame is the solving room's at every width: a phone, a tablet either way up, the desk, and 2200, 2560 and 3440 wide", async () => {
  // A room that opted out keeps the solving room's own body. The endgame must draw the board in the
  // same rect, to the pixel; the live finish above proves the handover at the desk's width.
  const sizes: [number, number][] = [
    [390, 844],
    [820, 1180],
    [1180, 820],
    [1280, 720],
    [2200, 1240],
    [2560, 1440],
    [3440, 1440],
  ];
  for (const [width, height] of sizes) {
    const phone = width < 768;
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
    });
    const page = await context.newPage();
    await open(page, game.hostToken, "&endgame=0");
    await expect(page.locator(".board-mosaic")).toBeVisible();
    const solving = await frameOf(page, ".board-fit");
    await open(page, game.hostToken, "&endgame=1");
    await expect(endgame(page)).toHaveAttribute("data-handover", "done");
    await expect(rows(page, "end")).toHaveCount(1);
    expect(await frameOf(page, ".board-fit"), `${width}x${height}`).toEqual(
      solving,
    );
    await context.close();
  }
});

test("a live finish at 2560 wide: the board never moves, the story stands where Down was, and the clue list where Across was", async () => {
  const room = await harness.createGame();
  const context = await browser.newContext({
    viewport: { width: 2560, height: 1440 },
  });
  const a = await context.newPage();
  await open(a, room.hostToken, "", room);
  const across = a.locator("[data-place=across]");
  await expect(across).toBeVisible();
  const [acrossRect, downRect] = [
    await frameOf(a, "[data-place=across]"),
    await frameOf(a, "[data-place=down]"),
  ];
  await typeRows(a, ALL_BUT_THE_LAST);
  const solving = await frameOf(a, ".board-fit");
  await a.keyboard.type("E");
  await solved(a);

  await expect(endgame(a)).toBeVisible();
  expect(await frameOf(a, ".board-fit")).toEqual(solving);
  await expect(endgame(a)).toHaveAttribute("data-handover", "done");
  await expect(endgame(a)).toHaveAttribute("data-bloom", "gone", {
    timeout: 15_000,
  });
  expect(await frameOf(a, ".board-fit")).toEqual(solving);
  await expect(across).toHaveCount(0);
  await expect(clueList(a)).toBeVisible();
  // Each has the list's own side of the board, and its margins.
  const covers = (r: number[], list: number[]) =>
    r[0]! <= list[0]! && r[0]! + r[2]! >= list[0]! + list[2]!;
  expect(covers(await frameOf(a, "[data-place=story]"), downRect)).toBe(true);
  expect(covers(await frameOf(a, "[data-place=spare]"), acrossRect)).toBe(true);
  await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
  await context.close();
});

test("an old room opens at rest and plays through to the finished board; an opt-out is remembered until ?endgame=1 clears it", async () => {
  const context = await browser.newContext();
  const a = await context.newPage();
  // A plain link, in a browser that never asked. A room opened finished has no handover and
  // no bloom.
  await open(a, game.hostToken);
  await expect(endgame(a)).toBeVisible();
  expect(await endgame(a).getAttribute("data-bloom")).toBe("gone");
  expect(await endgame(a).getAttribute("data-handover")).toBe("done");
  await expect(rows(a, "word")).toHaveCount(8);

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

  // A tap on the board during play opens that square's word and pauses play where it stood;
  // closing the word resumes it (ENDGAME-SURFACE.md 2.4, as on iOS). It never skips ahead.
  const square = await a.locator(".eg-board").boundingBox();
  if (square === null) throw new Error("the board is not drawn");
  const playRect = await frameOf(a, ".board-fit");
  await a.mouse.click(
    square.x + square.width * 0.1,
    square.y + square.height * 0.1,
  );
  await expect(storyClose(a)).toHaveAttribute(
    "aria-label",
    /^Close 1 (Across|Down)$/,
  );
  expect(await frameOf(a, ".board-fit")).toEqual(playRect);
  await a.keyboard.press("Escape");
  await expect(storyClose(a)).toHaveCount(0);
  await expect(playButton(a)).toHaveAttribute("aria-label", "Pause");
  await expect(playButton(a)).toHaveAttribute("aria-label", "Play the solve", {
    timeout: 60_000,
  });
  expect(await letters()).toBe(25);
  await expect(a.locator(".eg-board[data-rest]")).toHaveCount(1);

  // The first square was B's wrong Q, written over by A: its word's Story holds that try. A
  // word row is one target (ENDGAME-SURFACE.md section 2.4): a click on its time opens it.
  await a.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  for (let i = 0; i < 12; i++) await a.keyboard.press("ArrowUp");
  const first = rows(a, "word").first();
  await first.locator(".ec-time").click();
  await expect(storyClose(a)).toHaveAttribute("aria-label", "Close 1 Across");
  await expect(a.locator(".ec-counts")).toContainText("6 letters typed");
  await a.keyboard.press("Escape");
  await expect(storyClose(a)).toHaveCount(0);

  // A screen reader reaches every row in order (section 3): a word row names its clues, a
  // further word is a control of its own, and a sentence row reads its time and sentence.
  const log = a.getByRole("group", { name: "The solve, word by word" });
  await expect(
    log.getByRole("button", { name: "1 Across. Open word detail" }),
  ).toHaveCount(1);
  await expect(
    log.getByRole("button", { name: /Finished board$/ }),
  ).toHaveCount(1);
  await expect(a.getByRole("list", { name: "Moments" })).toHaveCount(0);
  await log.getByRole("button", { name: "1 Across. Open word detail" }).focus();
  await a.keyboard.press("Enter");
  await expect(storyClose(a)).toHaveAttribute("aria-label", "Close 1 Across");
  await a.keyboard.press("Escape");
  await expect(storyClose(a)).toHaveCount(0);

  // A click on a sentence row brings it under the line: the board stands at its moment.
  const pick = await rowOnPage(a, "pick");
  await pick.click();
  await expect(a.locator(".eg-board")).not.toHaveAttribute(
    "aria-label",
    /with 25 of 25 squares in place/,
  );
  await expect(storyClose(a)).toHaveCount(0);

  // Opting out returns today's post-game, and the browser remembers it on a plain link.
  await open(a, game.hostToken, "&endgame=0");
  await expect(a.locator(".board-mosaic")).toBeVisible();
  await expect(endgame(a)).toHaveCount(0);
  await open(a, game.hostToken);
  await expect(a.locator(".board-mosaic")).toBeVisible();
  await expect(endgame(a)).toHaveCount(0);
  // `?endgame=1` clears the opt-out: the endgame again, and on the next plain link too.
  await open(a, game.hostToken, "&endgame=1");
  await expect(rows(a, "end")).toHaveCount(1);
  await open(a, game.hostToken);
  await expect(rows(a, "end")).toHaveCount(1);
  await context.close();
});

test("INV-3: a revisit to a finished room never replays the celebration, the endgame on or off", async () => {
  const context = await browser.newContext();
  const a = await context.newPage();
  // Off: today's post-game lands on the settled record, as iOS's reconnect does.
  await open(a, game.hostToken, "&endgame=0");
  await expect(a.locator(".board-mosaic")).toBeVisible();
  expect(await mosaicPeak(a, 3500)).toBeLessThan(0.6);
  // A second visit, by a plain link: the opt-out stands and the record still rests.
  await open(a, game.hostToken);
  await expect(a.locator(".board-mosaic")).toBeVisible();
  expect(await mosaicPeak(a, 3500)).toBeLessThan(0.6);
  // On: the room opens at rest, with no handover and no bloom.
  await open(a, game.hostToken, "&endgame=1");
  await expect(endgame(a)).toBeVisible();
  expect(await endgame(a).getAttribute("data-handover")).toBe("done");
  expect(await endgame(a).getAttribute("data-bloom")).toBe("gone");
  await expect(a.locator(".er-bloom")).toHaveCount(0);
  await context.close();
});

test("on a phone the log takes one gesture: a drag from a word moves the log and opens nothing, a tap in a row's gap opens its word", async () => {
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const a = await context.newPage();
  await open(a, game.hostToken);
  await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
  // The finished room's toolbar fits the phone: back, the name, the clock, the group, the phase
  // slot and you sit side by side, none over another.
  await expectToolbarClear(a, 390);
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
  const track = () =>
    a.locator(".ec-page").evaluate((el) => Math.round(el.scrollTop));

  // A drag that starts on a word's squares moves the log and opens nothing.
  const row = await wordOnLine(a);
  const word = await row.locator(".ec-word").first().boundingBox();
  if (word === null) throw new Error("the row is not drawn");
  const before = await track();
  const x = word.x + word.width - 6;
  const y = word.y + word.height / 2;
  await touch("touchStart", x, y);
  for (let i = 1; i <= 10; i++) {
    await touch("touchMove", x, y + i * 12);
    await frames(a, 1);
  }
  await touch("touchEnd", x, y + 120);
  await expect.poll(track).not.toBe(before);
  await atRest(a, track);
  await expect(storyClose(a)).toHaveCount(0);

  // A clear tap in a word row's trailing space opens the word nearest it.
  const near = await wordOnLine(a);
  const box = await near.boundingBox();
  const last = await near.locator(".ec-word").last().boundingBox();
  if (box === null || last === null) throw new Error("the row is not drawn");
  const name = await near.locator(".ec-word").last().getAttribute("data-word");
  await a.touchscreen.tap(box.x + box.width - 12, last.y + last.height / 2);
  await expect(storyClose(a)).toHaveCount(1);
  const [n, d] = (name ?? "").split("-");
  await expect(storyClose(a)).toHaveAttribute(
    "aria-label",
    `Close ${n} ${d === "across" ? "Across" : "Down"}`,
  );
  await context.close();
});

/** Everything that has scrolled: the window, and any box between the log and the document. */
const scrolled = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    if (window.scrollY !== 0 || window.scrollX !== 0)
      out.push(`window ${window.scrollX},${window.scrollY}`);
    const doc = document.scrollingElement;
    if (doc && doc.scrollHeight > doc.clientHeight)
      out.push(`document ${doc.scrollHeight} > ${doc.clientHeight}`);
    let el = document.querySelector(".ec-page")?.parentElement ?? null;
    while (el) {
      if (el.scrollTop !== 0)
        out.push(`${el.className} scrollTop ${el.scrollTop}`);
      el = el.parentElement;
    }
    return out;
  });

test("the log's rows start where the column starts: its name is spoken, never set in type", async () => {
  for (const [width, height] of [
    [390, 844],
    [1280, 720],
    [1430, 800],
    [2200, 1240],
  ] as const) {
    const phone = width < 768;
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
    });
    const a = await context.newPage();
    await open(a, game.hostToken);
    await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
    // copy: endgame.log.name is "Not visible": the log's accessible name and nothing else.
    await expect(
      a.getByRole("group", { name: "The solve, word by word" }),
    ).toHaveCount(1);
    await expect(a.getByText("The solve, word by word")).toHaveCount(0);
    // No band over the rows: the page starts at the column's top.
    const [column, page] = await Promise.all([
      frameOf(a, ".er-column"),
      frameOf(a, ".ec-page"),
    ]);
    expect(Math.abs(page[1]! - column[1]!), `${width}`).toBeLessThanOrEqual(1);
    await context.close();
  }
});

test("the room fits the window and a wheel over the log moves the log, never the page, at its top and at its end", async () => {
  for (const [width, height] of [
    [1280, 720],
    [1430, 800],
  ] as const) {
    const context = await browser.newContext({ viewport: { width, height } });
    const a = await context.newPage();
    await open(a, game.hostToken);
    await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
    expect(await scrolled(a), `${width} at rest`).toEqual([]);

    // Every wheel that reaches the window says whether the column kept it. One left to pass goes on to
    // the page: to its scroll where it has one, and in Chrome on a Mac to the root's elastic
    // overscroll, which drags the whole page even when nothing scrolls. The log is a scroll box that
    // keeps what it cannot use (`overscroll-behavior`); Story takes the wheel itself.
    await a.evaluate(() => {
      const w = window as unknown as { __wheels: boolean[] };
      w.__wheels = [];
      const kept = (e: WheelEvent): boolean => {
        if (e.defaultPrevented) return true;
        for (
          let el = e.target as Element | null;
          el !== null && el !== document.documentElement;
          el = el.parentElement
        ) {
          const { overflowY, overscrollBehaviorY } = getComputedStyle(el);
          if (
            /auto|scroll/.test(overflowY) &&
            el.scrollHeight > el.clientHeight
          )
            return overscrollBehaviorY !== "auto";
        }
        return false;
      };
      window.addEventListener("wheel", (e) => w.__wheels.push(kept(e)), {
        passive: true,
      });
    });
    const wheels = async (dy: number, n: number): Promise<boolean[]> => {
      await a.evaluate(() => {
        (window as unknown as { __wheels: boolean[] }).__wheels = [];
      });
      for (let i = 0; i < n; i++) {
        await a.mouse.wheel(0, dy);
        await frames(a, 1);
      }
      // Each wheel comes to the page by itself, and the log glides after it.
      return atRest(a, () =>
        a.evaluate(
          () => (window as unknown as { __wheels: boolean[] }).__wheels,
        ),
      );
    };
    const passedOn = (flags: boolean[]) => flags.filter((f) => !f).length;

    const page = await a.locator(".ec-page").boundingBox();
    if (page === null) throw new Error("the log is not drawn");
    await a.mouse.move(page.x + page.width / 2, page.y + page.height / 2);
    const track = () =>
      a.locator(".ec-page").evaluate((el) => Math.round(el.scrollTop));
    // At rest the log stands at its end: a wheel down there has nowhere to go.
    const atEnd = await wheels(240, 8);
    expect(atEnd.length).toBeGreaterThan(0);
    expect(passedOn(atEnd), `${width} wheel down at the end`).toBe(0);
    expect(await scrolled(a), `${width} wheel down at the end`).toEqual([]);
    // Up to the top, and past it.
    const before = await track();
    const up = await wheels(-400, 40);
    expect(await track()).not.toBe(before);
    expect(passedOn(up), `${width} wheel up to the top`).toBe(0);
    expect(await scrolled(a), `${width} wheel up to the top`).toEqual([]);
    const atTop = await wheels(-240, 8);
    expect(passedOn(atTop), `${width} wheel up at the top`).toBe(0);
    expect(await scrolled(a), `${width} wheel up at the top`).toEqual([]);

    // A word open: Story's page takes the wheel too, and gives none of it to the page.
    const word = await wordOnLine(a);
    await word.locator(".ec-word").first().click();
    await expect(storyClose(a)).toHaveCount(1);
    await a.mouse.move(page.x + page.width / 2, page.y + page.height * 0.7);
    const story = await wheels(240, 8);
    expect(passedOn(story), `${width} wheel over Story`).toBe(0);
    expect(await scrolled(a), `${width} wheel over Story`).toEqual([]);
    await context.close();
  }
});

test("on a phone the room fits the window and a drag on the log never moves the page", async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const a = await context.newPage();
  await open(a, game.hostToken);
  await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
  expect(await scrolled(a), "at rest").toEqual([]);
  const cdp = await context.newCDPSession(a);
  const page = await a.locator(".ec-page").boundingBox();
  if (page === null) throw new Error("the log is not drawn");
  const x = page.x + page.width / 2;
  const drag = async (from: number, dy: number) => {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y: from }],
    });
    for (let i = 1; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: from + (i * dy) / 10 }],
      });
      await frames(a, 1);
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await atRest(a, () => scrolled(a));
  };
  // At the end, a push up has nowhere to go; then down to the top, and past it.
  await drag(page.y + page.height * 0.7, -page.height * 0.5);
  expect(await scrolled(a), "push up at the end").toEqual([]);
  for (let i = 0; i < 6; i++)
    await drag(page.y + page.height * 0.2, page.height * 0.6);
  expect(await scrolled(a), "pull down to the top").toEqual([]);
  await context.close();
});

const clueControl = (page: Page) => page.locator(".er-clues");
const clueList = (page: Page) => page.getByRole("region", { name: "Clues" });
const clueRow = (page: Page, name: string) =>
  clueList(page).getByRole("button", { name: new RegExp(`^${name}\\. `) });
const focusInList = (page: Page): Promise<boolean> =>
  page.evaluate(
    () => document.activeElement?.closest("[data-own-keys]") !== null,
  );

test("the clue list stands in the bar: on a phone and a tablet held up it opens a page of the column, a chosen clue opens that word's Story, and the board never moves", async () => {
  for (const [width, height] of [
    [390, 844],
    [820, 1180],
  ] as const) {
    const phone = width < 768;
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
    });
    const a = await context.newPage();
    const problems: string[] = [];
    a.on("pageerror", (e) => problems.push(e.message));
    await open(a, game.hostToken);
    await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
    const board = await frameOf(a, ".board-fit");
    const react = await frameOf(a, ".er-react");

    // A labelled button in the bar, at its trailing end.
    await expect(clueControl(a)).toHaveAccessibleName("Show all clues");
    const control = await frameOf(a, ".er-clues");
    const bar = await frameOf(a, ".er-bar");
    expect(
      Math.abs(control[0]! + control[2]! - (bar[0]! + bar[2]!)),
      `${width}`,
    ).toBeLessThanOrEqual(1);

    // It opens the clue list, a page of the column, with focus inside it; Escape closes it
    // and gives focus back to the control, and opens nothing.
    await clueControl(a).click();
    await expect(clueList(a)).toBeVisible();
    await expect(clueControl(a)).toHaveAttribute("aria-expanded", "true");
    await expect(
      clueList(a).getByRole("button", { name: /^\d+ (Across|Down)\. / }),
    ).toHaveCount(10);
    expect(await focusInList(a), `${width}`).toBe(true);
    // The page stands in the column's frame, above its foot, so the board stays whole.
    // The page fills the column inside its dashed rules (the top on a phone, the left on a
    // desk), so it is held to the column's padding box.
    const column = await a
      .locator(".er-column")
      .first()
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [r.x + el.clientLeft, r.y + el.clientTop, el.clientWidth];
      });
    const list = await frameOf(a, ".ec-cluepage");
    for (const i of [0, 1, 2]) {
      expect(list[i], `${width} edge ${i}`).toBeCloseTo(column[i]!, 0);
    }
    expect(await frameOf(a, ".board-fit"), `${width} open`).toEqual(board);
    await a.keyboard.press("Escape");
    await expect(clueList(a)).toHaveCount(0);
    await expect(clueControl(a)).toBeFocused();
    await expect(storyClose(a)).toHaveCount(0);

    // Choosing a clue closes the list and opens that word's Story.
    await clueControl(a).click();
    await clueRow(a, "5 Down").click();
    await expect(clueList(a)).toHaveCount(0);
    await expect(storyClose(a)).toHaveAttribute("aria-label", "Close 5 Down");
    expect(await frameOf(a, ".board-fit"), `${width} story`).toEqual(board);
    // The bar's ends keep their place as its face changes.
    expect(await frameOf(a, ".er-react")).toEqual(react);
    expect(await frameOf(a, ".er-clues")).toEqual(control);

    // From Story, the list moves Story to the chosen word.
    await clueControl(a).click();
    await clueRow(a, "1 Across").click();
    await expect(storyClose(a)).toHaveAttribute("aria-label", "Close 1 Across");
    // The list owns its keys: Escape over Story closes the list, and Story stays.
    await clueControl(a).click();
    await expect(clueList(a)).toBeVisible();
    await a.keyboard.press("Escape");
    await expect(clueList(a)).toHaveCount(0);
    await expect(storyClose(a)).toHaveAttribute("aria-label", "Close 1 Across");
    await expect(clueControl(a)).toBeFocused();

    if (phone) {
      // On a phone the clue bar's list opens the same page, not the band's word.
      await a
        .locator(".er-room [data-part=clue-band].md\\:hidden")
        .getByRole("button", { name: "Show all clues" })
        .click();
      await expect(clueList(a)).toBeVisible();
      await clueRow(a, "3 Down").click();
      await expect(storyClose(a)).toHaveAttribute("aria-label", "Close 3 Down");
    }
    expect(await frameOf(a, ".board-fit"), `${width} after`).toEqual(board);
    expect(problems).toEqual([]);
    await context.close();
  }
});

test("the bar fits a 320 px phone with the clue list in it: every part whole and apart, in Paper and in Story", async () => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  const a = await context.newPage();
  await open(a, game.hostToken);
  await expect(rows(a, "end")).toHaveCount(1, { timeout: 30_000 });
  const parts = () =>
    a.evaluate(() => {
      const foot = document.querySelector(".ec-foot")!.getBoundingClientRect();
      const box = (s: string) => {
        const r = document.querySelector(s)!.getBoundingClientRect();
        return { left: r.left, right: r.right };
      };
      const face = document.querySelector(".er-face")!;
      const keys = Array.from(face.children).map((k) => {
        const r = k.getBoundingClientRect();
        return { left: r.left, right: r.right };
      });
      return {
        foot: { left: foot.left, right: foot.right },
        react: box(".er-react"),
        transport: box(".er-transport"),
        clues: box(".er-clues"),
        keys,
      };
    });
  const check = (p: Awaited<ReturnType<typeof parts>>, face: string) => {
    expect(p.react.left, face).toBeGreaterThanOrEqual(p.foot.left);
    expect(p.transport.left, face).toBeGreaterThan(p.react.right);
    expect(p.clues.left, face).toBeGreaterThan(p.transport.right);
    expect(p.clues.right, face).toBeLessThanOrEqual(p.foot.right);
    // No key in the capsule is cut by its end.
    for (const k of p.keys)
      expect(k.right, face).toBeLessThanOrEqual(p.transport.right + 0.5);
  };
  const paper = await parts();
  check(paper, "paper");
  await clueControl(a).click();
  await clueRow(a, "1 Across").click();
  await expect(storyClose(a)).toHaveCount(1);
  await settle(a);
  const story = await parts();
  check(story, "story");
  expect(story.react).toEqual(paper.react);
  expect(story.clues).toEqual(paper.clues);
  // Story's tape keeps room to scrub.
  expect(story.transport.right - story.transport.left).toBeGreaterThan(120);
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
  await open(c, lateToken);
  await expect(endgame(c)).toBeVisible();
  await expect(endgame(c)).toHaveAttribute("data-form", "list");
  // The opening, ten to go and the finish, then the finished board.
  await expect(c.locator(".ec-moment")).toHaveCount(4);
  expect(answers.get("picks")).toBe(200);
  expect(answers.get("keystrokes")).toBe(403);
  // No play control, no log, and a board with letters and no owner tint.
  await expect(playButton(c)).toHaveCount(0);
  await expect(c.locator(".ec-log")).toHaveCount(0);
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
  await c.locator(".ec-moment").first().click();
  await expect(c.locator(".eg-board [data-outline]")).toHaveCSS("opacity", "1");
  await context.close();
});

test("the first answer says who is who as the socket does, so a finished board painted from it never changes", async () => {
  const page = await browser.newPage();
  await open(page, game.hostToken);
  await solved(page);
  const fromTheSocket = await page.evaluate(() =>
    (
      window.__crossy!.store as unknown as {
        participants: readonly {
          userId: string;
          displayName: string;
          color: string;
        }[];
      }
    ).participants.map(({ userId, displayName, color }) => ({
      userId,
      displayName,
      color,
    })),
  );
  const answer = await fetch(`${harness.apiUrl}/games/${game.gameId}`, {
    headers: { authorization: `Bearer ${game.hostToken}` },
  });
  const { members } = (await answer.json()) as {
    members: { userId: string; displayName: string; color: string }[];
  };
  expect(
    members.map(({ userId, displayName, color }) => ({
      userId,
      displayName,
      color,
    })),
  ).toEqual(fromTheSocket);
  expect(fromTheSocket.length).toBeGreaterThan(1);
  await page.close();
});
