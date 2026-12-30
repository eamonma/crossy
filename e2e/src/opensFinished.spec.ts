// A finished game opens finished, from every way in: Home's list, a crew's page, its table of solved
// puzzles, and an address. The network is slow here, and the page is watched on every frame it draws
// from the press to the finished board. No keys, no clue, no clock that has yet to be told the time,
// and no letter before its colour. The first answer says who is who, so the board is up before the socket
// has answered, and nothing on it changes when it does. A game in progress opens as it does.
//
// No backend: the built client, the API and the session's socket answered from this file.
// OPENS_STRIPS=<dir> also keeps a picture of each moment, for review.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, pauseFor } from "./settle";
import { live } from "./room";
import { SESSION_KEY, sessionOf } from "./signedIn";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser(["--enable-unsafe-swiftshader"]);
});
test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

const API = "http://127.0.0.1:9/api";
const WS = "ws://127.0.0.1:9/ws";
const DONE = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f";
const PLAYING = "7a2e3d4c-5b6a-4f9e-8d8c-2b3c4d5e6f70";
const CREW = "b8a1abcd-1a69-46c7-8da4-f9fc3c6da5d7";
const MAYA = "11111111-1111-4111-8111-111111111111";
const GRACE = "22222222-2222-4222-8222-222222222222";
const START = "2026-12-20T20:00:00.000Z";
const END = "2026-12-20T20:21:40.000Z";
/** How long each answer takes, in ms. The socket is the last to answer, as it is on a phone. */
const SLOW = { view: 700, log: 500, welcome: 1500 };

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, if-none-match",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};
const b64url = (x: unknown): string =>
  Buffer.from(JSON.stringify(x)).toString("base64url");
const TOKEN = `${b64url({ alg: "ES256", typ: "JWT" })}.${b64url({
  sub: MAYA,
  role: "authenticated",
  is_anonymous: false,
  exp: 4102444800,
})}.sig`;

// A 15 by 15 with every word three or more, and a letter for each square.
const MASK = [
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
const SIZE = 15;
const CLUES = [
  "Opposite of west",
  "Bread for a Reuben",
  "Lamp's place, perhaps",
  "Composer of the Goldberg Variations",
  "It may be drawn at a beach",
];
const LETTERS = "STONEAREALIBRETTOSANDINGLOW";
const open = (r: number, c: number): boolean => MASK[r]?.[c] === ".";
interface Word {
  readonly number: number;
  readonly text: string;
  readonly cellIndices: readonly number[];
}
function puzzleOf() {
  const blocks: number[] = [];
  const across: Word[] = [];
  const down: Word[] = [];
  let number = 0;
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      if (!open(r, c)) {
        blocks.push(r * SIZE + c);
        continue;
      }
      const starts = [
        [across, 0, 1],
        [down, 1, 0],
      ] as const;
      const here = starts.filter(
        ([, dr, dc]) => !open(r - dr, c - dc) && open(r + dr, c + dc),
      );
      if (here.length > 0) number += 1;
      for (const [list, dr, dc] of here) {
        const cellIndices: number[] = [];
        for (let k = 0; open(r + dr * k, c + dc * k); k++)
          cellIndices.push((r + dr * k) * SIZE + c + dc * k);
        list.push({
          number,
          text: CLUES[(number + dr * 2) % CLUES.length]!,
          cellIndices,
        });
      }
    }
  return { rows: SIZE, cols: SIZE, blocks, clues: { across, down } };
}
const PUZZLE = puzzleOf();
const WHITE = MASK.join("")
  .split("")
  .flatMap((c, cell) => (c === "." ? [cell] : []));
const letterAt = (cell: number): string => LETTERS[cell % LETTERS.length]!;
/** Who placed a square: turns of a few. */
const placer = (cell: number): string =>
  Math.floor(cell / 4) % 2 === 0 ? MAYA : GRACE;

const PEOPLE = [
  { userId: MAYA, displayName: "Maya", color: "#3e63dd", role: "host" },
  { userId: GRACE, displayName: "Grace", color: "#e5484d", role: "solver" },
];

