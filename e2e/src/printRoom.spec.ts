// A room on paper, read back from the PDF that Chromium prints (pdf.ts): every clue once and whole, on A4
// and on Letter, whatever the screen shows and whichever way Print was asked for, and nothing on the page
// that is not the puzzle, though the board on the screen is full of letters. And the options before the
// browser's own print window, as somebody with a keyboard, a pointer or a phone has them.
//
// No backend. CROSSY_STILLS=<dir> also writes each PDF there, and a still of the options.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { readPdf } from "./pdf";
import type { PdfPage } from "./pdf";
import { beenBefore, live } from "./room";
import { PINNED, settle } from "./settle";

const API = "http://127.0.0.1:9/api";
const WS = "ws://127.0.0.1:9/ws";
const ROOM = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f";
const SELF = "11111111-1111-4111-8111-111111111111";
const HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};
const SIZES: Record<"phone" | "desk", BrowserContextOptions> = {
  phone: {
    viewport: { width: 440, height: 956 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  desk: { viewport: { width: 1440, height: 900 } },
};
const PAPERS = { A4: [595, 842], Letter: [612, 792] } as const;
type PaperName = keyof typeof PAPERS;
const stills = process.env["CROSSY_STILLS"];

/* ---- Made-up puzzles ---- */

interface Clue {
  readonly number: number;
  readonly text: string;
  readonly cellIndices: readonly number[];
  readonly runs?: readonly object[];
}
interface Puzzle {
  readonly rows: number;
  readonly cols: number;
  readonly blocks: readonly number[];
  readonly circles?: readonly number[];
  readonly shadedCircles?: readonly number[];
  readonly copyright?: string;
  readonly clues: { readonly across: Clue[]; readonly down: Clue[] };
}
const FIFTEEN = [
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
];
const FIVE = ["#....", ".....", ".....", ".....", "....#"];
const TWENTY_ONE = [
  "...#...#...##....#...",
  ".......#...##....#...",
  "...........#.........",
  "###.................#",
  "......#...#...##.....",
  "...#....###.....##...",
  ".....#....###...#....",
  "###.......#..........",
  "#.....#...#....#...##",
  "...#.............#...",
  "...#...##...##...#...",
  "...#.............#...",
  "##...#....#...#.....#",
  "..........#.......###",
  "....#...###....#.....",
  "...##.....###....#...",
  ".....##...#...#......",
  "#.................###",
  ".........#...........",
  "...#....##...#.......",
  "...#....##...#...#...",
];
const PHRASES = [
  "Bread for a Reuben",
  "Lamp's place, perhaps",
  "Composer of the Goldberg Variations",
  "It may be drawn at a beach",
  "Night before a holiday",
  "Short-lived craze",
  "Unit of resistance",
  "What a lighthouse keeper keeps, and a night owl might",
];
function puzzleOf(
  mask: readonly string[],
  say: (label: string, n: number) => string = (label, n) =>
    `${PHRASES[n % PHRASES.length]} ${label}`,
): Puzzle {
  const rows = mask.length;
  const cols = mask[0]!.length;
  const open = (r: number, c: number): boolean => mask[r]?.[c] === ".";
  const blocks: number[] = [];
  const across: Clue[] = [];
  const down: Clue[] = [];
  let number = 0;
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      if (!open(r, c)) {
        blocks.push(r * cols + c);
        continue;
      }
      const starts = (
        [
          [across, 0, 1, "a"],
          [down, 1, 0, "d"],
        ] as const
      ).filter(([, dr, dc]) => !open(r - dr, c - dc) && open(r + dr, c + dc));
      if (starts.length > 0) number += 1;
      for (const [list, dr, dc, letter] of starts) {
        const cellIndices: number[] = [];
        for (let k = 0; open(r + dr * k, c + dc * k); k += 1)
          cellIndices.push((r + dr * k) * cols + c + dc * k);
        list.push({
          number,
          text: say(`[${number}${letter}]`, across.length * 3 + down.length),
          cellIndices,
        });
      }
    }
  return { rows, cols, blocks, clues: { across, down } };
}
const cluesOf = ({ clues }: Puzzle): Clue[] => [...clues.across, ...clues.down];

const PUZZLES: Record<
  string,
  { readonly puzzle: Puzzle; readonly sheets: number | null }
> = {
  "15-by-15": {
    puzzle: {
      ...puzzleOf(FIFTEEN),
      circles: [0, 16, 32],
      shadedCircles: [48, 49, 50, 32],
      copyright: "© 2026 Ada Vale",
    },
    sheets: 1,
  },
  "a-mini": { puzzle: puzzleOf(FIVE), sheets: 1 },
  "21-by-21": { puzzle: puzzleOf(TWENTY_ONE), sheets: 2 },
  "very-long-clues": {
    puzzle: puzzleOf(FIFTEEN, (label, n) =>
      `${PHRASES.join("; ")}; ${PHRASES[n % 8]} ${label}`.repeat(
        n % 9 === 0 ? 3 : 1,
      ),
    ),
    sheets: null,
  },
  "other-scripts": {
    puzzle: puzzleOf(
      FIFTEEN,
      (label, n) =>
        [
          "Кто живёт под водой",
          "夜に鳴く鳥の名前",
          "عاصمة فرنسا القديمة",
          "Où l’on dîne à Besançon",
          "Αρχαίο νόμισμα",
        ][n % 5]! + label,
    ),
    sheets: 1,
  },
};

/* ---- The room ---- */

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
  if (stills) mkdirSync(stills, { recursive: true });
});
test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

