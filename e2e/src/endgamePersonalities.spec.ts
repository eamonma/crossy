// What everyone was like, on a finished room's page (design/post-game/PERSONALITIES.md): nothing until
// the ceremony is over, here or on the room's TV; then the reader's own row, everyone's one press
// away, and one person's squares lit at a time, by pointer or by key. All of it goes on from the log's
// last row, on the same page and under the browser's own scroll, with the next puzzle after it (ENDGAME.md
// 5.10).
//
// No backend: the built client's `?demo=endgame` lab, whose people were given theirs by the real rules
// (apps/web/src/demo/personalitiesFixture.ts). The ceremony runs on Playwright's clock.
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, atRest, frames, settle } from "./settle";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;

test.setTimeout(240_000);

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
});
test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

const PHONE = { width: 440, height: 956 };
const DESK = { width: 1440, height: 900 };

async function open(
  query: string,
  size = PHONE,
  over: { clock?: string; reducedMotion?: "reduce"; touch?: boolean } = {},
): Promise<Page> {
  const context = await browser.newContext({
    ...PINNED,
    timezoneId: "America/Toronto",
    viewport: size,
    hasTouch: over.touch === true,
    isMobile: over.touch === true,
    ...(over.reducedMotion ? { reducedMotion: over.reducedMotion } : {}),
  });
  const page = await context.newPage();
  if (over.clock !== undefined) {
    const at = Date.parse(over.clock);
    await page.clock.install({ time: at });
    await page.clock.pauseAt(at + 500);
  }
  await page.goto(
    query.startsWith("demo=")
      ? `${web.url}/?${query}`
      : `${web.url}/?demo=endgame&titles=1&${query}`,
  );
  await expect(page.locator(".er-board, .ec-list")).toBeVisible();
  return page;
}

const panel = (page: Page) => page.locator('[data-part="personalities"]');
/** Somebody's row, which is the button. */
const part = (page: Page, name: string) =>
  panel(page).getByRole("button", { name: new RegExp(`^${name}`) });
/** The squares the board lights, or null while it rests. */
const lit = (page: Page) =>
  page.evaluate(() => {
    const board = document.querySelector(".er-stage .eg-board");
    return board?.hasAttribute("data-lit")
      ? board.querySelectorAll("g[data-on]").length
      : null;
  });

/** Run the page's clock on, 300 ms at a time, until the sentence is there; what was seen on the way. */
async function untilSaid(page: Page): Promise<{ ms: number; early: boolean }> {
  for (let i = 1; i <= 500; i += 1) {
    await page.clock.fastForward(300);
    const seen = await page.evaluate(() => ({
      said: document.querySelector('[data-part="personalities"]') !== null,
      ceremony:
        document.querySelector(".tr-stage, .tr-quiet, .er-bloom") !== null,
    }));
    if (seen.said) return { ms: i * 300, early: seen.ceremony };
  }
  throw new Error("nobody was ever said to be like anything");
}

test("a later visit: yours, the board at rest, and never tonight", async () => {
  const page = await open("room=four");
  await expect(panel(page)).toContainText("You were a meddler in this puzzle.");
  await expect(panel(page)).toContainText(
    "Finished 22 answers someone else started.",
  );
  await expect(panel(page)).not.toContainText("Sena");
  expect(await lit(page)).toBeNull();
  await page.context().close();
});

test("after the ceremony and not before: your own squares are lit, and it says tonight", async () => {
  const page = await open("room=four&scene=live&when=today", PHONE, {
    clock: "2026-12-25T21:40:00-05:00",
  });
  await expect(panel(page)).toHaveCount(0);
  const { ms, early } = await untilSaid(page);
  expect(ms).toBeGreaterThan(10_000);
  expect(early).toBe(false);
  await expect(panel(page)).toContainText("You were a meddler tonight.");
  expect(await lit(page)).toBeGreaterThan(0);
  await page.context().close();
});

test("in a room with no titles it waits for the finish to be drawn", async () => {
  const page = await open("room=four&scene=live&alone=1", PHONE, {
    clock: "2026-12-26T13:00:00-05:00",
  });
  expect((await untilSaid(page)).early).toBe(false);
  await expect(panel(page)).toContainText("in this puzzle");
  await page.context().close();
});

