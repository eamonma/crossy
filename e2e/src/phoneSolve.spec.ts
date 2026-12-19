// The solve screen on a phone held upright, 320 to 430 px wide, with and without the browser's
// bars. The board is as large as the room between the room's chrome allows: the stage's width, or
// its height where the phone is short, a 15 by 15 and a 5 by 5 alike, square-celled, and never
// panning sideways. Its squares stop at a 15 px floor; a board that would go smaller pans in its
// stage, which follows the square you are on. The keys fill the width, every one with a hit area
// at least 44 px tall and no dead gap between them, the bottom row above the page's foot. Nothing
// on the screen overlaps, and pressing keys moves nothing. A desk keeps the board it had.
//
// No backend: the built client served as static files, the game view answered here and the
// session socket played from this file, as roomLayout.spec.ts does. Stills of every phone and
// both themes land in PHONE_SHOTS (or test-results).

import { chromium, devices, expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await chromium.launch();
});

test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

const SHOTS = process.env["PHONE_SHOTS"] ?? "test-results";
const ROOM = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f";
const API = "http://session.crossy.test/api";
const WS = "ws://session.crossy.test/ws";
const SELF = "u-self";
const MATE = "u-mate";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

// Two shapes: a themeless 15 by 15 (symmetric, every word three or more) and a mini.
const GRIDS = {
  "15 by 15": [
    "....#....#.....",
    "....#....#.....",
    "....#....#.....",
    ".......#...#...",
    "###...#....####",
    "......#....#...",
    "...#.....#.....",
    "....#.....#....",
    ".....#.....#...",
    "...#....#......",
    "####....#...###",
    "...#...#.......",
    ".....#....#....",
    ".....#....#....",
    ".....#....#....",
  ],
  "5 by 5": ["#....", ".....", ".....", ".....", "....#"],
} as const;
type Size = keyof typeof GRIDS;

const CLUES = [
  "Opposite of west",
  "Bread for a Reuben",
  "Lamp's place, perhaps",
  "Composer of the Goldberg Variations",
  "It may be drawn at a beach",
  "Night before a holiday",
  "Short-lived craze",
  "Unit of resistance",
];

interface Word {
  number: number;
  text: string;
  cellIndices: number[];
}

/** The puzzle a pattern spells: words are runs of two or more open squares, numbered in reading
 * order the way a printed grid is. */
function puzzleOf(size: Size) {
  const rows = GRIDS[size];
  const cols = rows[0]!.length;
  const open = (r: number, c: number) =>
    r >= 0 && r < rows.length && c >= 0 && c < cols && rows[r]![c] === ".";
  const blocks: number[] = [];
  const across: Word[] = [];
  const down: Word[] = [];
  let number = 0;
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < cols; c++) {
      if (!open(r, c)) {
        blocks.push(r * cols + c);
        continue;
      }
      const runAcross = !open(r, c - 1) && open(r, c + 1);
      const runDown = !open(r - 1, c) && open(r + 1, c);
      if (!runAcross && !runDown) continue;
      number += 1;
      const word = (dr: number, dc: number): number[] => {
        const cells: number[] = [];
        for (let k = 0; open(r + dr * k, c + dc * k); k++)
          cells.push((r + dr * k) * cols + c + dc * k);
        return cells;
      };
      if (runAcross)
        across.push({
          number,
          text: CLUES[number % CLUES.length]!,
          cellIndices: word(0, 1),
        });
      if (runDown)
        down.push({
          number,
          text: CLUES[(number + 3) % CLUES.length]!,
          cellIndices: word(1, 0),
        });
    }
  }
  return { rows: rows.length, cols, blocks, clues: { across, down } };
}

const b64url = (x: unknown): string =>
  Buffer.from(JSON.stringify(x)).toString("base64url");
const TOKEN = `${b64url({ alg: "ES256", typ: "JWT" })}.${b64url({
  sub: SELF,
  role: "authenticated",
  is_anonymous: false,
  exp: 4102444800,
})}.sig`;