const MADE_HERE = { kind: "crossy", publisher: null, addedByYou: false };
async function room(
  puzzle: Puzzle,
  {
    size = "desk",
    puzzleFrom = MADE_HERE,
    locale = "en-US",
    dark = false,
    title = "Small Hours",
  }: {
    size?: keyof typeof SIZES;
    /** Null is a server that does not say. */
    puzzleFrom?: object | null;
    locale?: string;
    dark?: boolean;
    title?: string;
  } = {},
): Promise<Page> {
  const context = await browser.newContext({
    ...PINNED,
    ...SIZES[size],
    locale,
    colorScheme: dark ? "dark" : "light",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const b64 = (x: unknown) =>
    Buffer.from(JSON.stringify(x)).toString("base64url");
  const token = `${b64({ alg: "ES256" })}.${b64({ sub: SELF, exp: 4102444800 })}.sig`;
  const who = {
    userId: SELF,
    role: "host",
    joinedAt: "2026-12-16T11:00:00.000Z",
  };
  await page.route(`${API}/**`, (route) =>
    new URL(route.request().url()).pathname === `/api/games/${ROOM}`
      ? route.fulfill({
          headers: HEADERS,
          json: {
            puzzle,
            members: [who],
            session: { ws: WS },
            name: "Tuesday",
            inviteCode: "ABCDEFGH",
            puzzleTitle: title,
            puzzleAuthor: "Ada Vale",
            ...(puzzleFrom !== null && { puzzleFrom }),
          },
        })
      : route.fulfill({ status: 404, headers: HEADERS, json: {} }),
  );
  await page.routeWebSocket(WS, (ws) => {
    ws.onMessage((message) => {
      if ((JSON.parse(String(message)) as { type: string }).type !== "hello")
        return;
      ws.send(
        JSON.stringify({
          type: "welcome",
          protocolVersion: 1,
          self: { userId: SELF, role: "host" },
          board: {
            seq: 40,
            status: "ongoing",
            firstFillAt: "2026-12-16T11:00:00.000Z",
            completedAt: null,
            abandonedAt: null,
            // Every square but one has a letter, so the page would show one if it could.
            cells: Array.from(
              { length: puzzle.rows * puzzle.cols },
              (_, cell) =>
                puzzle.blocks.includes(cell) || cell === 7
                  ? { v: null, by: null }
                  : { v: "Q", by: SELF },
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
            ],
            cursors: [],
            recentCommandIds: [],
            stats: null,
          },
        }),
      );
    });
  });
  await beenBefore(page, ROOM);
  await page.goto(
    `${web.url}/game/${ROOM}?api=${encodeURIComponent(API)}&token=${encodeURIComponent(token)}`,
  );
  await live(page);
  await settle(page);
  return page;
}

/** What the browser's own Print command makes, on a paper. */
async function print(
  page: Page,
  paper: PaperName,
  name: string,
): Promise<PdfPage[]> {
  const pdf = await page.pdf({
    format: paper,
    ...(stills && { path: `${stills}/${name}-${paper.toLowerCase()}.pdf` }),
  });
  const pages = readPdf(pdf);
  for (const { width, height } of pages) {
    expect(Math.abs(width - PAPERS[paper][0])).toBeLessThan(1.5);
    expect(Math.abs(height - PAPERS[paper][1])).toBeLessThan(1.5);
  }
  return pages;
}
const bare = (text: string): string => text.replace(/\s/g, "");
/** Each clue is whole on one page, and on one alone. */
function holdsEveryClue(pages: readonly PdfPage[], puzzle: Puzzle): void {
  for (const { number, text } of cluesOf(puzzle))
    expect(
      pages.filter((page) => page.text.includes(`${number}${bare(text)}`))
        .length,
      text,
    ).toBe(1);
}
/** Every character of some text, in an order of its own. */
const letters = (text: string): string => [...bare(text)].sort().join("");

/** What is cut, off the page or on the grid, in the browser's own print layout: the pages for both papers. */
async function crowded(page: Page): Promise<string[]> {
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  // The pages are measured where print has them, and both papers at once.
  await page.addStyleTag({
    content:
      "@media screen { .print-root, .print-paper { display: block !important } }",
  });
  return page.evaluate(() => {
    const found: string[] = [];
    for (const sheet of Array.from(
      document.querySelectorAll(".print-root .pp-sheet"),
    )) {
      const paper = sheet.getBoundingClientRect();
      const grid = sheet.querySelector(".pp-grid")?.getBoundingClientRect();
      for (const column of Array.from(sheet.querySelectorAll(".pp-column"))) {
        const box = column.getBoundingClientRect();
        for (const clue of Array.from(column.children)) {
          const at = clue.getBoundingClientRect();
          const says = clue.textContent ?? "";
          if (at.bottom > box.bottom + 1) found.push(`${says} is cut`);
          if (at.bottom > paper.bottom || clue.scrollWidth > box.width + 1)
            found.push(`${says} is off the page`);
          if (
            grid !== undefined &&
            at.bottom > grid.top &&
            at.top < grid.bottom &&
            at.left < grid.right &&
            at.right > grid.left
          )
            found.push(`${says} is on the grid`);
        }
      }
    }
    return found;
  });
}

/* ---- On paper ---- */

for (const [name, { puzzle, sheets }] of Object.entries(PUZZLES))
  test(`${name}: every clue is on the page once and whole, on both papers`, async () => {
    const page = await room(puzzle);
    for (const paper of ["A4", "Letter"] as const) {
      const pages = await print(page, paper, name);
      if (sheets !== null) expect(pages).toHaveLength(sheets);
      else expect(pages.length).toBeGreaterThan(2);
      // Arabic is copied off a PDF in the shapes it was drawn in, and back to front.
      if (name !== "other-scripts") holdsEveryClue(pages, puzzle);
      else
        for (const { number } of cluesOf(puzzle))
          expect(pages[0]!.text).toContain(`[${number}`);
    }
    await page.context().close();
  });

test("INV-6: nothing is on the page but the puzzle, though the board is full of letters", async () => {
  const { puzzle } = PUZZLES["15-by-15"]!;
  const page = await room(puzzle, { dark: true });
  await expect(page.locator("[data-testid=grid]").first()).toContainText("Q");
  const numbers = new Set(cluesOf(puzzle).map(({ number }) => number));
  const [sheet] = await print(page, "A4", "from-a-dark-room");
  expect(letters(sheet!.text)).toBe(
    letters(
      [
        "Small Hours Ada Vale © 2026 Ada Vale Across Down",
        "Solved by Date Time Open the room in Crossy",
        ...cluesOf(puzzle).map(({ number, text }) => `${number} ${text}`),
        ...numbers,
      ].join(" "),
    ),
  );
  await page.context().close();
});

test("no clue is cut, and none stands on the grid: measured in the browser's own print layout", async () => {
  for (const { puzzle } of Object.values(PUZZLES)) {
    const page = await room(puzzle);
    expect(await crowded(page)).toEqual([]);
    await page.context().close();
  }
});

test("long words: a title, a publisher and a copyright line as long as Crossy keeps them stay on the page, off the clues and off the grid", async () => {
  const words = "In which the lighthouse keeper keeps a very long log ";
  const title = words.repeat(4).slice(0, 200).trim();
  const copyright = `© 2026 ${words.repeat(10)}`.slice(0, 500).trim();
  const puzzle = { ...PUZZLES["15-by-15"]!.puzzle, copyright };
  const page = await room(puzzle, {
    title,
    puzzleFrom: {
      kind: "publisher",
      publisher: words.repeat(4).slice(0, 200).trim(),
      addedByYou: true,
    },
  });
  for (const paper of ["A4", "Letter"] as const) {
    const pages = await print(page, paper, "long-words");
    holdsEveryClue(pages, puzzle);
    expect(pages[0]!.text).toContain(bare(title));
    expect(pages[0]!.text).toContain(bare(copyright));
  }
  expect(await crowded(page)).toEqual([]);
  await page.context().close();
});

test("a clue longer than a sheet goes over the page a line at a time, whole, and every other clue is whole on one", async () => {
  const endless = Array.from({ length: 2_400 }, (_, i) => `word${i}`).join(" ");
  const puzzle = puzzleOf(FIVE, (label, n) =>
    n === 3 ? `${endless} ${label}` : `${PHRASES[n % 8]} ${label}`,
  );
  const page = await room(puzzle);
  for (const paper of ["A4", "Letter"] as const) {
    const pages = await print(page, paper, "an-endless-clue");
    expect(pages.map((one) => one.text).join("")).toContain(bare(endless));
    holdsEveryClue(pages, {
      ...puzzle,
      clues: {
        across: puzzle.clues.across.filter((one) => one.text.length < 200),
        down: puzzle.clues.down.filter((one) => one.text.length < 200),
      },
    });
  }
  await page.context().close();
});

/* ---- The options ---- */

const printed = (page: Page): Promise<{ style: string; sheets: number }[]> =>
  page.evaluate(
    () => (window as unknown as { printed: [] }).printed.splice(0) as never,
  );
/** Stands for the browser's print window: says what would print, and is done. */
const noWindow = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const seen: object[] = [];
    Object.assign(window, { printed: seen });
    window.print = () => {
      window.dispatchEvent(new Event("beforeprint"));
      const tile = document.querySelector(".print-root [data-mark=block]")!;
      seen.push({
        style: tile.hasAttribute("rx") ? "little ink" : "everyday",
        sheets: document.querySelectorAll("[data-paper=a4] > .pp-sheet").length,
      });
      window.dispatchEvent(new Event("afterprint"));
    };
  });