interface Opts {
  /** The view says neither time, as an older server does. */
  readonly unsaid?: boolean;
  /** The view says the game is over and not who is who, as a server between the two does. */
  readonly nameless?: boolean;
  /** This person came after the finish, and is not told who typed what. */
  readonly late?: boolean;
}

const isDone = (id: string): boolean => id === DONE;

function viewOf(id: string, { unsaid, nameless }: Opts) {
  return {
    gameId: id,
    createdBy: MAYA,
    createdAt: START,
    name: isDone(id) ? "Rainy Sunday" : "Tuesday evening",
    inviteCode: "K7M3P9QR",
    puzzle: PUZZLE,
    puzzleTitle: "Second Breakfast",
    puzzleAuthor: "Wren Ellery",
    members: PEOPLE.map(({ userId, role, displayName, color }) => ({
      userId,
      role,
      joinedAt: START,
      avatarUrl: null,
      ...(isDone(id) &&
        unsaid !== true &&
        nameless !== true && { displayName, color }),
    })),
    session: { ws: `${WS}/${id}` },
    crew: null,
    slop: null,
    ...(unsaid === true
      ? {}
      : { completedAt: isDone(id) ? END : null, abandonedAt: null }),
  };
}
const boardOf = (id: string) => ({
  seq: WHITE.length + 1,
  status: isDone(id) ? "completed" : "ongoing",
  firstFillAt: isDone(id) ? START : new Date(Date.now() - 95_000),
  completedAt: isDone(id) ? END : null,
  abandonedAt: null,
  cells: Array.from({ length: SIZE * SIZE }, (_, cell) =>
    WHITE.includes(cell) && (isDone(id) || cell % 3 === 0)
      ? { v: letterAt(cell), by: placer(cell) }
      : { v: null, by: null },
  ),
  checkedWrongCells: [],
  checkCount: 0,
  checkVote: null,
  participants: PEOPLE.map((p) => ({ ...p, avatarUrl: null, connected: true })),
  cursors: isDone(id)
    ? []
    : [{ userId: GRACE, cell: WHITE.at(-1)!, direction: "across" }],
  recentCommandIds: [],
  stats: isDone(id)
    ? {
        solveTimeSeconds: 1300,
        activeSolveSeconds: 1300,
        totalEvents: WHITE.length,
        participantCount: 2,
        checkCount: 0,
      }
    : null,
});
const PACE = 1300 / WHITE.length;
const LOG = {
  durationSeconds: 1300,
  events: WHITE.map((cell, i) => ({
    cell,
    userId: placer(cell),
    value: letterAt(cell),
    atSeconds: i * PACE,
    correct: true,
    first: true,
  })),
  rows: [],
};
const PICKS = {
  pickerVersion: 3,
  picks: [
    {
      slot: "opening",
      kind: "first-letter",
      tier: "full",
      atSeconds: 0,
      playFromSeconds: 0,
      cells: [0],
      sentences: [
        {
          key: "opening.square",
          args: {
            who: { user: MAYA },
            clue: { clue: { number: 1, direction: "across" } },
          },
        },
      ],
      short: {
        key: "opening.square",
        args: {
          who: { user: MAYA },
          clue: { clue: { number: 1, direction: "across" } },
        },
      },
    },
  ],
};
const row = (id: string) => ({
  gameId: id,
  name: isDone(id) ? "Rainy Sunday" : "Tuesday evening",
  role: "host",
  createdAt: START,
  createdBy: MAYA,
  memberCount: 2,
  members: PEOPLE.map((p) => ({
    userId: p.userId,
    name: p.displayName,
    avatarUrl: null,
    role: p.role,
  })),
  inviteCode: "K7M3P9QR",
  completedAt: isDone(id) ? END : null,
  abandonedAt: null,
  lastActivityAt: END,
  crew: null,
  puzzle: {
    puzzleId: "p",
    rows: SIZE,
    cols: SIZE,
    title: "Second Breakfast",
    mask: MASK,
  },
});
const crew = {
  crewId: CREW,
  name: "Sunday crew",
  madeBy: MAYA,
  canRemove: MAYA,
  people: PEOPLE.map((p, i) => ({
    userId: p.userId,
    name: p.displayName,
    avatarUrl: null,
    slot: i * 3 + 1,
    joinedAt: START,
  })),
  you: { invitations: "on", asked: [] },
  on: [],
  making: [],
  lastSolvedAt: END,
};
const face = {
  gameId: DONE,
  title: "Second Breakfast",
  rows: SIZE,
  cols: SIZE,
  mask: MASK,
  seconds: 1300,
  by: [MAYA, GRACE],
  others: 0,
  completedAt: END,
  open: true,
};
const TILES = {
  tiles: [
    {
      ...face,
      number: 1,
      at: { x: 0, y: 0 },
      stone: { x: -7, y: -7 },
      people: [
        { userId: MAYA, slot: 1 },
        { userId: GRACE, slot: 4 },
      ],
      squares: Array.from({ length: SIZE * SIZE }, (_, cell) =>
        WHITE.includes(cell) ? (placer(cell) === MAYA ? 0 : 1) : null,
      ),
      order: WHITE,
      lead: null,
    },
  ],
  places: [{ x: 0, y: 0 }],
  stones: [{ number: 1, x: -7, y: -7, cols: SIZE, rows: SIZE }],
  nextBefore: null,
};