/** A room part-solved by a teammate, ongoing, its clock frozen at two minutes. */
async function openRoom(
  size: Size,
  options: BrowserContextOptions,
): Promise<Page> {
  const puzzle = puzzleOf(size);
  const cells = puzzle.rows * puzzle.cols;
  const blocks = new Set(puzzle.blocks);
  const context = await browser.newContext({ ...PINNED, ...options });
  const page = await context.newPage();
  const now = Date.UTC(2026, 11, 16, 12);
  await page.clock.setFixedTime(now);
  await page.route(`${API}/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: CORS });
    const leaf = new URL(request.url()).pathname.replace(
      `/api/games/${ROOM}`,
      "",
    );
    if (leaf === "")
      return route.fulfill({
        status: 200,
        headers: CORS,
        contentType: "application/json",
        body: JSON.stringify({
          puzzle,
          members: [
            {
              userId: SELF,
              role: "host",
              joinedAt: "2026-12-16T11:00:00.000Z",
            },
            {
              userId: MATE,
              role: "solver",
              joinedAt: "2026-12-16T11:00:05.000Z",
            },
          ],
          session: { ws: WS },
          name: "Tuesday",
          inviteCode: "ABCD-EFGH",
        }),
      });
    return route.fulfill({
      status: 404,
      headers: CORS,
      contentType: "application/json",
      body: JSON.stringify({ error: "NOT_FOUND", message: "none" }),
    });
  });
  // The teammate has filled about a third of the open squares; their cursor is on the last one.
  const LETTERS = "STONEAREALIBRETTO";
  const filledBy = (i: number) => !blocks.has(i) && (i * 7) % 3 === 0;
  await page.routeWebSocket(WS, (ws) => {
    ws.onMessage((message) => {
      const parsed = JSON.parse(String(message)) as { type?: string };
      if (parsed.type !== "hello") return;
      ws.send(
        JSON.stringify({
          type: "welcome",
          protocolVersion: 1,
          self: { userId: SELF, role: "host" },
          board: {
            seq: 40,
            status: "ongoing",
            firstFillAt: new Date(now - 2 * 60_000).toISOString(),
            completedAt: null,
            abandonedAt: null,
            cells: Array.from({ length: cells }, (_, i) =>
              filledBy(i)
                ? { v: LETTERS[i % LETTERS.length], by: MATE }
                : { v: null, by: null },
            ),
            checkedWrongCells: [],
            checkCount: 0,
            checkVote: null,
            participants: [
              {
                userId: SELF,
                displayName: "Ada",
                avatarUrl: null,
                color: "#3e63dd",
                role: "host",
                connected: true,
              },
              {
                userId: MATE,
                displayName: "Grace",
                avatarUrl: null,
                color: "#e5484d",
                role: "solver",
                connected: true,
              },
            ],
            cursors: [{ userId: MATE, cell: cells - 2, direction: "across" }],
            recentCommandIds: [],
            stats: null,
          },
        }),
      );
    });
  });
  await page.goto(
    `${web.url}/game/${ROOM}?api=${encodeURIComponent(API)}` +
      `&token=${encodeURIComponent(TOKEN)}`,
  );
  await expect(page.locator(".board-fit svg").first()).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & { __crossy?: { store: { sync: string } } })
            .__crossy?.store.sync,
      ),
    )
    .toBe("live");
  await settle(page);
  return page;
}

const phone = (
  name: string,
  viewport: { width: number; height: number },
): [string, BrowserContextOptions] => [
  name,
  {
    viewport,
    screen: viewport,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
];

// Phones held upright. The heights are the page's own, inside the browser's bars where they show.
const PHONES: [string, BrowserContextOptions][] = [
  phone("320 by 568 (no bars)", { width: 320, height: 568 }),
  phone("320 by 454 (Safari's bars)", { width: 320, height: 454 }),
  phone("360 by 640", { width: 360, height: 640 }),
  [
    "iPhone 13 (Safari's bars)",
    { ...devices["iPhone 13"], deviceScaleFactor: 2 },
  ],
  phone("390 by 844 (no bars)", { width: 390, height: 844 }),
  ["Pixel 7", { ...devices["Pixel 7"], deviceScaleFactor: 2 }],
  phone("430 by 739 (Safari's bars)", { width: 430, height: 739 }),
];

const KEYS = '[aria-label="On-screen keyboard"]';
const TRAY = '[aria-label="Send a reaction"]';

/** The solve screen's standing parts, measured. */
const partsOf = (page: Page) =>
  page.evaluate((keys) => {
    // The first drawn match: the clue band has a desk form, hidden on a phone.
    const box = (sel: string) => {
      const el = Array.from(document.querySelectorAll(sel)).find(
        (e) => e.getBoundingClientRect().height > 0,
      );
      if (el === undefined) return null;
      const r = el.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      };
    };
    const stage = document.querySelector<HTMLElement>(".board-stage")!;
    const pad = parseFloat(getComputedStyle(stage).paddingLeft);
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      pageWidth: document.documentElement.scrollWidth,
      stageScrollWidth: stage.scrollWidth,
      stageClientWidth: stage.clientWidth,
      stageScrollHeight: stage.scrollHeight,
      stageClientHeight: stage.clientHeight,
      stageContentWidth: stage.clientWidth - 2 * pad,
      header: box("header"),
      band: box("[data-part=clue-band]"),
      stage: box(".board-stage"),
      board: box(".board-fit"),
      keys: box(keys),
    };
  }, KEYS);

for (const [label, options] of PHONES) {
  for (const size of Object.keys(GRIDS) as Size[]) {
    test(`on ${label}, a ${size} board fills the room it has and nothing overlaps`, async () => {
      const page = await openRoom(size, options);
      const p = await partsOf(page);
      const puzzle = puzzleOf(size);
      const board = p.board!;
      // Square-celled, inside the phone, never under the 15 px floor.
      expect(
        Math.abs(board.height - (board.width * puzzle.rows) / puzzle.cols),
      ).toBeLessThan(1);
      expect(board.left).toBeGreaterThanOrEqual(0);
      expect(board.right).toBeLessThanOrEqual(p.vw);
      const floor = puzzle.cols * 15;
      expect(board.width).toBeGreaterThanOrEqual(floor - 0.5);
      const floored = board.width < floor + 0.5;
      // Nothing scrolls sideways: not the page, and not the stage unless the floor holds it.
      expect(p.pageWidth, "the page's width").toBeLessThanOrEqual(p.vw);
      if (!floored)
        expect(
          p.stageScrollWidth,
          "the stage scrolls sideways",
        ).toBeLessThanOrEqual(p.stageClientWidth);
      // As large as it may be: it spans the stage's width, or it and the tray's row fill the
      // stage's height to the pixel, or it stands at the floor and pans.
      const widthBound = board.width >= p.stageContentWidth - 0.5;
      const heightBound =
        p.stageScrollHeight <= p.stageClientHeight + 1 &&
        p.stageScrollHeight >= p.stageClientHeight - 1.5;
      expect(
        { widthBound, heightBound, floored },
        `a ${Math.round(board.width)} px board in a ${p.stageContentWidth} by ${p.stageClientHeight} px stage`,
      ).not.toEqual({ widthBound: false, heightBound: false, floored: false });
      // Above the floor, the board and the tray's row fit the stage whole: nothing is clipped.
      if (!floored)
        expect(p.stageScrollHeight, "the stage scrolls").toBeLessThanOrEqual(
          p.stageClientHeight + 1,
        );
      // Toolbar, clue bar, stage and keys stack without overlapping, all inside the page.
      const [header, band, stage, keys] = [
        p.header!,
        p.band!,
        p.stage!,
        p.keys!,
      ];
      expect(header.bottom).toBeLessThanOrEqual(band.top + 0.5);
      expect(band.bottom).toBeLessThanOrEqual(stage.top + 0.5);
      expect(stage.bottom).toBeLessThanOrEqual(keys.top + 0.5);
      expect(keys.bottom).toBeLessThanOrEqual(p.vh + 0.5);
      await page.screenshot({
        path: `${SHOTS}/fit-${p.vw}x${p.vh}-${puzzle.cols}.png`,
      });
      await page.context().close();
    });
  }

  for (const size of Object.keys(GRIDS) as Size[]) {
    // As on iOS: a phone's spare height goes over the board, so the board and its tray sit on the
    // keys, near the thumbs, instead of leaving a gap above the keys.
    test(`on ${label}, a ${size} board's spare height stands above it, so the board and the tray sit on the keys`, async () => {
      const page = await openRoom(size, options);
      const seen = await page.evaluate(() => {
        const stage = document.querySelector<HTMLElement>(".board-stage")!;
        const s = getComputedStyle(stage);
        const box = stage.getBoundingClientRect();
        const board = document
          .querySelector(".board-fit")!
          .getBoundingClientRect();
        const tray = stage.lastElementChild!.getBoundingClientRect();
        // Read in the stage's content, so a board that pans reads from its top.
        const top = box.top + parseFloat(s.paddingTop) - stage.scrollTop;
        return {
          over: board.top - top,
          under: box.bottom - parseFloat(s.paddingBottom) - tray.bottom,
          scrolls: stage.scrollHeight > stage.clientHeight + 1,
        };
      });
      expect(seen.over, "room over the board").toBeGreaterThanOrEqual(-0.5);
      // A board that pans has no room to spare over it.
      if (seen.scrolls)
        expect(seen.over, "a panning board's lift").toBeLessThan(0.5);
      // A board that pans fills its stage and has no spare; one that fits leaves none under it.
      if (!seen.scrolls)
        expect(seen.under, "room under the tray").toBeLessThanOrEqual(1.5);
      await page.context().close();
    });
  }

  test(`on ${label}, every key is as wide as a letter allows, 44 px tall to the touch, with no dead gap`, async () => {
    const page = await openRoom("15 by 15", options);
    const keys = await page.locator(`${KEYS} button`).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.getAttribute("aria-label") ?? el.textContent ?? "",
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
          width: r.width,
          height: r.height,
        };
      }),
    );
    const vw = await page.evaluate(() => window.innerWidth);
    const vh = await page.evaluate(() => window.innerHeight);
    expect(keys).toHaveLength(28);
    for (const k of keys) {
      expect(k.height, `${k.name}'s hit area`).toBeGreaterThanOrEqual(44);
      expect(k.left, k.name).toBeGreaterThanOrEqual(0);
      expect(k.right, k.name).toBeLessThanOrEqual(vw + 0.5);
      expect(k.bottom, k.name).toBeLessThanOrEqual(vh + 0.5);
    }
    // Every letter's cap is the same width, row to row, as on a phone's own keyboard: the width
    // of the top row's ten.
    const caps = await page.locator(`${KEYS} [data-cap]`).evaluateAll((els) =>
      els.map((el) => ({
        letter: el.textContent ?? "",
        width: el.getBoundingClientRect().width,
      })),
    );
    const letters = caps.filter((c) => /^[A-Z]$/.test(c.letter));
    expect(letters).toHaveLength(26);
    const widths = letters.map((c) => c.width);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
    // Ten caps and their gaps fill the width, short of a small margin.
    expect(widths[0]! * 10).toBeGreaterThanOrEqual(vw - 80);
    // A touch between two caps, or between two rows, lands on a key, never on the tray behind.
    const dead = await page.evaluate((sel) => {
      const keyAt = (x: number, y: number) =>
        document.elementFromPoint(x, y)?.closest(`${sel} button`) ?? null;
      const cap = (letter: string) =>
        Array.from(document.querySelectorAll(`${sel} [data-cap]`))
          .find((el) => el.textContent === letter)!
          .getBoundingClientRect();
      const misses: string[] = [];
      for (const [a, b] of [
        ["Q", "W"],
        ["G", "H"],
        ["B", "N"],
      ] as const) {
        const ra = cap(a);
        const rb = cap(b);
        const x = (ra.right + rb.left) / 2;
        const y = ra.top + ra.height / 2;
        if (keyAt(x, y) === null) misses.push(`between ${a} and ${b}`);
      }
      for (const [a, b] of [
        ["T", "G"],
        ["H", "B"],
      ] as const) {
        const ra = cap(a);
        const rb = cap(b);
        const y = (ra.bottom + rb.top) / 2;
        if (keyAt(ra.left + ra.width / 2, y) === null)
          misses.push(`between ${a} and ${b}`);
      }
      return misses;
    }, KEYS);
    expect(dead).toEqual([]);
    await page.context().close();
  });

  test(`on ${label}, the square you are on stays in view as you move`, async () => {
    const page = await openRoom("15 by 15", options);
    const previous = page.getByRole("button", { name: "Previous clue" });
    for (let step = 0; step < 8; step++) {
      await previous.tap();
      await settle(page);
      const seen = await page.evaluate(() => {
        const stage = document
          .querySelector(".board-stage")!
          .getBoundingClientRect();
        const cell = document
          .querySelector('.board rect[fill="var(--cell-current)"]')!
          .getBoundingClientRect();
        return (
          cell.top >= stage.top - 0.5 &&
          cell.bottom <= stage.bottom + 0.5 &&
          cell.left >= stage.left - 0.5 &&
          cell.right <= stage.right + 0.5
        );
      });
      expect(seen, `step ${step + 1}: the current square is in view`).toBe(
        true,
      );
    }
    await page.context().close();
  });

  test(`on ${label}, pressing keys moves nothing and every control takes a 44 px touch`, async () => {
    const page = await openRoom("15 by 15", options);
    const before = await partsOf(page);
    const key = (name: string) =>
      page.locator(KEYS).getByRole("button", { name, exact: true });
    for (const k of ["C", "A", "T", "Delete", "S"]) await key(k).tap();
    await settle(page);
    const after = await partsOf(page);
    for (const part of ["header", "band", "stage", "keys"] as const)
      expect(after[part], part).toEqual(before[part]);
    // Every standing control's tap box is 44 px tall: from its middle, a touch reaches it 44 px
    // of the way up and down, or as far as the page's edge.
    const short = await page.evaluate((sel) => {
      const scope = [
        "header button",
        "[data-part=clue-band] button",
        `${sel} button`,
        ".board-stage button",
      ];
      const out: string[] = [];
      const stage = document
        .querySelector(".board-stage")!
        .getBoundingClientRect();
      for (const el of Array.from(
        document.querySelectorAll<HTMLElement>(scope.join(", ")),
      )) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        // A control the stage has scrolled out of view is not standing: skip it.
        if (
          el.closest(".board-stage") !== null &&
          (r.top < stage.top || r.bottom > stage.bottom)
        )
          continue;
        const x = r.left + r.width / 2;
        const reaches = (y: number) => {
          const hit = document.elementFromPoint(x, y);
          return hit !== null && (hit === el || el.contains(hit));
        };
        let top = r.top + r.height / 2;
        while (top > 0.5 && reaches(top - 0.5)) top -= 0.5;
        let bottom = r.top + r.height / 2;
        while (bottom < window.innerHeight - 0.5 && reaches(bottom + 0.5))
          bottom += 0.5;
        const atEdge = top <= 0.5 || bottom >= window.innerHeight - 0.5;
        if (!atEdge && bottom - top < 43.5)
          out.push(
            `${el.getAttribute("aria-label") ?? el.textContent}: ${bottom - top} px to the touch`,
          );
      }
      return out;
    }, KEYS);
    expect(short).toEqual([]);
    await page.context().close();
  });
}

