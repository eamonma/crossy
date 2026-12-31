// The on-screen keys on a wide touchscreen (design/solve/FRAME.md W8): they stand under the frame, never
// over it, while touch is how the person is playing, and go when a keyboard is. A desk with a mouse never
// has them, and a phone always does. The room is the built client's `?demo=flare` lab, as in
// solveLayout.spec.ts. That the loading page draws the same board is roomLayout.spec.ts's.
//
// Stills of each tablet in both themes land in TOUCH_SHOTS (or test-results).

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { frames, PINNED, settle } from "./settle";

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

const SHOTS = process.env["TOUCH_SHOTS"] ?? "test-results";
const TOUCH = { hasTouch: true, isMobile: true } as const;
const KEYS = '[aria-label="On-screen keyboard"]';

async function room(
  width: number,
  height: number,
  options: BrowserContextOptions = {},
  before: (page: Page) => Promise<void> = () => Promise.resolve(),
): Promise<Page> {
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width, height },
    screen: { width, height },
    ...options,
  });
  const page = await context.newPage();
  await before(page);
  await open(page);
  return page;
}
async function open(page: Page): Promise<void> {
  await page.goto(`${web.url}/?demo=flare`);
  await expect(page.locator("[data-testid=grid] svg").first()).toBeVisible();
  await settle(page);
}

const keys = (page: Page) => page.locator(KEYS);
const key = (page: Page, name: string) =>
  keys(page).getByRole("button", { name, exact: true });
type Box = [x: number, y: number, width: number, height: number];
const boxOf = (page: Page, selector: string): Promise<Box> =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map(
        (v) => Math.round(v * 10) / 10,
      ) as [number, number, number, number];
    });
const boardOf = (page: Page) => boxOf(page, ".board-fit");
const inset = (page: Page): Promise<number> =>
  page.evaluate(() =>
    parseFloat(
      document.documentElement.style.getPropertyValue("--keys-inset") || "0",
    ),
  );

/** The first square nobody has filled, and its middle. */
const emptySquare = (page: Page) =>
  page.evaluate(() => {
    const { store } = (
      window as unknown as {
        flareLab: { store: { renderValue: (cell: number) => string | null } };
      }
    ).flareLab;
    const square = Array.from(
      document.querySelectorAll<SVGElement>("[data-testid=grid] [data-square]"),
    ).find((el) => store.renderValue(Number(el.dataset["square"])) === null)!;
    const r = square.getBoundingClientRect();
    return {
      cell: Number(square.dataset["square"]),
      x: r.x + r.width / 2,
      y: r.y + r.height / 2,
    };
  });
const letterIn = (page: Page, cell: number) =>
  page.evaluate(
    (at) =>
      (
        window as unknown as {
          flareLab: { store: { renderValue: (cell: number) => string | null } };
        }
      ).flareLab.store.renderValue(at),
    cell,
  );
const tapBoard = async (page: Page): Promise<number> => {
  const { cell, x, y } = await emptySquare(page);
  await page.touchscreen.tap(x, y);
  return cell;
};

const TABLETS = [
  [1180, 820],
  [820, 1180],
  [1133, 744],
  [1376, 1032],
] as const;

for (const [width, height] of TABLETS) {
  test(`at ${width} by ${height} by touch, the keys stand under the frame, type into the board, and nothing overlaps`, async () => {
    const page = await room(width, height, TOUCH);
    await expect(keys(page)).toBeVisible();
    const cell = await tapBoard(page);
    await key(page, "A").tap();
    await expect.poll(() => letterIn(page, cell)).toBe("A");

    const parts = await page.evaluate((sel) => {
      const boxes: Record<string, DOMRect> = {};
      for (const el of Array.from(
        document.querySelectorAll<HTMLElement>(
          `.solve-frame [data-place], ${sel}`,
        ),
      )) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0)
          boxes[el.dataset["place"] ?? "keys"] = r;
      }
      const names = Object.keys(boxes);
      const over = names.flatMap((a, i) =>
        names.slice(i + 1).flatMap((b) => {
          const [p, q] = [boxes[a]!, boxes[b]!];
          return p.left < q.right - 0.5 &&
            q.left < p.right - 0.5 &&
            p.top < q.bottom - 0.5 &&
            q.top < p.bottom - 0.5
            ? [`${a} and ${b}`]
            : [];
        }),
      );
      const frame = document
        .querySelector(".solve-frame")!
        .getBoundingClientRect();
      const row = document.querySelector(`${sel} .keys-row`)!;
      return {
        names,
        over,
        frame: { left: frame.left, right: frame.right, bottom: frame.bottom },
        keys: boxes["keys"]!,
        row: row.getBoundingClientRect(),
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      };
    }, KEYS);
    expect(parts.names).toEqual(
      expect.arrayContaining([
        "band",
        "board",
        "tray",
        "across",
        "down",
        "keys",
      ]),
    );
    expect(parts.over).toEqual([]);
    // Under the frame, the whole of its width, and inside the window.
    expect(parts.keys.top).toBeCloseTo(parts.frame.bottom, 0);
    expect(parts.keys.left).toBeCloseTo(parts.frame.left, 0);
    expect(parts.keys.right).toBeCloseTo(parts.frame.right, 0);
    expect(parts.keys.bottom).toBeLessThanOrEqual(height);
    // The keys themselves are a keyboard's width, in the middle.
    expect(parts.row.width).toBeCloseTo(40 * parts.rem, 0);
    expect(parts.row.left + parts.row.width / 2).toBeCloseTo(
      parts.keys.left + parts.keys.width / 2,
      0,
    );
    // What rides over the keys clears them, down to the window's foot.
    expect(await inset(page)).toBeCloseTo(height - parts.keys.top, 0);
    await page.context().close();
  });
}