const openOptions = async (page: Page): Promise<void> => {
  await page.locator("[data-part=room-name]").click();
  await page.getByRole("button", { name: "Print puzzle", exact: true }).click();
};

for (const size of ["phone", "desk"] as const)
  test(`the options on a ${size}: the page itself, two styles, and how many sheets, by the keyboard alone`, async () => {
    const page = await room(PUZZLES["15-by-15"]!.puzzle, { size });
    await noWindow(page);
    await openOptions(page);
    const sheet = page.getByRole("dialog", { name: "Print Small Hours" });
    await expect(sheet).toBeVisible();
    const preview = sheet.getByRole("img", {
      name: "Preview of the printed page",
    });
    await expect(preview.locator(".pp-clue")).toHaveCount(
      cluesOf(PUZZLES["15-by-15"]!.puzzle).length,
    );
    // On a phone the options slide up, and the two boxes below are not read in the same frame.
    await settle(page);
    if (stills)
      await page.screenshot({ path: `${stills}/options-${size}.png` });
    // The whole page is seen, and the button is in reach.
    const [box, paper] = await Promise.all([
      preview.boundingBox(),
      preview.locator(".pp-sheet").boundingBox(),
    ]);
    expect(paper!.height).toBeGreaterThan(300);
    expect(paper!.y).toBeGreaterThanOrEqual(box!.y);
    expect(paper!.y + paper!.height).toBeLessThanOrEqual(
      box!.y + box!.height + 0.5,
    );
    const go = sheet.getByRole("button", { name: "Print 1 sheet" });
    await expect(go).toBeInViewport({ ratio: 1 });

    const styles = sheet.getByRole("group", { name: "Page style" });
    await expect(styles.getByRole("radio")).toHaveCount(2);
    await styles.getByRole("radio", { name: /^Everyday/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      styles.getByRole("radio", { name: /^Little ink/ }),
    ).toBeChecked();
    if (stills)
      await page.screenshot({ path: `${stills}/options-${size}-little.png` });
    await page.keyboard.press("Tab");
    await expect(go).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await printed(page)).toEqual([{ style: "little ink", sheets: 1 }]);
    // The options close, and the keyboard is back where they were opened from.
    await expect(sheet).toHaveCount(0);
    await expect(page.locator("[data-part=room-name]")).toBeFocused();

    // The browser's own command skips the options and is the everyday page.
    await page.evaluate(() => window.print());
    expect(await printed(page)).toEqual([{ style: "everyday", sheets: 1 }]);

    // The style is remembered, and Escape leaves without printing.
    await openOptions(page);
    await expect(
      sheet.getByRole("radio", { name: /^Little ink/ }),
    ).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    expect(await printed(page)).toEqual([]);
    await page.context().close();
  });