test("on a desk, the board keeps its size and the keys stay hidden", async () => {
  const page = await openRoom("15 by 15", {
    viewport: { width: 1440, height: 900 },
  });
  const p = await partsOf(page);
  await page.screenshot({ path: `${SHOTS}/desk-15-light.png` });
  await expect(page.locator(KEYS)).toBeHidden();
  // A desk has a keyboard, so the tray teaches its shortcuts.
  await expect(page.locator(`${TRAY} kbd`)).toHaveCount(3);
  for (const kbd of await page.locator(`${TRAY} kbd`).all())
    await expect(kbd).toBeVisible();
  // The 15 by 15 at 1440 by 900 has the rect it had before phones changed.
  const rect = [p.board!.left, p.board!.top, p.board!.width, p.board!.height];
  rect.forEach((v, i) => expect(v).toBeCloseTo(DESK_BOARD[i]!, 1));
  await page.context().close();
});

// A phone has no keyboard to press the tray's shortcuts, so their keycaps stay out of its way.
test("on a phone, the tray shows no keycaps", async () => {
  const page = await openRoom(
    "15 by 15",
    phone("390", { width: 390, height: 844 })[1],
  );
  await expect(page.locator(`${TRAY} kbd`)).toHaveCount(3);
  for (const kbd of await page.locator(`${TRAY} kbd`).all())
    await expect(kbd).toBeHidden();
  await page.context().close();
});

