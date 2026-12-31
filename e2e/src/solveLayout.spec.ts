// The solve page's frame on a desk and a tablet (design/solve/FRAME.md): the board stands still
// whatever the clue, the clue after yours is in view, the clues go where a person puts them, and the
// line beside the board makes the board larger and smaller. The room is the built client's
// `?demo=flare` lab: the live room on a synthetic store, with clues long and short. No backend.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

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

async function room(
  width: number,
  height: number,
  options: BrowserContextOptions = {},
): Promise<Page> {
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width, height },
    ...options,
  });
  const page = await context.newPage();
  await page.goto(`${web.url}/?demo=flare`);
  await expect(page.locator("[data-testid=grid] svg").first()).toBeVisible();
  await settle(page);
  return page;
}

const boardOf = (page: Page): Promise<number[]> =>
  page
    .locator(".board-fit")
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    });
const placeOf = (page: Page) =>
  page.locator(".solve-frame").getAttribute("data-framed");
const list = (page: Page, direction: "across" | "down") =>
  page.locator(`[data-place=${direction}]`);

const SIZES: readonly [number, number][] = [
  [820, 1180],
  [1180, 820],
  [960, 1000],
  [960, 540],
  [1440, 900],
  [2560, 1300],
];

for (const [width, height] of SIZES) {
  test(`at ${width} by ${height}, going through every clue: the board never changes size or moves, and the clue after yours is in view`, async () => {
    // With less motion a list is where it is going at once, which is what is measured here.
    const page = await room(width, height, { reducedMotion: "reduce" });
    await page.locator("[data-testid=grid]").focus();
    const board = await boardOf(page);
    // Inside the window, whole.
    expect(board[0]).toBeGreaterThanOrEqual(0);
    expect(board[1]! + board[3]!).toBeLessThanOrEqual(height);
    const longest = { clue: "", height: 0 };
    for (let i = 0; i < 82; i++) {
      await page.keyboard.press("Tab");
      const seen = await page.evaluate(() => {
        const band = Array.from(
          document.querySelectorAll<HTMLElement>("[data-part=clue-band]"),
        ).find((el) => el.offsetWidth > 0)!;
        const row = Array.from(
          document.querySelectorAll<HTMLElement>("[data-part=clues] li"),
        ).find(
          (li) =>
            li.offsetWidth > 0 &&
            li.firstElementChild!.classList.contains("bg-amber-5"),
        );
        const next = row?.nextElementSibling?.getBoundingClientRect();
        let box = row?.parentElement ?? null;
        while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY))
          box = box.parentElement;
        const view = box?.getBoundingClientRect();
        return {
          clue: band.textContent ?? "",
          band: band.getBoundingClientRect().height,
          next:
            next === undefined ||
            view === undefined ||
            (next.top >= view.top - 1 && next.top + 20 <= view.bottom + 1),
        };
      });
      if (seen.clue.length > longest.clue.length) longest.clue = seen.clue;
      expect(await boardOf(page), seen.clue).toEqual(board);
      expect(seen.next, `the clue after ${seen.clue}`).toBe(true);
    }
    // The room has a clue long enough to wrap any band here.
    expect(longest.clue.length).toBeGreaterThan(150);
    await page.context().close();
  });
}

test("the clues go where a person puts them, from the panel their own square opens, and each kind of window keeps its own", async () => {
  const page = await room(1440, 900);
  expect(await placeOf(page)).toBe("sides");
  const open = () => page.locator("[data-part=self]").click();
  const place = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  await open();
  await expect(place("Automatic")).toBeChecked();
  for (const [name, framed] of [
    ["Right", "right"],
    ["Left", "left"],
    ["Under", "under"],
    ["Either side", "sides"],
  ] as const) {
    await place(name).click();
    expect(await placeOf(page)).toBe(framed);
    await expect(place(name)).toBeChecked();
  }
  // The arrow keys move the choice, as in any radio group.
  await page.keyboard.press("ArrowRight");
  await expect(place("Right")).toBeChecked();
  await expect(place("Right")).toBeFocused();
  await page.keyboard.press("Escape");

  await page.reload();
  await expect(page.locator("[data-testid=grid] svg").first()).toBeVisible();
  expect(await placeOf(page)).toBe("right");
  // Held up, the window has its own choice, still the page's.
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect.poll(() => placeOf(page)).toBe("under");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => placeOf(page)).toBe("right");
  await page.context().close();
});

test("a kept layout that cannot be read is the page's own choice", async () => {
  const page = await room(1440, 900);
  for (const bad of ["{", '{"wide":{"place":"ceiling","board":-3}}']) {
    await page.evaluate(
      (value) => localStorage.setItem("crossy:solve-layout", value),
      bad,
    );
    await page.reload();
    await expect(page.locator("[data-testid=grid] svg").first()).toBeVisible();
    expect(await placeOf(page)).toBe("sides");
    await expect(list(page, "across")).toBeVisible();
  }
  await page.context().close();
});