test("a quiet phone says nothing until the TV is done", async () => {
  const at = { clock: "2026-12-25T21:40:00-05:00" };
  const stage = await open("room=four&scene=live&when=today", PHONE, at);
  const quiet = await open("room=four&scene=quiet&when=today", PHONE, at);
  const [there, here] = [await untilSaid(stage), await untilSaid(quiet)];
  expect(here.early).toBe(false);
  // Both ran from the same finish: the phone waits as long as the TV's stage plays, and then for its
  // own board to take its colours back.
  expect(here.ms).toBeGreaterThanOrEqual(there.ms);
  await stage.context().close();
  await quiet.context().close();
});

for (const [name, size] of [
  ["phone", PHONE],
  ["desk", DESK],
] as const)
  test(`${name}: Everyone brings in a row each, and a row lights one person's squares`, async () => {
    const page = await open("room=four", size);
    await panel(page).getByRole("button", { name: "Everyone" }).click();
    const back = panel(page).getByRole("button", { name: "Only you" });
    await expect(back).toHaveAttribute("aria-expanded", "true");
    await expect(panel(page).locator(".ps-name")).toHaveText([
      "You were a meddler in this puzzle.",
      "Sena was a metronome",
      "Ivo was a homebody",
      "Dario was a late bloomer",
    ]);
    // Yours is the one line on the page until somebody is pressed, and then it is theirs.
    const line = panel(page).locator(".ps-line");
    await expect(line).toHaveText([
      "Finished 22 answers someone else started.",
    ]);
    await part(page, "Ivo").click();
    await expect(part(page, "Ivo")).toHaveAttribute("aria-pressed", "true");
    await expect(line).toHaveText(["Put 36 of 55 squares in the same corner."]);
    await expect(part(page, "Ivo").locator(".ps-line")).toHaveCount(1);
    await page.mouse.move(1, 1);
    expect(await lit(page)).toBe(55);
    // One person at a time, and a second press puts the board back.
    await part(page, "Dario").click();
    await page.mouse.move(1, 1);
    expect(await lit(page)).toBe(24);
    await part(page, "Dario").click();
    await page.mouse.move(1, 1);
    expect(await lit(page)).toBeNull();
    // The way back is the same button, and Escape.
    await back.click();
    await expect(panel(page)).not.toContainText("Sena");
    await panel(page).getByRole("button", { name: "Everyone" }).click();
    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toContainText("Sena");
    await page.context().close();
  });

const boxes = (page: Page) =>
  page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll(".ec-paper .ec-row"));
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, height: r.height };
    };
    const head = document.querySelector(".ec-marquee");
    return {
      top: head
        ? box(head).bottom
        : box(document.querySelector(".er-column-page")!).top,
      before: box(rows.at(-2)!),
      end: box(rows.at(-1)!),
      words: box(
        document.querySelector('[data-part="personalities"] .ps-name')!,
      ),
      foot: box(document.querySelector(".ec-foot")!).top,
      rests: document
        .querySelector(".er-stage .eg-board")!
        .hasAttribute("data-rest"),
    };
  });
/** Scroll the log with a wheel, down for more than nothing. */
async function wheel(page: Page, by: number): Promise<void> {
  const at = (await page.locator(".ec-page").boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  for (let i = 0; i < Math.abs(by) / 20; i += 1)
    await page.mouse.wheel(0, Math.sign(by) * 20);
}

for (const [name, size] of [
  ["phone", PHONE],
  ["small phone", { width: 375, height: 667 }],
  ["desk", DESK],
] as const)
  test(`${name}: at rest Finished board stands under the row before it, and the words begin one notch below`, async () => {
    const page = await open("room=four", size);
    await expect(panel(page)).toBeVisible();
    await settle(page);
    const at = await boxes(page);
    // The row before is in sight, and not much more than it.
    expect(at.end.top - at.top).toBeGreaterThanOrEqual(47);
    expect(at.before.top).toBeGreaterThan(at.top - at.before.height);
    expect(at.end.top - at.top).toBeLessThanOrEqual(
      Math.max(48, at.before.height) + 1,
    );
    expect(at.words.top - at.end.bottom).toBeGreaterThanOrEqual(0);
    expect(at.words.top - at.end.bottom).toBeLessThan(16);
    expect(at.words.top).toBeLessThan(at.foot - 20);
    await page.context().close();
  });

test("the log goes on past Finished board with the board as it was, and up from it goes back through the solve", async () => {
  const page = await open("demo=around&room=four&shell=1", {
    width: 375,
    height: 667,
  });
  const next = page.getByRole("button", { name: "Choose next puzzle" });
  await expect(next).toBeAttached();
  await part(page, "Everyone").click();
  await part(page, "Ivo").press("Enter");
  await settle(page);
  const before = await boxes(page);
  await wheel(page, 900);
  await expect
    .poll(async () => (await next.boundingBox())!.y)
    .toBeLessThan(before.foot - 40);
  expect((await boxes(page)).end.top).toBeLessThan(before.end.top - 60);
  expect(await lit(page)).toBe(55);
  // Back to Finished board, and then past it into the log.
  await wheel(page, -1400);
  await expect.poll(async () => (await boxes(page)).rests).toBe(false);
  await expect.poll(() => lit(page)).toBeNull();
  await page.context().close();
});

test("the next puzzle is the log's last row, and the keyboard meets it after the words and before the controls", async () => {
  const page = await open("demo=around&room=four&shell=1", DESK);
  await expect(page.locator(".ec-page .crew-finish")).toContainText(
    "Solve another puzzle with Tuesday crew?",
  );
  await panel(page).getByRole("button", { name: "Everyone" }).focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Choose next puzzle" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(
      () => document.activeElement?.closest(".ec-foot") !== null,
    ),
  ).toBe(true);
  await page.context().close();
});