// The page runs to the screen's edges (viewport-fit=cover), so the room keeps itself out of the
// notch and the rounded corners, and its keys out of the home indicator, by the safe area's
// insets as iOS reports them: 47 px each side and 21 under on its side, 34 under upright.
const INSETS = {
  side: { top: 0, left: 47, right: 47, bottom: 21 },
  upright: { top: 0, left: 0, right: 0, bottom: 34 },
} as const;

async function withInsets(
  page: Page,
  insets: (typeof INSETS)[keyof typeof INSETS],
) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { ...insets },
  });
  await settle(page);
}

for (const [pose, viewport] of [
  ["on its side", { width: 844, height: 390 }],
  ["upright", { width: 390, height: 844 }],
] as const) {
  test(`a phone ${pose} keeps the room inside the safe area`, async () => {
    const insets = pose === "upright" ? INSETS.upright : INSETS.side;
    const page = await openRoom("15 by 15", {
      ...phone(pose, viewport)[1],
    });
    await withInsets(page, insets);
    const env = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.cssText =
        "position:fixed;padding-left:env(safe-area-inset-left);padding-bottom:env(safe-area-inset-bottom)";
      document.body.append(probe);
      const s = getComputedStyle(probe);
      const out = [parseFloat(s.paddingLeft), parseFloat(s.paddingBottom)];
      probe.remove();
      return out;
    });
    // The insets read through to the page: that is what viewport-fit=cover buys.
    expect(env).toEqual([insets.left, insets.bottom]);
    const boxes = await page.evaluate(
      ([keys]) => {
        const out: {
          name: string;
          left: number;
          right: number;
          bottom: number;
        }[] = [];
        const sel = [
          "header button",
          "[data-part=clue-band] button",
          ".board-fit",
          `${keys} [data-cap]`,
          "[data-part=clues] li",
          '[aria-label="Send a reaction"] button',
        ];
        for (const el of Array.from(
          document.querySelectorAll(sel.join(", ")),
        )) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.bottom <= 0 || r.top >= window.innerHeight) continue;
          // A clue row scrolled out of its list is not standing.
          const list = el.closest("[data-part=clues] ul, [data-part=clues] ol");
          if (list !== null) {
            const l = list.getBoundingClientRect();
            if (r.top < l.top || r.bottom > l.bottom) continue;
          }
          out.push({
            name:
              el.getAttribute("aria-label") ??
              el.textContent?.slice(0, 20) ??
              el.className,
            left: r.left,
            right: r.right,
            bottom: r.bottom,
          });
        }
        return out;
      },
      [KEYS] as const,
    );
    expect(boxes.length).toBeGreaterThan(10);
    for (const b of boxes) {
      expect(b.left, `${b.name} clears the left inset`).toBeGreaterThanOrEqual(
        insets.left - 0.5,
      );
      expect(b.right, `${b.name} clears the right inset`).toBeLessThanOrEqual(
        viewport.width - insets.right + 0.5,
      );
      // Upright, the keys stand over the home indicator. On its side a desk's panel stands
      // there, its lists scrolling under it as the platform allows.
      if (pose === "upright")
        expect(
          b.bottom,
          `${b.name} clears the home indicator`,
        ).toBeLessThanOrEqual(viewport.height - insets.bottom + 0.5);
    }
    await page.context().close();
  });
}