test("little ink prints from the options, with every clue, and an open sheet cuts no page", async () => {
  const { puzzle } = PUZZLES["21-by-21"]!;
  const page = await room(puzzle, { locale: "en-GB" });
  await openOptions(page);
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByRole("button", { name: "Print 2 sheets" }),
  ).toBeVisible();
  // As the browser prints with the options open. Its window cannot be driven, so the style is put on here.
  holdsEveryClue(await print(page, "A4", "with-the-options-open"), puzzle);
  if (stills) {
    await settle(page);
    await page.screenshot({ path: `${stills}/options-two-sheets.png` });
  }
  await sheet.getByRole("radio", { name: /^Little ink/ }).check();
  await page.evaluate(() => {
    window.print = () => undefined;
  });
  await sheet.getByRole("button", { name: "Print 2 sheets" }).click();
  // The window is open until the browser says that it is not.
  const pages = await print(page, "A4", "little-ink-21-by-21");
  expect(pages).toHaveLength(2);
  holdsEveryClue(pages, puzzle);
  await page.context().close();
});

/* ---- A publisher's puzzle ---- */

test("a publisher's puzzle: Print is offered to the person who added the puzzle alone, and the page names the publisher", async () => {
  const puzzle = {
    ...PUZZLES["15-by-15"]!.puzzle,
    copyright: "© 2026 The Synthetic Times Company. All rights reserved.",
  };
  const from = (addedByYou: boolean) => ({
    kind: "publisher",
    publisher: "The Synthetic Times",
    addedByYou,
  });
  for (const [puzzleFrom, offered] of [
    [from(true), true],
    [from(false), false],
    // An older server does not say.
    [null, false],
  ] as const) {
    const page = await room(puzzle, { puzzleFrom });
    await page.locator("[data-part=room-name]").click();
    await expect(
      page.getByText("Party mode").or(page.getByText("Show on a TV")).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Print puzzle", exact: true }),
    ).toHaveCount(offered ? 1 : 0);
    // The browser's own command cannot be refused, and gives the same sound page to everybody.
    const [sheet, ...more] = await print(
      page,
      "Letter",
      `a-publishers-puzzle-${offered ? "offered" : "not-offered"}`,
    );
    expect(more).toEqual([]);
    holdsEveryClue([sheet!], puzzle);
    if (puzzleFrom !== null)
      expect(sheet!.text).toContain(bare("Ada Vale · The Synthetic Times"));
    expect(sheet!.text).toContain(bare(puzzle.copyright));
    // No way into the room goes with it.
    expect(sheet!.text).not.toContain(bare("Open the room in Crossy"));
    await page.context().close();
  }
});