test("on a small phone the keyboard brings the next puzzle and the words back into sight", async () => {
  const page = await open("demo=around&room=four&shell=1", {
    width: 375,
    height: 667,
  });
  const everyone = panel(page).getByRole("button", { name: "Everyone" });
  const next = page.getByRole("button", { name: "Choose next puzzle" });
  await expect(next).toBeAttached();
  await everyone.focus();
  await page.keyboard.press("Tab");
  const seen = async (what: typeof next) => {
    const at = (await what.boundingBox())!;
    const { top, foot } = await boxes(page);
    return at.y >= top - 1 && at.y + at.height <= foot + 1;
  };
  await expect.poll(() => seen(next)).toBe(true);
  await page.keyboard.press("Shift+Tab");
  await expect(everyone).toBeFocused();
  await expect.poll(() => seen(everyone)).toBe(true);
  await page.context().close();
});

test("to a finger every row is 44 pixels and meets the next, and is pressed anywhere on it, the margin included", async () => {
  const page = await open("room=long", PHONE, { touch: true });
  await panel(page).getByRole("button", { name: "Everyone" }).tap();
  await settle(page);
  const rows = await panel(page)
    .locator(".ps-row")
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return [r.left, r.right, r.top, r.bottom] as const;
      }),
    );
  expect(rows.length).toBeGreaterThan(4);
  const column = (await page.locator(".er-column-page").boundingBox())!;
  for (const [i, [left, right, top, bottom]] of rows.entries()) {
    expect(bottom - top).toBeGreaterThanOrEqual(44);
    expect([left, right]).toEqual([column.x, column.x + column.width]);
    if (i > 0) expect(top).toBeCloseTo(rows[i - 1]![3], 1);
  }
  // In the margin, over a square, and at the far edge of one that is in sight.
  const { foot } = await boxes(page);
  const second = panel(page).locator(".ps-row").nth(1);
  for (const x of [4, 60, column.width - 4]) {
    const box = (await second.boundingBox())!;
    expect(box.y + box.height).toBeLessThan(foot);
    await page.touchscreen.tap(column.x + x, box.y + box.height / 2);
    await expect(second).toHaveAttribute("aria-pressed", "true");
    await second.press("Enter");
    await expect(second).toHaveAttribute("aria-pressed", "false");
    await settle(page);
  }
  await page.context().close();
});

test("whoever is pressed is still under the finger once their line has opened and another's has closed", async () => {
  const page = await open("room=twelve", { width: 440, height: 1100 });
  await panel(page).getByRole("button", { name: "Everyone" }).click();
  await settle(page);
  const row = (i: number) => panel(page).locator(".ps-row").nth(i);
  for (const i of [3, 5, 2, 4]) {
    const before = (await row(i).boundingBox())!.y;
    await row(i).evaluate((el) => (el as HTMLElement).click());
    // From the first frame, and once everything has come to its place.
    await frames(page, 1);
    expect(Math.abs((await row(i).boundingBox())!.y - before)).toBeLessThan(2);
    await settle(page);
    expect(Math.abs((await row(i).boundingBox())!.y - before)).toBeLessThan(2);
    await expect(panel(page).locator(".ps-line")).toHaveCount(1);
  }
  await page.context().close();
});