/** The 15 by 15's rect at 1440 by 900, measured on main before this change. */
const DESK_BOARD = [81, 97.8, 723.42, 723.42];

// Stills for review: three phones, both grids, both themes, the keys up.
for (const width of [320, 390, 430]) {
  for (const size of Object.keys(GRIDS) as Size[]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`still: ${width} px, ${size}, ${scheme}`, async () => {
        const height = width === 320 ? 568 : width === 390 ? 664 : 739;
        const page = await openRoom(size, {
          ...phone(`${width}`, { width, height })[1],
          colorScheme: scheme,
        });
        const tag = size === "15 by 15" ? "15" : "5";
        await page.screenshot({
          path: `${SHOTS}/${width}-${tag}-${scheme}.png`,
        });
        await page.context().close();
      });
    }
  }
}

// And the clue list over the keys at the narrowest phone, and a short one panned to its foot.
test("still: 320 px, the clue list open", async () => {
  const page = await openRoom(
    "15 by 15",
    phone("320", { width: 320, height: 568 })[1],
  );
  await page.getByRole("button", { name: "Show all clues" }).tap();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/320-15-sheet.png` });
  await page.context().close();
});

test("still: 320 by 454, panned to the last row", async () => {
  const page = await openRoom(
    "15 by 15",
    phone("320", { width: 320, height: 454 })[1],
  );
  await page.getByRole("button", { name: "Previous clue" }).tap();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/320x454-15-panned.png` });
  await page.context().close();
});
