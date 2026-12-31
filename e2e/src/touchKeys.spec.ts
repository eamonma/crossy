// The on-screen keys on a wide touchscreen (design/solve/FRAME.md W8): they stand under the frame, never
// over it, where a finger is the main pointer. A keyboard puts them away for the rest of the room, a
// button brings them back, and nothing else does. A desk with a mouse has neither, and a phone always has
// its keys. The room is the built client's `?demo=flare` lab, as in solveLayout.spec.ts. That the loading
// page draws the same board is roomLayout.spec.ts's.
//
// Stills of each tablet in both themes land in TOUCH_SHOTS (or test-results).

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { atRest, frames, PINNED, settle } from "./settle";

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
  // The board grows a frame or two after the keys go: a square measured before that is no longer there.
  await atRest(page, () => boardOf(page));
  const { cell, x, y } = await emptySquare(page);
  await page.touchscreen.tap(x, y);
  return cell;
};

const TABLETS = [
  [1180, 820],
  [820, 1180],
  [1133, 744],
  [1376, 1032],
  [951, 580],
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
        frame: {
          left: frame.left,
          top: frame.top,
          right: frame.right,
          bottom: frame.bottom,
        },
        keys: boxes["keys"]!,
        board: boxes["board"]!,
        band: boxes["band"]!,
        tray: boxes["tray"]!,
        row: row.getBoundingClientRect(),
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      };
    }, KEYS);
    expect(parts.names).toEqual(
      expect.arrayContaining([
        "band",
        "board",
        "tray",
        "keys",
        ...(height > width ? [] : ["across", "down"]),
      ]),
    );
    // The board has the window's width, or the height the keys leave.
    const { board, band, tray } = parts;
    if (height > width) {
      expect(parts.frame.right - parts.frame.left - board.width).toBeLessThan(
        32 + 15,
      );
      expect(parts.names).not.toContain("across");
      expect(band.top).toBeGreaterThanOrEqual(board.bottom - 0.5);
      expect(tray.top).toBeGreaterThanOrEqual(band.bottom - 0.5);
    } else {
      expect(parts.frame.bottom - parts.frame.top - board.height).toBeLessThan(
        16 + 15,
      );
      expect(band.left).toBeGreaterThan(board.right);
      expect(tray.left).toBeGreaterThan(board.right);
    }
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

const button = (page: Page) => page.locator("header [data-part=keys]");
/** Every size the board has been, from here on. */
const watchBoard = (page: Page) =>
  page.evaluate(() => {
    const seen: number[] = [];
    (window as unknown as { boards: number[] }).boards = seen;
    const look = (): void => {
      const width = Math.round(
        document.querySelector(".board-fit")!.getBoundingClientRect().width,
      );
      if (seen.at(-1) !== width) seen.push(width);
      requestAnimationFrame(look);
    };
    look();
  });
const boards = async (page: Page): Promise<number[]> => {
  await frames(page, 4);
  return page.evaluate(
    () => (window as unknown as { boards: number[] }).boards,
  );
};