/** A finger drawn down by `dy` pixels, up for less than nothing, and let go at `speed` pixels a second. */
async function throwPage(
  page: Page,
  from: { x: number; y: number },
  dy: number,
  speed: number,
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const start = Date.now() / 1000;
  // Each touch says when it was, so the speed is the finger's and not that of the pipe it comes down.
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    moved: number,
    seconds: number,
  ) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      timestamp: start + seconds,
      touchPoints:
        type === "touchEnd" ? [] : [{ x: from.x, y: from.y + moved }],
    });
  await touch("touchStart", 0, 0);
  const moves = Math.ceil(Math.abs(dy) / speed / 0.008);
  for (let i = 1; i <= moves; i += 1)
    await touch("touchMove", (dy * i) / moves, i * 0.008);
  await touch("touchEnd", dy, (moves + 1) * 0.008);
  await cdp.detach();
}

test("a throw in the log runs on at the finger's speed and stops on a row, and one toward the end goes on through the finish", async () => {
  const page = await open(
    "demo=around&room=twelve&shell=1",
    { width: 390, height: 844 },
    { touch: true },
  );
  await expect(
    page.getByRole("button", { name: "Choose next puzzle" }),
  ).toBeAttached();
  await part(page, "Everyone").tap();
  await settle(page);
  const { top, foot } = await boxes(page);
  const at = await boxes(page);
  const x = 250;
  await throwPage(page, { x, y: top + 30 }, 200, 2400);
  const there = await atRest(page, async () => (await boxes(page)).end.top);
  // The log went on for more than the finger did, and a row stands on the line.
  expect(there - at.end.top).toBeGreaterThan(300);
  const off = await page.evaluate(() => {
    const middle = (el: Element) => {
      const r = el.getBoundingClientRect();
      return (el as HTMLElement).dataset["anchor"] === "first"
        ? r.top + 23
        : r.top + r.height / 2;
    };
    const tick = middle(document.querySelector(".ec-tick")!);
    return Math.min(
      ...Array.from(document.querySelectorAll(".ec-paper .ec-row")).map((el) =>
        Math.abs(middle(el) - tick),
      ),
    );
  });
  expect(off).toBeLessThan(1.6);
  // Back the other way, again and again, until one of them has gone through Finished board and on.
  for (let i = 0; i < 9; i += 1) {
    await throwPage(page, { x, y: foot - 20 }, -200, 2400);
    await atRest(page, async () => (await boxes(page)).end.top);
    if ((await boxes(page)).end.top < at.end.top + 1) break;
  }
  expect((await boxes(page)).end.top).toBeLessThan(at.end.top + 1);
  await page.context().close();
});

test("play, or a step, takes the page from a throw that is still running", async () => {
  const page = await open("room=twelve", PHONE, { touch: true });
  await settle(page);
  const { top } = await boxes(page);
  for (const key of ["Space", "ArrowLeft"]) {
    const { end } = await boxes(page);
    await throwPage(page, { x: 250, y: top + 30 }, 200, 2400);
    expect((await boxes(page)).end.top).toBeGreaterThan(end.top + 100);
    await page.keyboard.press(key);
    if (key === "Space")
      await expect(page.locator(".er-board[data-playing]")).toHaveCount(1);
    await frames(page, 40);
    // It has not been taken back by what was left of the throw.
    if (key === "Space")
      await expect(page.locator(".er-board[data-playing]")).toHaveCount(1);
    else {
      const at = await atRest(page, async () => (await boxes(page)).end.top);
      await frames(page, 30);
      expect((await boxes(page)).end.top).toBe(at);
    }
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await settle(page);
  }
  await page.context().close();
});

test("past the last row nothing is laid out or worked out again while the page moves", async () => {
  const page = await open(
    "demo=around&room=twelve&shell=1",
    { width: 390, height: 844 },
    { touch: true },
  );
  await part(page, "Everyone").tap();
  await settle(page);
  await frames(page, 30);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const count = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    const of = (name: string) =>
      metrics.find((metric) => metric.name === name)!.value;
    return [of("LayoutCount"), of("RecalcStyleCount")] as const;
  };
  const before = await boxes(page);
  const [layouts, styles] = await count();
  await throwPage(page, { x: 250, y: before.foot - 30 }, -160, 400);
  await frames(page, 20);
  const [after, again] = await count();
  expect((await boxes(page)).end.top).toBeLessThan(before.end.top - 100);
  // A few for the finger itself, and not one a frame of the forty or more that were drawn.
  expect(after - layouts).toBeLessThan(6);
  expect(again - styles).toBeLessThan(10);
  await page.context().close();
});