test("a letter from a keyboard puts the keys away and the board grows, and a touch on the board brings both back", async () => {
  const page = await room(1180, 820, TOUCH);
  const small = await boardOf(page);
  const cell = await tapBoard(page);
  // A press of ours leaves the keyboard with the board, so what is typed next is heard there.
  await key(page, "A").tap();
  await expect.poll(() => letterIn(page, cell)).toBe("A");
  await expect(page.locator("[data-testid=grid]")).toBeFocused();
  // No other key says anything about how the person plays.
  await page.keyboard.press("Shift");
  await page.keyboard.press("Tab");
  await expect(keys(page)).toBeVisible();

  await page.keyboard.press("b");
  await expect(keys(page)).toBeHidden();
  await expect
    .poll(async () => (await boardOf(page))[2])
    .toBeGreaterThan(small[2] + 50);
  expect(await inset(page)).toBe(0);
  const large = await boardOf(page);

  // A mouse changes nothing.
  const at = await emptySquare(page);
  await page.mouse.click(at.x, at.y);
  await frames(page);
  await expect(keys(page)).toBeHidden();
  expect(await boardOf(page)).toEqual(large);

  // The square touched is the square chosen, though the board moves under the finger.
  const touched = await tapBoard(page);
  await expect(keys(page)).toBeVisible();
  await expect.poll(() => boardOf(page)).toEqual(small);
  await key(page, "C").tap();
  await expect.poll(() => letterIn(page, touched)).toBe("C");
  await page.context().close();
});

test("what was last played with is remembered, and stands from the first frame", async () => {
  const page = await room(820, 1180, TOUCH);
  await page.locator("[data-testid=grid]").focus();
  await page.keyboard.press("ArrowRight");
  await expect(keys(page)).toBeHidden();
  await open(page);
  await expect(keys(page)).toBeHidden();
  await tapBoard(page);
  await expect(keys(page)).toBeVisible();
  await open(page);
  await expect(keys(page)).toBeVisible();
  await page.context().close();
});

test("a laptop with a touchscreen starts without the keys, and has them from the first touch on the board", async () => {
  const page = await room(1440, 900, { hasTouch: true }, async (page) => {
    // A laptop's first pointer is its trackpad. A browser given a touchscreen here says it is the finger.
    await page.addInitScript(() => {
      const ask = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        ask(query === "(pointer: coarse)" ? "not all" : query);
    });
  });
  await expect(keys(page)).toBeHidden();
  await page.locator("[data-part=clues] li button:not(.sr-only)").nth(3).tap();
  await expect(keys(page)).toBeHidden();
  await tapBoard(page);
  await expect(keys(page)).toBeVisible();
  await page.context().close();
});

test("a desk with a mouse never has the keys", async () => {
  const page = await room(1440, 900);
  const board = await boardOf(page);
  await expect(keys(page)).toBeHidden();
  const { x, y, cell } = await emptySquare(page);
  await page.mouse.click(x, y);
  await page.keyboard.press("a");
  await expect.poll(() => letterIn(page, cell)).toBe("A");
  await expect(keys(page)).toBeHidden();
  expect(await boardOf(page)).toEqual(board);
  expect(await inset(page)).toBe(0);
  await page.context().close();
});

test("a phone keeps its keys whatever is typed on, and they are as wide as it is", async () => {
  const page = await room(390, 844, TOUCH);
  const before = [await boxOf(page, KEYS), await boardOf(page)];
  expect(before[0]).toEqual([0, 844 - before[0]![3], 390, before[0]![3]]);
  await tapBoard(page);
  await page.keyboard.press("b");
  await settle(page);
  await expect(keys(page)).toBeVisible();
  expect([await boxOf(page, KEYS), await boardOf(page)]).toEqual(before);
  expect(await inset(page)).toBe(before[0]![3]);
  await page.context().close();
});

test("a phone on its side has no room for keys, and its board stays as it was", async () => {
  const page = await room(844, 390, TOUCH);
  await expect(page.locator(".solve-frame")).toBeVisible();
  await expect(keys(page)).toBeHidden();
  await tapBoard(page);
  await expect(keys(page)).toBeHidden();
  await page.context().close();
});

test("a room its host ended has no keys on a tablet, and its board has their room", async () => {
  const page = await room(1180, 820, TOUCH);
  const small = await boardOf(page);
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
  await expect(keys(page)).toHaveCount(0);
  await expect
    .poll(async () => (await boardOf(page))[2])
    .toBeGreaterThan(small[2] + 50);
  expect(await inset(page)).toBe(0);
  await page.context().close();
});

for (const [width, height] of TABLETS)
  for (const colorScheme of ["light", "dark"] as const)
    test(`still: ${width} by ${height}, ${colorScheme}`, async () => {
      const page = await room(width, height, {
        ...TOUCH,
        deviceScaleFactor: 2,
        colorScheme,
      });
      await tapBoard(page);
      await settle(page);
      await expect(keys(page)).toBeVisible();
      await page.screenshot({
        path: `${SHOTS}/keys-${width}x${height}-${colorScheme}.png`,
      });
      await page.context().close();
    });