test("somebody who taps squares and types letters on a tablet with a keyboard sees the board change size once", async () => {
  const page = await room(1180, 820, TOUCH);
  await watchBoard(page);
  const first = await tapBoard(page);
  // A press of ours leaves the keyboard with the board, so what is typed next is heard there.
  await key(page, "A").tap();
  await expect.poll(() => letterIn(page, first)).toBe("A");
  await expect(page.locator("[data-testid=grid]")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(keys(page)).toBeVisible();
  for (const letter of ["b", "c", "d"]) {
    const cell = await tapBoard(page);
    // A person takes longer than this from a tap to a letter: long enough to see a board that moved.
    await frames(page, 6);
    await page.keyboard.press(letter);
    await expect.poll(() => letterIn(page, cell)).toBe(letter.toUpperCase());
    await expect(keys(page)).toBeHidden();
  }
  const seen = await boards(page);
  expect(seen).toHaveLength(2);
  expect(seen[1]).toBeGreaterThan(seen[0]! + 30);
  expect(await inset(page)).toBe(0);
  await page.context().close();
});

test("the button brings the keys and puts them away, and letters typed do not take the keys somebody asked for", async () => {
  const page = await room(1180, 820, TOUCH);
  const small = await boardOf(page);
  await tapBoard(page);
  await expect(button(page)).toHaveAccessibleName("Hide keys");
  await page.keyboard.press("b");
  await expect(keys(page)).toBeHidden();
  await expect(button(page)).toHaveAccessibleName("Show keys");

  await button(page).tap();
  await expect(keys(page)).toBeVisible();
  await expect.poll(() => boardOf(page)).toEqual(small);
  // The board still hears the keyboard.
  await expect(page.locator("[data-testid=grid]")).toBeFocused();
  const cell = await tapBoard(page);
  await page.keyboard.press("c");
  await expect.poll(() => letterIn(page, cell)).toBe("C");
  await expect(keys(page)).toBeVisible();

  await button(page).tap();
  await expect(keys(page)).toBeHidden();
  await tapBoard(page);
  await expect(keys(page)).toBeHidden();
  // Another room starts as every room does.
  await open(page);
  await expect(keys(page)).toBeVisible();
  await page.context().close();
});

test("held up, one button in the band opens every clue, and a clue pressed there is the one on the board", async () => {
  const page = await room(820, 1180, TOUCH);
  const board = await boardOf(page);
  await page
    .locator(".solve-frame [data-part=clue-sheet]")
    .filter({ visible: true })
    .tap();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  const row = sheet.locator("li button:not(.sr-only)").nth(4);
  const clue = (await row.locator("span").last().innerText()).trim();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/keys-820x1180-clues.png` });
  await row.tap();
  await expect(sheet).toBeHidden();
  await expect(
    page.locator(".band-prose").filter({ visible: true }),
  ).toContainText(clue);
  expect(await boardOf(page)).toEqual(board);
  await page.context().close();
});

test("over the keys a side somebody chose is kept, and a choice that waits is there again once they are away", async () => {
  const page = await room(1180, 820, TOUCH, async (page) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "crossy:solve-layout",
        '{"wide":{"place":"left"},"upright":{"place":"right","board":0.7}}',
      ),
    );
  });
  const place = () => page.locator(".solve-frame").getAttribute("data-framed");
  expect(await place()).toBe("left");
  const board = await boardOf(page);
  expect((await boxOf(page, "[data-place=across]"))[0]).toBeLessThan(board[0]);
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect.poll(place).toBe("right");
  const [, , width] = await atRest(page, () => boardOf(page));
  await button(page).tap();
  await expect(keys(page)).toBeHidden();
  await expect
    .poll(async () => (await boardOf(page))[2])
    .toBeLessThan(width - 50);
  await page.context().close();
});

test("a laptop with a touchscreen has no keys after a touch, but has their button, and nothing in the bar moves for it", async () => {
  const page = await room(1440, 900, { hasTouch: true }, async (page) => {
    // A laptop's main pointer is its trackpad. A browser given a touchscreen here says it is the finger.
    await page.addInitScript(() => {
      const ask = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        ask(query === "(pointer: coarse)" ? "not all" : query);
    });
  });
  const bar = () =>
    page
      .locator("header [data-part]:not([data-part=keys])")
      .evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return [el.getAttribute("data-part"), r.x, r.width];
        }),
      );
  const before = await bar();
  await expect(keys(page)).toBeHidden();
  await page.locator("[data-part=clues] li button:not(.sr-only)").nth(3).tap();
  await expect(button(page)).toHaveCount(0);
  await tapBoard(page);
  await expect(button(page)).toBeVisible();
  await expect(keys(page)).toBeHidden();
  expect(await bar()).toEqual(before);
  await button(page).tap();
  await expect(keys(page)).toBeVisible();
  await page.context().close();
});

test("the button takes a 44 point finger, and takes none of its neighbours' room", async () => {
  const page = await room(1180, 820, TOUCH);
  const reach = await button(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const mid = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    const on = (x: number, y: number): boolean =>
      el.contains(document.elementFromPoint(x, y));
    const go = (dx: number, dy: number): number => {
      let far = 0;
      while (on(mid.x + dx * (far + 0.5), mid.y + dy * (far + 0.5))) far += 0.5;
      return far;
    };
    // Every other control in the bar is its own to its edges.
    const taken = Array.from(
      document.querySelectorAll<HTMLElement>("header button"),
    ).filter((other) => {
      const o = other.getBoundingClientRect();
      const y = o.y + o.height / 2;
      return (
        other !== el &&
        o.width > 0 &&
        (on(o.left + 0.5, y) || on(o.right - 0.5, y))
      );
    });
    return {
      width: go(-1, 0) + go(1, 0),
      height: go(0, -1) + go(0, 1),
      taken: taken.length,
    };
  });
  expect(reach.width).toBeGreaterThanOrEqual(43);
  expect(reach.height).toBeGreaterThanOrEqual(43);
  expect(reach.taken).toBe(0);
  await page.context().close();
});

test("a desk with a mouse has neither the keys nor their button", async () => {
  const page = await room(1440, 900);
  const board = await boardOf(page);
  await expect(keys(page)).toBeHidden();
  const { x, y, cell } = await emptySquare(page);
  await page.mouse.click(x, y);
  await page.keyboard.press("a");
  await expect.poll(() => letterIn(page, cell)).toBe("A");
  await expect(button(page)).toHaveCount(0);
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
  await expect(button(page)).toHaveCount(0);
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
  await expect(button(page)).toHaveCount(0);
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
  await expect(button(page)).toHaveCount(0);
  await expect
    .poll(async () => (await boardOf(page))[2])
    .toBeGreaterThan(small[2] + 30);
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