test("\\ hides the clues and brings them back, and nothing else moves", async () => {
  const page = await room(1440, 900);
  await page.locator("[data-testid=grid]").focus();
  const board = await boardOf(page);
  await page.keyboard.press("\\");
  await expect(list(page, "across")).toHaveCount(0);
  await expect(list(page, "down")).toHaveCount(0);
  expect(await boardOf(page)).toEqual(board);
  // The key wrote nothing, and typing goes on.
  await expect(page.locator("[data-testid=grid]")).toBeFocused();
  await page.keyboard.press("\\");
  await expect(list(page, "across")).toBeVisible();
  await page.context().close();
});

test("the line beside the board: a drag moves the board's edge with the pointer, Escape puts it back, a double-click is the usual size", async () => {
  const page = await room(1440, 900);
  const line = page.getByRole("separator", { name: "Board size" }).first();
  const at = async () => (await line.boundingBox())!;
  const usual = await boardOf(page);
  const start = await at();
  const [x, y] = [start.x + start.width / 2, 500];

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 70, y, { steps: 5 });
  expect((await at()).x - start.x).toBeCloseTo(70, -1);
  expect((await boardOf(page))[2]).toBeLessThan(usual[2]! - 100);
  await page.keyboard.press("Escape");
  expect(await boardOf(page)).toEqual(usual);
  await page.mouse.up();
  expect(await boardOf(page)).toEqual(usual);

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50, y, { steps: 5 });
  await page.mouse.up();
  const smaller = await boardOf(page);
  expect(smaller[2]).toBeLessThan(usual[2]! - 60);
  await page.reload();
  await expect(page.locator("[data-testid=grid] svg").first()).toBeVisible();
  expect(await boardOf(page)).toEqual(smaller);

  await line.focus();
  await page.keyboard.press("ArrowLeft");
  expect((await boardOf(page))[2]).toBeGreaterThan(smaller[2]!);
  await line.dblclick();
  expect(await boardOf(page)).toEqual(usual);
  // It can go no larger than the window holds.
  await page.keyboard.press("ArrowLeft");
  expect(await boardOf(page)).toEqual(usual);
  await page.context().close();
});

test("the line beside the board drags by touch, and its reach is off the board", async () => {
  const page = await room(1180, 820, { hasTouch: true, isMobile: true });
  // By touch the keys stand under the frame (touchKeys.spec.ts), and a size of one's own waits for them to
  // go.
  await expect(page.getByRole("separator")).toHaveCount(0);
  await page.locator("header [data-part=keys]").tap();
  const line = page.getByRole("separator", { name: "Board size" });
  await expect(line).toBeVisible();
  await settle(page);
  const box = (await line.boundingBox())!;
  const board = await boardOf(page);
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(board[0]! + board[2]! - 0.5);
  const touch = await page.context().newCDPSession(page);
  const point = (x: number) => [{ x, y: 400 }];
  const x = box.x + 20;
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: point(x),
  });
  for (const by of [-20, -60, -100])
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: point(x + by),
    });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect
    .poll(async () => (await boardOf(page))[2])
    .toBeLessThan(board[2]! - 80);
  await page.context().close();
});

test("a phone has no lists, no line and no arrangements", async () => {
  const page = await room(390, 844, { hasTouch: true, isMobile: true });
  expect(await placeOf(page)).toBeNull();
  await expect(list(page, "across")).toHaveCount(0);
  await expect(page.getByRole("separator")).toHaveCount(0);
  await page.locator("[data-part=self]").click();
  await expect(page.getByRole("switch").first()).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await page.context().close();
});

test("a room its host ended says so in the window, clear of the board and the reactions, at every size", async () => {
  const page = await room(1440, 900);
  await page.evaluate(() => {
    const { store } = (
      window as unknown as {
        flareLab: { store: { receive: (message: unknown) => void } };
      }
    ).flareLab;
    store.receive({
      type: "gameAbandoned",
      seq: 2,
      by: "u-mara",
      at: new Date().toISOString(),
    });
  });
  const line = page.getByText("The host ended this game");
  for (const [width, height] of [...SIZES, [390, 844] as const]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await expect(line).toBeInViewport({ ratio: 1 });
    const clear = await line.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const said = range.getBoundingClientRect();
      const apart = (selector: string) => {
        const other = document.querySelector(selector)!.getBoundingClientRect();
        return (
          said.right <= other.left ||
          other.right <= said.left ||
          said.bottom <= other.top ||
          other.bottom <= said.top
        );
      };
      const top = document.elementFromPoint(
        said.x + said.width / 2,
        said.y + said.height / 2,
      );
      return {
        board: apart(".board-fit"),
        reactions: apart(".flare-tray > *"),
        uncovered: top === el || el.contains(top),
      };
    });
    expect(clear, `${width} by ${height}`).toEqual({
      board: true,
      reactions: true,
      uncovered: true,
    });
  }
  // Nothing to arrange on a frozen board.
  await expect(page.getByRole("separator")).toHaveCount(0);
  await page.context().close();
});