const DESK = { viewport: { width: 1280, height: 800 } };
const PHONE = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
};

/** What the page showed of a room, once for each time it changed. */
interface Seen {
  readonly keys: boolean;
  readonly clue: boolean;
  readonly clueList: boolean;
  readonly clock: string;
  /** Letters on the board, and how many of them are in a person's colour. */
  readonly letters: number;
  readonly coloured: number;
  /** Every square's colour, as one word. */
  readonly paint: string;
  /** The socket has answered. */
  readonly answered: boolean;
}

/** A page of somebody signed in, watched from its first frame. */
async function visitor(
  options: BrowserContextOptions,
  opts: Opts = {},
): Promise<Page> {
  const context = await browser.newContext({
    ...PINNED,
    ...options,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: web.url,
          localStorage: [
            {
              name: SESSION_KEY,
              value: sessionOf({ userId: MAYA, token: TOKEN }),
            },
          ],
        },
      ],
    },
  });
  const page = await context.newPage();
  await page.route("**/config.json", (route) =>
    route.fulfill({
      json: {
        supabaseUrl: "http://127.0.0.1:9",
        supabasePublishableKey: "e2e",
        apiBase: API,
        guestsEnabled: false,
      },
    }),
  );
  await page.route(`${API}/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(request.url()).pathname.replace("/api", "");
    const [, id, leaf] = /^\/games\/([^/]+)(?:\/(.+))?$/.exec(path) ?? [];
    const send = (body: unknown, status = 200) =>
      route.fulfill({ status, headers: CORS, json: body });
    if (id !== undefined) {
      await pauseFor(leaf === undefined ? SLOW.view : SLOW.log, "a slow line");
      if (leaf === undefined) return send(viewOf(id, opts));
      if (leaf === "keystrokes" && isDone(id))
        return opts.late === true
          ? send({ error: "NOT_PARTICIPANT", message: "no" }, 403)
          : send(LOG);
      if (leaf === "picks" && isDone(id)) return send(PICKS);
    }
    if (path === "/me")
      return send({
        userId: MAYA,
        displayName: "Maya",
        isAnonymous: false,
        avatarUrl: null,
        needsName: false,
        reactionSet: null,
        features: ["crews"],
        colour: null,
      });
    if (path === "/games")
      return send({ games: [row(PLAYING), row(DONE)], nextBefore: null });
    if (path === "/crews") return send({ crews: [crew] });
    if (path === `/crews/${CREW}`)
      return send({
        crew,
        link: "https://crossy.party/crew/abc",
        games: [face],
        nextBefore: null,
      });
    if (path === `/crews/${CREW}/tiles`) return send(TILES);
    return send({ error: "GAME_NOT_FOUND", message: "none" }, 404);
  });
  await page.routeWebSocket(`${WS}/**`, (ws) => {
    const id = ws.url().split("/").at(-1)!;
    ws.onMessage((message) => {
      const { type } = JSON.parse(String(message)) as { type?: string };
      if (type !== "hello") return;
      void pauseFor(SLOW.welcome, "a slow line").then(() =>
        ws.send(
          JSON.stringify({
            type: "welcome",
            protocolVersion: 1,
            self: { userId: MAYA, role: "host" },
            board: boardOf(id),
          }),
        ),
      );
    });
  });
  await page.addInitScript(() => {
    // The table is drawn by the processor here, which the product would not do.
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      how?: object,
    ) {
      return real.call(this, kind, {
        ...how,
        failIfMajorPerformanceCaveat: false,
      });
    } as typeof real;
    const seen: unknown[] = [];
    (window as unknown as { __seen: unknown[] }).__seen = seen;
    const shown = (el: Element): boolean =>
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      el.getClientRects().length > 0;
    const some = (
      selector: string,
      holds: (el: Element) => boolean = () => true,
    ): boolean =>
      Array.from(document.querySelectorAll(selector)).some(
        (el) => shown(el) && holds(el),
      );
    const written = (el: Element): boolean =>
      (el.textContent ?? "").trim() !== "";
    let last = "";
    const look = (): void => {
      requestAnimationFrame(look);
      if (!location.pathname.startsWith("/game/")) return;
      const board = document.querySelector(".board-fit svg");
      const letters = Array.from(
        board?.querySelectorAll("[data-letter]") ?? [],
      );
      const now = {
        keys: some(".keys"),
        clue: some("[data-part=clue-band]"),
        clueList: some(":is([data-place=across],[data-place=down])"),
        clock:
          Array.from(document.querySelectorAll("[data-part=time]"))
            .filter(shown)
            .map((el) => el.textContent)
            .join() ?? "",
        letters:
          board === null || !shown(board) ? 0 : letters.filter(written).length,
        coloured: letters.filter((el) => {
          const wash = board!.querySelector<SVGElement>(
            `[data-wash="${(el as HTMLElement).dataset["letter"]}"]`,
          );
          // As it is drawn on this frame, all of it, and not what it is on its way to.
          return (
            written(el) &&
            wash !== null &&
            Number(wash.style.opacity) > 0 &&
            Number(getComputedStyle(wash).opacity) >=
              Number(wash.style.opacity) * 0.98
          );
        }).length,
        paint: Array.from(
          board?.querySelectorAll("[data-letter]") ?? [],
          (el) =>
            board!
              .querySelector(
                `[data-wash="${(el as HTMLElement).dataset["letter"]}"]`,
              )
              ?.getAttribute("fill") ?? "",
        ).join(),
        answered:
          (window.__crossy?.store.sync ?? "connecting") !== "connecting",
      };
      const key = JSON.stringify(now);
      if (key === last) return;
      last = key;
      seen.push(now);
    };
    requestAnimationFrame(look);
  });
  return page;
}

const watched = (page: Page): Promise<Seen[]> =>
  page.evaluate(() => (window as unknown as { __seen: Seen[] }).__seen);

/** Pictures of the page from now, every quarter of a second, when they are asked for. */
async function strip(page: Page, name: string): Promise<void> {
  const dir = process.env["OPENS_STRIPS"];
  if (dir === undefined) return;
  mkdirSync(dir, { recursive: true });
  const start = Date.now();
  for (let ms = 100; ms <= 3100; ms += 250) {
    await pauseFor(
      Math.max(0, start + ms - Date.now()),
      "the moment this picture is of",
    );
    await page.screenshot({
      path: join(dir, `${name}-${String(ms).padStart(4, "0")}.png`),
      animations: "allow",
    });
  }
}

/** The room came up finished: nothing of a solve on any frame, and the letters all at once with their
 * colours. */
async function cameFinished(page: Page, before: boolean): Promise<void> {
  await live(page);
  await expect
    .poll(async () => (await watched(page)).at(-1)?.coloured)
    .toBe(WHITE.length);
  const seen = await watched(page);
  const lettered = seen.filter((s) => s.letters > 0);
  expect(lettered[0]!.answered, "drawn with the welcome, or before it").toBe(
    !before,
  );
  expect(
    new Set(lettered.map((s) => s.paint)).size,
    "a colour changed when the welcome came",
  ).toBe(1);
  expect(seen.filter((s) => s.keys)).toEqual([]);
  expect(seen.filter((s) => s.clueList)).toEqual([]);
  expect(
    seen.filter((s) => s.letters !== s.coloured),
    "letters with no colour",
  ).toEqual([]);
  // The band is the finished page's own, and comes with the letters.
  expect(seen.filter((s) => s.clue && s.letters === 0)).toEqual([]);
  expect([
    ...new Set(seen.map((s) => s.clock).filter((c) => c !== "")),
  ]).toEqual(["21:40"]);
}

const WAYS: readonly (readonly [string, (page: Page) => Promise<void>])[] = [
  [
    "home",
    async (page) => {
      await page.goto(web.url);
      await page
        .getByRole("main")
        .getByRole("button", { name: /Rainy Sunday/i })
        .first()
        .click();
    },
  ],
  [
    "crew",
    async (page) => {
      await page.goto(`${web.url}/crews/${CREW}`);
      await page
        .getByRole("button", { name: "Show details", exact: true })
        .click();
      await page.locator("button.crew-row").click();
    },
  ],
  [
    "table",
    async (page) => {
      await page.goto(`${web.url}/crews/${CREW}/puzzles`);
      await page
        .locator("dialog")
        .getByRole("button", { name: /^Second Breakfast\. / })
        .press("Enter");
      await page
        .getByRole("button", { name: "Open puzzle", exact: true })
        .press("Enter");
      await page.waitForURL(/\/game\//);
    },
  ],
  [
    "link",
    async (page) => {
      await page.goto(`${web.url}/game/${DONE}?code=K7M3P9QR`, {
        waitUntil: "commit",
      });
    },
  ],
];

for (const [size, options] of [
  ["desk", DESK],
  ["phone", PHONE],
] as const)
  for (const [way, go] of WAYS)
    test(`from ${way} on a ${size}, a finished game opens finished (INV-3)`, async () => {
      const page = await visitor(options);
      await go(page);
      await strip(page, `${way}-${size}`);
      await cameFinished(page, true);
      await page.context().close();
    });

test("a server that does not say who is who: the finished board waits for the welcome", async () => {
  const page = await visitor(PHONE, { nameless: true });
  await page.goto(`${web.url}/game/${DONE}`, { waitUntil: "commit" });
  await cameFinished(page, false);
  await page.context().close();
});

test("a server that does not say: the board alone, until the room is known", async () => {
  const page = await visitor(PHONE, { unsaid: true });
  await page.goto(`${web.url}/game/${DONE}`, { waitUntil: "commit" });
  await strip(page, "unsaid-phone");
  await cameFinished(page, false);
  await page.context().close();
});

test("somebody who came after the finish opens to the finished board", async () => {
  const page = await visitor(PHONE, { late: true });
  await page.goto(`${web.url}/game/${DONE}`, { waitUntil: "commit" });
  await strip(page, "late-phone");
  await live(page);
  await expect
    .poll(async () => (await watched(page)).at(-1)?.letters)
    .toBe(WHITE.length);
  const seen = await watched(page);
  expect(seen.filter((s) => s.keys || s.clueList)).toEqual([]);
  await expect(page.getByTestId("endgame")).toHaveAttribute(
    "data-form",
    "list",
  );
  await page.context().close();
});

for (const [size, options] of [
  ["desk", DESK],
  ["phone", PHONE],
] as const)
  test(`a game in progress opens from Home on a ${size} as a solve`, async () => {
    const page = await visitor(options);
    await page.goto(web.url);
    await page
      .getByRole("main")
      .getByRole("button", { name: /Tuesday evening/ })
      .first()
      .click();
    await strip(page, `playing-${size}`);
    await live(page);
    const seen = await watched(page);
    // The keys and the clues are there before the socket has answered.
    expect(
      seen.some(
        (s) => s.letters === 0 && s.clue && s.clueList === (size === "desk"),
      ),
    ).toBe(true);
    if (size === "phone") expect(seen.at(-1)?.keys).toBe(true);
    await page.context().close();
  });
