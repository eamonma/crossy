// What everyone was like, on a finished room's page (design/post-game/PERSONALITIES.md): nothing until
// the ceremony is over, here or on the room's TV; then the reader's own sentence, everyone's one press
// away, and one person's squares lit at a time, by pointer or by key.
//
// No backend: the built client's `?demo=endgame` lab, whose people were given theirs by the real rules
// (apps/web/src/demo/personalitiesFixture.ts). The ceremony runs on Playwright's clock.
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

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
  over: { clock?: string; reducedMotion?: "reduce" } = {},
): Promise<Page> {
  const context = await browser.newContext({
    ...PINNED,
    timezoneId: "America/Toronto",
    viewport: size,
    ...(over.reducedMotion ? { reducedMotion: over.reducedMotion } : {}),
  });
  const page = await context.newPage();
  if (over.clock !== undefined) {
    const at = Date.parse(over.clock);
    await page.clock.install({ time: at });
    await page.clock.pauseAt(at + 500);
  }
  await page.goto(`${web.url}/?demo=endgame&titles=1&${query}`);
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
    const everyone = panel(page).getByRole("button", { name: "Everyone" });
    await everyone.click();
    await expect(everyone).toHaveAttribute("aria-expanded", "true");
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
  // Left steps to a moment: the log comes back, and the light goes with the sentence.
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowLeft");
  await expect(panel(page)).toHaveCount(0);
  expect(await lit(page)).toBeNull();
  await page.keyboard.press("ArrowRight");
  await expect(panel(page)).toBeVisible();
  expect(await lit(page)).toBeNull();
  await page.context().close();
});

test("on a phone the log is still under the sentence: a drag brings it back", async () => {
  const page = await open("room=four");
  const box = (await page.locator(".er-column-page").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height - 110;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 120, { steps: 6 });
  await expect(panel(page)).toHaveCount(0);
  await page.mouse.up();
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