test("a drag that began on a row scrolls and presses nobody", async () => {
  const page = await open(
    "demo=around&room=long&shell=1",
    { width: 390, height: 660 },
    { touch: true },
  );
  await panel(page).getByRole("button", { name: "Everyone" }).tap();
  await settle(page);
  const before = await boxes(page);
  const row = await panel(page)
    .locator(".ps-row")
    .evaluateAll(
      (els, foot) =>
        els
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.bottom < foot)
          .map((r) => (r.top + r.bottom) / 2)
          .at(-1)!,
      before.foot,
    );
  await throwPage(page, { x: 200, y: row }, -110, 900);
  await atRest(page, async () => (await boxes(page)).end.top);
  expect((await boxes(page)).end.top).toBeLessThan(before.end.top - 80);
  expect(await lit(page)).toBeNull();
  await expect(panel(page).locator('[aria-pressed="true"]')).toHaveCount(0);
  await page.context().close();
});

test("the keyboard presses a row, and the room keeps its own keys", async () => {
  const page = await open("room=four", DESK);
  await panel(page).getByRole("button", { name: "Everyone" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await expect(part(page, "Dario")).toBeFocused();
  await page.keyboard.press("Space");
  expect(await lit(page)).toBe(24);
  await page.keyboard.press("Enter");
  expect(await lit(page)).toBeNull();
  // Neither key played the room or opened a word.
  await expect(page.locator(".er-board[data-playing]")).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  // Left steps to a moment: the rows wait under the log, out of reach, and its light goes.
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".ec-tail")).toHaveAttribute("inert", "");
  expect(await lit(page)).toBeNull();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".ec-tail")).not.toHaveAttribute("inert", "");
  expect(await lit(page)).toBeNull();
  await page.context().close();
});

