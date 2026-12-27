// What everyone was like, on a finished room's page (design/post-game/PERSONALITIES.md): nothing until
// the ceremony is over, here or on the room's TV; then the reader's own sentence, everyone's one press
// away, and one person's squares lit at a time, by pointer or by key. All of it goes on from the log's
// last row, on the same page, with the next puzzle after it (ENDGAME.md 5.10).
//
// No backend: the built client's `?demo=endgame` lab, whose people were given theirs by the real rules
// (apps/web/src/demo/personalitiesFixture.ts). The ceremony runs on Playwright's clock.
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, frames, settle } from "./settle";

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
  test(`${name}: Everyone opens the sentence, and a part lights one person's squares`, async () => {
    const page = await open("room=four", size);
    await panel(page).getByRole("button", { name: "Everyone" }).click();
    const back = panel(page).getByRole("button", { name: "Only you" });
    await expect(back).toHaveAttribute("aria-expanded", "true");
    await expect(panel(page)).toContainText(
      "Sena was a metronome, Ivo was a homebody, and Dario was a late bloomer.",
    );
    await part(page, "Ivo").click();
    await expect(part(page, "Ivo")).toHaveAttribute("aria-pressed", "true");
    await expect(panel(page)).toContainText(
      "Put 36 of 55 squares in the same corner.",
    );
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
      words: box(document.querySelector('[data-part="personalities"] p')!),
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

test("to a finger every line is 44 pixels, with no ground between lines or beside a part that does nothing", async () => {
  const page = await open("room=long", PHONE, { touch: true });
  await panel(page).getByRole("button", { name: "Everyone" }).tap();
  await settle(page);
  const say = panel(page).locator(".ps-say");
  const lines = await say.evaluate((el) => {
    const height = parseFloat(getComputedStyle(el).lineHeight);
    return { height, many: el.clientHeight / height };
  });
  expect(lines.height).toBeGreaterThanOrEqual(44);
  expect(lines.many).toBeGreaterThan(4);
  // Down the middle, and down both edges, of the lines in sight: always somebody.
  const box = (await say.boundingBox())!;
  for (const x of [box.x + 2, box.x + box.width / 2, box.x + box.width - 2])
    for (let y = box.y + 2; y < box.y + lines.height * 2; y += 7) {
      await page.touchscreen.tap(x, y);
      const pressed = await say
        .locator('[aria-pressed="true"]')
        .evaluateAll((els) =>
          els.map((el) =>
            Array.from(el.getClientRects()).map((r) => [r.top, r.bottom]),
          ),
        );
      expect(pressed, `nobody at ${x}, ${y}`).toHaveLength(1);
      // On the line that was pressed.
      expect(
        pressed[0]!.some(([top, bottom]) => y > top! - 6 && y < bottom! + 6),
        `another line at ${x}, ${y}`,
      ).toBe(true);
      await panel(page).locator('[aria-pressed="true"]').first().press("Enter");
    }
  await page.context().close();
});

test("a throw up the page on a phone runs on to the next puzzle, and a drag that began on a part presses nobody", async () => {
  const page = await open(
    "demo=around&room=long&shell=1",
    { width: 390, height: 660 },
    { touch: true },
  );
  await panel(page).getByRole("button", { name: "Everyone" }).tap();
  await settle(page);
  // The middle of the first line that is somebody's and clear of the top's fade. The log rests at one of
  // two heights here, so no fixed height is always on a line and not between two.
  const x = 60;
  const y = await panel(page)
    .locator(".ps-part")
    .evaluateAll(
      (els, [at, from]) =>
        els
          .flatMap((el) => Array.from(el.getClientRects()))
          .filter((r) => r.left < at! && r.right > at!)
          .map((r) => (r.top + r.bottom) / 2)
          .find((middle) => middle > from!)!,
      [x, (await boxes(page)).top + 40],
    );
  expect(
    await page.evaluate(
      ([px, py]) =>
        document.elementFromPoint(px!, py!)?.closest(".ps-part") !== null,
      [x, y],
    ),
  ).toBe(true);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, at?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: at === undefined ? [] : [{ x, y: at }],
    });
  const before = await boxes(page);
  await touch("touchStart", y);
  for (let i = 1; i <= 8; i += 1) {
    await touch("touchMove", y - i * 14);
    await frames(page, 1);
  }
  await touch("touchEnd");
  // It went further than the finger did.
  await expect
    .poll(async () => (await boxes(page)).end.top)
    .toBeLessThan(before.end.top - 140);
  expect(await lit(page)).toBeNull();
  await expect(panel(page).locator('[aria-pressed="true"]')).toHaveCount(0);
  await page.context().close();
});

test("the keyboard presses a part, and the room keeps its own keys", async () => {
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
  // Left steps to a moment: the sentence waits under the log, out of reach, and its light goes.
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
  await page.mouse.move(x, y + 70, { steps: 6 });
  await frames(page, 4);
  const now = await boxes(page);
  expect(now.rests).toBe(false);
  expect(Math.abs(now.end.top - before.end.top - 60)).toBeLessThan(4);
  await page.mouse.up();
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
    await expect(panel(page)).toContainText("Mara was a meddler, Sena was a");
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
      const parts = panel(page).locator(".ps-part");
      await parts.last().click();
      const at = await page.evaluate(() => {
        const box = (s: string) =>
          document.querySelector(s)!.getBoundingClientRect();
        const column = box(".er-column-page");
        const line = box(".ps-under");
        const foot = box(".ec-foot");
        return {
          wide: Array.from(document.querySelectorAll(".ps-part")).every((el) =>
            Array.from(el.getClientRects()).every(
              (r) => r.left >= column.left && r.right <= column.right,
            ),
          ),
          line: line.top >= column.top && line.bottom <= foot.top + 1,
          page: document.documentElement.scrollWidth <= innerWidth,
        };
      });
      expect(at, `${room} at ${size.width}`).toEqual({
        wide: true,
        line: true,
        page: true,
      });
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

test("every part reads on its colour, at rest and pressed, in every look", async () => {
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
        const lum = (color: string): number => {
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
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
          for (const el of Array.from(document.querySelectorAll(".ps-part"))) {
            el.setAttribute("aria-pressed", pressed);
            const s = getComputedStyle(el);
            const [a, b] = [lum(s.color), lum(s.backgroundColor)];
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