test("the page keeps to a finger that takes the log off the finish, and a press on what waits below goes back", async () => {
  const page = await open("room=four");
  const box = (await page.locator(".er-column-page").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + 150;
  const before = await boxes(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 10);
  await page.mouse.move(x, y + 190, { steps: 12 });
  await frames(page, 4);
  const now = await boxes(page);
  expect(now.rests).toBe(false);
  expect(Math.abs(now.end.top - before.end.top - 180)).toBeLessThan(4);
  await page.mouse.up();
  await atRest(page, async () => (await boxes(page)).end.top);
  // To the row before the last, with what follows waiting under it.
  for (let i = 0; i < 12; i += 1) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await settle(page);
  const words = (await panel(page).boundingBox())!;
  await page.mouse.click(x, words.y + 20);
  await expect.poll(async () => (await boxes(page)).rests).toBe(true);
  await page.context().close();
});

test("somebody who placed nothing, and somebody who joined after, read everyone's and light them", async () => {
  for (const who of ["self=none", "as=late"]) {
    const page = await open(`room=four&${who}`);
    await expect(panel(page).locator(".ps-name").first()).toHaveText(
      "Mara was a meddler",
    );
    await expect(panel(page)).not.toContainText("You were");
    await part(page, "Ivo").click();
    await page.mouse.move(1, 1);
    expect(await lit(page)).toBe(55);
    await page.context().close();
  }
});

test("someone who left is Someone, and alone there is nothing to say", async () => {
  const page = await open("room=four&left=2");
  await panel(page).getByRole("button", { name: "Everyone" }).click();
  await expect(panel(page)).toContainText("Someone was a metronome");
  await page.context().close();
  const solo = await open("room=solo");
  await settle(solo);
  await expect(panel(solo)).toHaveCount(0);
  await solo.context().close();
});

test("twelve people and long names stay in their column, and whoever is pressed stays in sight", async () => {
  for (const size of [{ width: 375, height: 667 }, PHONE, DESK])
    for (const room of ["twelve", "long"]) {
      const page = await open(`room=${room}`, size);
      await panel(page).getByRole("button", { name: "Everyone" }).click();
      const last = panel(page).locator(".ps-others .ps-row").last();
      await expect(last).toBeVisible();
      await settle(page);
      await last.click();
      await expect(last).toHaveAttribute("aria-pressed", "true");
      await expect(
        panel(page).locator('.ps-row[aria-pressed="true"]'),
      ).toHaveCount(1);
      await settle(page);
      const at = await page.evaluate(() => {
        const box = (s: string) =>
          document.querySelector(s)!.getBoundingClientRect();
        const column = box(".er-column-page");
        const row = box('.ps-row[aria-pressed="true"]');
        const foot = box(".ec-foot");
        return {
          wide: Array.from(
            document.querySelectorAll(".ps-name, .ps-line, .ps-square"),
          ).every((el) =>
            Array.from(el.getClientRects()).every(
              (r) => r.left >= column.left && r.right <= column.right,
            ),
          ),
          line: row.top >= column.top && row.bottom <= foot.top + 1,
          page: document.documentElement.scrollWidth <= innerWidth,
        };
      });
      expect(at, `${room} at ${size.width}`).toEqual({
        wide: true,
        line: true,
        page: true,
      });
      // The page ends where what follows does, a little over the bar, however tall it has grown.
      const end = await page.evaluate(() => {
        const log = document.querySelector(".ec-page")!;
        log.scrollTop = log.scrollHeight;
        const foot = document
          .querySelector(".ec-foot")!
          .getBoundingClientRect();
        const last = document
          .querySelector(".ec-tail")!
          .getBoundingClientRect();
        return foot.top - last.bottom;
      });
      expect(end, `${room} at ${size.width}`).toBeGreaterThanOrEqual(0);
      expect(end, `${room} at ${size.width}`).toBeLessThanOrEqual(24);
      await page.context().close();
    }
});

test("the titles' row over it holds still, a name a dot's width too long for its line included", async () => {
  // At 440 px this room's longest name fits beside its title only without the dot between them.
  const page = await open("room=seven");
  await expect(panel(page)).toBeVisible();
  await settle(page);
  const heights = await page.evaluate(async () => {
    const seen = new Set<number>();
    for (let i = 0; i < 12; i += 1) {
      await new Promise(requestAnimationFrame);
      seen.add(
        document.querySelector<HTMLElement>(".ec-marquee")!.offsetHeight,
      );
    }
    return Array.from(seen);
  });
  expect(heights).toHaveLength(1);
  await page.context().close();
});

test("Reduce Motion fades and moves nothing", async () => {
  const page = await open("room=four", PHONE, { reducedMotion: "reduce" });
  await expect(panel(page)).toBeVisible();
  expect(
    await panel(page).evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("ec-in");
  await page.context().close();
});

test("every initial reads on its colour, at rest and pressed, in every look", async () => {
  const LOOKS = {
    light: ["studio", "pink", "library", "blueprint", "straw", "umber"],
    dark: [
      "studio",
      "pink",
      "library",
      "blueprint",
      "straw",
      "umber",
      "oled",
      "dusk",
    ],
  };
  for (const [theme, palettes] of Object.entries(LOOKS)) {
    const context = await browser.newContext({
      ...PINNED,
      viewport: PHONE,
      colorScheme: theme as "light" | "dark",
    });
    const page = await context.newPage();
    await page.goto(`${web.url}/?demo=endgame&titles=1&room=twelve`);
    await panel(page).getByRole("button", { name: "Everyone" }).click();
    await page.addStyleTag({ content: "*{transition:none!important}" });
    for (const palette of palettes) {
      const worst = await page.evaluate((look) => {
        document.documentElement.setAttribute("data-palette", look);
        const ctx = document.createElement("canvas").getContext("2d", {
          willReadFrequently: true,
        })!;
        /** A colour's light, or that of two laid over one another. */
        const lum = (color: string, over = "", share = 1): number => {
          ctx.globalAlpha = 1;
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          if (over !== "") {
            ctx.globalAlpha = share;
            ctx.fillStyle = over;
            ctx.fillRect(0, 0, 1, 1);
          }
          const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data)
            .slice(0, 3)
            .map((v) => v / 255)
            .map((v) =>
              v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
            ) as [number, number, number];
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        let least = Infinity;
        for (const pressed of ["false", "true"])
          for (const el of Array.from(document.querySelectorAll(".ps-row"))) {
            el.setAttribute("aria-pressed", pressed);
            const square = el.querySelector(".ps-square")!;
            const wash = getComputedStyle(square.querySelector("i")!);
            const a = lum(getComputedStyle(square.querySelector("b")!).color);
            const b = lum(
              getComputedStyle(square).backgroundColor,
              wash.backgroundColor,
              Number(wash.opacity),
            );
            least = Math.min(
              least,
              (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
            );
          }
        return least;
      }, palette);
      expect.soft(worst, `${palette} by ${theme}`).toBeGreaterThanOrEqual(4.5);
    }
    await context.close();
  }
});
