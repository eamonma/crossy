// The room holds still from its loading shell to a finished board. The board, the clue panel and
// the toolbar keep one rect through every state the room walks: the loading shell (before the
// game view arrives), connecting (the real grid, before the first welcome), connected, and
// completed (the endgame, after its handover and bloom). The Layout Instability API watches
// every transition, and nothing may shift in any of them, at a phone width and a desk width.
//
// No backend: the built client served as static files, the game view answered here, and the
// session socket played from this file, so each state can be held while it is measured.

import { expect, test } from "@playwright/test";
import type {
  Browser,
  BrowserContextOptions,
  Page,
  WebSocketRoute,
} from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, frames, settle } from "./settle";
import { beenBefore, live } from "./room";

interface ShiftEntry {
  value: number;
  hadRecentInput: boolean;
  sources: { node: string | null; prev: string; curr: string }[];
}

type HookedWindow = Window & {
  __shifts?: ShiftEntry[];
};

/** Rects in CSS pixels, rounded to a tenth, or null for a part not drawn at this width. */
interface Frame {
  toolbar: number[] | null;
  band: number[] | null;
  board: number[] | null;
  clues: number[] | null;
}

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

const ROOM = "3b0c7a52-9d1e-4f6a-8b2c-5e4d3c2b1a09";
const API = "http://session.crossy.test/api";
const WS = "ws://session.crossy.test/ws";
const SELF = "u-self";
const MATE = "u-mate";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

const SIZES: [string, BrowserContextOptions][] = [
  [
    "a phone",
    {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    },
  ],
  ["a desk", { viewport: { width: 1440, height: 900 } }],
  ["a tablet held up", { viewport: { width: 820, height: 1180 } }],
  ["a tablet on its side", { viewport: { width: 1180, height: 820 } }],
  ["a short window", { viewport: { width: 960, height: 540 } }],
  ["a very wide window", { viewport: { width: 2560, height: 1300 } }],
];

// A 15 by 15 with no black squares: every row and every column is a word. The size is the
// shell's: before the game view arrives it draws the default 15 by 15's square, so a room of any
// other size changes the board's placeholder for the real grid when the view lands.
const COLS = 15;
const ROWS = 15;
const CELLS = COLS * ROWS;
const LAST = CELLS - 1;
const ANSWER = Array.from({ length: CELLS }, (_, i) => "ABCDE"[i % 5]!);
const across = Array.from({ length: ROWS }, (_, r) => ({
  number: r === 0 ? 1 : COLS + r,
  text: `row ${r + 1}`,
  cellIndices: Array.from({ length: COLS }, (_, c) => r * COLS + c),
}));
const down = Array.from({ length: COLS }, (_, c) => ({
  number: c + 1,
  text: `column ${c + 1}`,
  cellIndices: Array.from({ length: ROWS }, (_, r) => r * COLS + c),
}));

const VIEW = {
  puzzle: { rows: ROWS, cols: COLS, blocks: [], clues: { across, down } },
  members: [
    { userId: SELF, role: "host", joinedAt: "2026-12-14T10:00:00.000Z" },
    { userId: MATE, role: "solver", joinedAt: "2026-12-14T10:00:05.000Z" },
  ],
  session: { ws: WS },
  name: "Monday",
  inviteCode: "ABCD-EFGH",
};

// The finished solve, in the keystrokes route's shape: the teammate wrote every square in order.
const KEYSTROKES = {
  durationSeconds: LAST * 2,
  events: ANSWER.map((value, cell) => ({
    cell,
    userId: cell % 2 === 0 ? SELF : MATE,
    value,
    atSeconds: cell * 2,
    correct: true,
    first: true,
  })),
  rows: across.map((clue, r) => ({
    event: r * COLS + COLS - 1,
    clues: [{ number: clue.number, direction: "across" }],
  })),
};

// The room's clock reads wall time since the first fill while the game is on. Each room's page
// runs on a frozen Date (page.clock.setFixedTime at `now`, openRoom) and its first fill sits two
// minutes before that instant, so the clock reads 2:00 for the whole spec, on any day it runs: it
// never ticks during a measurement and never grows a digit that squeezes the room's name.
const FILL_LEAD_MS = 2 * 60_000;
const iso = (ms: number): string => new Date(ms).toISOString();
const participant = (userId: string, name: string, color: string) => ({
  userId,
  displayName: name,
  avatarUrl: null,
  color,
  role: userId === SELF ? "host" : "solver",
  connected: true,
});
const STATS = {
  solveTimeSeconds: LAST * 2,
  totalEvents: CELLS,
  participantCount: 2,
  checkCount: 0,
};

/** A welcome with every square but the last in place: ongoing, or already finished. */
function welcome(finished: boolean, now: number) {
  return {
    type: "welcome",
    protocolVersion: 1,
    self: { userId: SELF, role: "host" },
    board: {
      seq: finished ? CELLS + 1 : LAST,
      status: finished ? "completed" : "ongoing",
      firstFillAt: iso(now - FILL_LEAD_MS),
      completedAt: finished ? iso(now) : null,
      abandonedAt: null,
      cells: ANSWER.map((v, i) =>
        finished || i < LAST
          ? { v, by: i % 2 === 0 ? SELF : MATE }
          : { v: null, by: null },
      ),
      checkedWrongCells: [],
      checkCount: 0,
      checkVote: null,
      participants: [
        participant(SELF, "Ada", "#3e63dd"),
        participant(MATE, "Grace", "#e5484d"),
      ],
      cursors: [{ userId: MATE, cell: LAST, direction: "across" }],
      recentCommandIds: [],
      stats: finished ? STATS : null,
    },
  };
}

/** The teammate's last square, then the finish: a finish seen live, with no input here. */
const finish = (at: string) => [
  {
    type: "cellSet",
    seq: CELLS,
    cell: LAST,
    value: ANSWER[LAST],
    by: MATE,
    commandId: "c-last",
    at,
  },
  {
    type: "gameCompleted",
    seq: CELLS + 1,
    at,
    stats: STATS,
  },
];

const b64url = (x: unknown): string =>
  Buffer.from(JSON.stringify(x)).toString("base64url");
const TOKEN = `${b64url({ alg: "ES256", typ: "JWT" })}.${b64url({
  sub: SELF,
  role: "authenticated",
  is_anonymous: false,
  exp: 4102444800,
})}.sig`;

/** Buffered layout-shift observer, installed before any document script runs. */
const OBSERVER = `
  window.__shifts = [];
  const rect = (r) => (r ? Math.round(r.x) + "," + Math.round(r.y) + " " + Math.round(r.width) + "x" + Math.round(r.height) : "none");
  const name = (n) => {
    if (!n) return null;
    if (n.nodeType === 3) return "#text(" + (n.textContent || "").slice(0, 40) + ")";
    const cls = typeof n.className === "string" ? n.className : "";
    return n.tagName + "." + cls.split(" ").slice(0, 6).join(".");
  };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      window.__shifts.push({
        value: e.value,
        hadRecentInput: e.hadRecentInput,
        sources: (e.sources || []).map((s) => ({
          node: name(s.node),
          prev: rect(s.previousRect),
          curr: rect(s.currentRect),
        })),
      });
    }
  }).observe({ type: "layout-shift", buffered: true });
`;

/** The app's UI and numeral faces, with a fallback 40 percent wider behind them. */
const WIDE_FALLBACKS = `
  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent =
      '@font-face { font-family: "Wide Fallback"; size-adjust: 140%;' +
      ' src: local("Arial"), local("Liberation Sans"), local("DejaVu Sans"); }' +
      ' html:root { --font-sans: "Schibsted Grotesk", "Wide Fallback", sans-serif !important;' +
      ' --font-mono: "Geist Mono", "Wide Fallback", monospace !important; }';
    document.head.append(style);
  });
`;

interface Room {
  page: Page;
  /** Answer the held game view. */
  releaseView: () => void;
  /** The instant the page's Date is frozen at; the fixtures are stamped from it. */
  now: number;
  /** The session socket, once the client has said hello. */
  socket: Promise<WebSocketRoute>;
}

async function openRoom(
  options: BrowserContextOptions,
  /** The room's titles, which it has none of. Their ceremony runs on the page's clock, so it runs. */
  titled?: object,
): Promise<Room> {
  const context = await browser.newContext({ ...PINNED, ...options });
  const page = await context.newPage();
  // The page's Date stands still at `now`, the instant the fixtures are stamped from.
  const now = Date.now();
  if (titled === undefined) await page.clock.setFixedTime(now);
  // A slow phone network, cold: what arrives late (the bundle, the fonts) arrives late here too.
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await page.addInitScript(OBSERVER);
  // Text drawn before its face arrives draws in the next family. Chrome only counts a move of
  // 3px or more, and how far a swap moves things depends on the platform's fallback (Linux's is
  // far enough, a Mac's is not), so every platform gets a wide one here: a face that lands after
  // the room has drawn shows on any machine, not only on CI.
  await page.addInitScript(WIDE_FALLBACKS);
  let releaseView!: () => void;
  const viewHeld = new Promise<void>((done) => (releaseView = done));
  await page.route(`${API}/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: CORS });
    }
    const leaf = new URL(request.url()).pathname.replace(
      `/api/games/${ROOM}`,
      "",
    );
    const json = (body: unknown) =>
      route.fulfill({
        status: 200,
        headers: CORS,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (leaf === "") {
      await viewHeld;
      return json(VIEW);
    }
    if (leaf === "/keystrokes") return json(KEYSTROKES);
    if (leaf === "/picks") return json(titled ?? { picks: [] });
    return route.fulfill({
      status: 404,
      headers: CORS,
      contentType: "application/json",
      body: JSON.stringify({ error: "NOT_FOUND", message: "none" }),
    });
  });
  let helloed!: (ws: WebSocketRoute) => void;
  const socket = new Promise<WebSocketRoute>((done) => (helloed = done));
  await page.routeWebSocket(WS, (ws) => {
    ws.onMessage((message) => {
      const parsed = JSON.parse(String(message)) as { type?: string };
      if (parsed.type === "hello") helloed(ws);
    });
  });
  // The board stands where it will all along: the look round a room opens with is stepBack.spec.ts's.
  await beenBefore(page, ROOM);
  await page.goto(
    `${web.url}/game/${ROOM}?api=${encodeURIComponent(API)}` +
      `&token=${encodeURIComponent(TOKEN)}`,
  );
  return { page, releaseView, socket, now };
}

/** The four parts' rects, each the first drawn match. */
const frameOf = (page: Page): Promise<Frame> =>
  page.evaluate(() => {
    const drawn = (selector: string) => {
      for (const el of Array.from(document.querySelectorAll(selector))) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0)
          return [r.x, r.y, r.width, r.height].map(
            (v) => Math.round(v * 10) / 10,
          );
      }
      return null;
    };
    return {
      toolbar: drawn("header"),
      band: drawn("[data-part=clue-band]"),
      board: drawn(".board-fit"),
      clues: drawn("[data-place=down]"),
    };
  });

/** Settle (fonts in, finite animations done, two frames painted), then hand back (and clear) the
 * shifts seen since last asked. */
async function shiftsSince(page: Page): Promise<ShiftEntry[]> {
  await settle(page);
  return page.evaluate(() => {
    const w = window as HookedWindow;
    const seen = w.__shifts ?? [];
    w.__shifts = [];
    return seen;
  });
}

/** Walk the room from its shell to connected, measuring each state. */
async function toConnected(room: Room, finished: boolean) {
  const { page } = room;
  const states: Record<string, Frame> = {};
  const shifts: Record<string, ShiftEntry[]> = {};

  await expect(page.locator("[aria-busy=true]").first()).toBeVisible();
  shifts["into the shell"] = await shiftsSince(page);
  states["shell"] = await frameOf(page);

  room.releaseView();
  const socket = await room.socket;
  await expect(page.locator(".board-fit svg").first()).toBeVisible();
  shifts["shell to connecting"] = await shiftsSince(page);
  states["connecting"] = await frameOf(page);

  socket.send(JSON.stringify(welcome(finished, room.now)));
  await live(page);
  return { socket, states, shifts };
}

async function atRest(page: Page): Promise<void> {
  const endgame = page.locator("[data-testid=endgame]");
  await expect(endgame).toHaveAttribute("data-handover", "done");
  await expect(endgame).toHaveAttribute("data-bloom", "gone", {
    timeout: 15_000,
  });
  await expect(page.locator(".ec-rows [data-row]").first()).toBeVisible();
}

function expectStill(
  label: string,
  states: Record<string, Frame>,
  shifts: Record<string, ShiftEntry[]>,
  phone: boolean,
): void {
  const names = Object.keys(states);
  const first = states[names[0]!]!;
  for (const name of names.slice(1)) {
    const now = states[name]!;
    for (const part of ["toolbar", "band", "board", "clues"] as const) {
      // A phone's clue panel is the band. Where Down stood, the finished room has its story, which
      // takes the margins too (endgame.spec.ts).
      if (part === "clues" && (phone || name === "completed")) continue;
      // Held up over the keys, they are behind a button from the first frame.
      if (part === "clues" && first.clues === null) {
        expect(now.clues, `${label}: the clues in ${name}`).toBeNull();
        continue;
      }
      expect(now[part], `${label}: the ${part} in ${name}`).not.toBeNull();
      // A list's far edge is its clues' own matter: how many columns they take in a wide window.
      const held = (r: number[] | null) =>
        part === "clues" ? r!.filter((_, i) => i !== 2) : r;
      expect(
        held(now[part]),
        `${label}: the ${part}, ${names[0]} to ${name}`,
      ).toEqual(held(first[part]));
    }
  }
  for (const [transition, seen] of Object.entries(shifts)) {
    expect(
      seen,
      `${label}: layout shifted ${transition}: ${JSON.stringify(seen, null, 2)}`,
    ).toEqual([]);
  }
}

for (const [label, options] of SIZES) {
  const phone = options.isMobile === true;

  test(`on ${label}, the board, the clue panel and the toolbar hold still from the loading shell through connected to a finish seen live`, async () => {
    const room = await openRoom(options);
    const { socket, states, shifts } = await toConnected(room, false);
    shifts["connecting to connected"] = await shiftsSince(room.page);
    states["connected"] = await frameOf(room.page);
    // The phase slot came into its hold (held since the shell), and at the finish its quiet share
    // becomes Share the solve inside the same hold, moving nothing.
    const hold = room.page.locator("header [data-hold=phase]");
    const slot = hold.locator("[data-part=phase]");
    await expect(slot).toHaveAttribute("data-variant", "ghost");
    const held = await hold.boundingBox();

    for (const message of finish(iso(room.now)))
      socket.send(JSON.stringify(message));
    await atRest(room.page);
    shifts["connected to completed"] = await shiftsSince(room.page);
    states["completed"] = await frameOf(room.page);
    await expect(slot).toHaveAttribute("data-variant", "secondary");
    expect(await hold.boundingBox()).toEqual(held);

    expectStill(label, states, shifts, phone);
    await room.page.context().close();
  });

  test(`on ${label}, a room opened finished holds still from the loading shell to the endgame at rest`, async () => {
    const room = await openRoom(options);
    const { states, shifts } = await toConnected(room, true);
    await atRest(room.page);
    shifts["connecting to completed"] = await shiftsSince(room.page);
    states["completed"] = await frameOf(room.page);

    expectStill(label, states, shifts, phone);
    await room.page.context().close();
  });
}

// On a wide touchscreen the keys take their room from the board (design/solve/FRAME.md W8), and the
// loading page has to know it before anybody has said who is here. At the finish they go, and the board
// stays where it was over them until it takes the finished room's own place, once: under the titles'
// stage, where there is one, and else as the solve is first played.
const TABLETS = [
  [1180, 820],
  [820, 1180],
] as const;
for (const [width, height] of TABLETS)
  test(`by touch at ${width} by ${height}, the board holds still from the loading shell to connected, over the keys' own room`, async () => {
    const room = await openRoom({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
    });
    const { states, shifts } = await toConnected(room, false);
    shifts["connecting to connected"] = await shiftsSince(room.page);
    states["connected"] = await frameOf(room.page);
    expectStill("by touch", states, shifts, false);
    const keys = room.page.locator('[aria-label="On-screen keyboard"]');
    await expect(keys).toBeVisible();
    const board = states["connected"].board!;
    expect(board[1]! + board[3]!).toBeLessThanOrEqual(
      (await keys.boundingBox())!.y,
    );
    await room.page.context().close();
  });

/** A title this build can say, for one person's own squares. */
const TITLES = {
  picks: [],
  titles: {
    reveal: [
      {
        kind: "sprinter",
        userIds: [SELF],
        atSeconds: 40,
        cells: [0, 2, 4, 6],
        name: { key: "sprinter.name", args: {} },
        line: {
          key: "sprinter.line",
          args: {
            count: { count: 4 },
            amount: { numeral: 4 },
            span: { duration: 8 },
          },
        },
      },
    ],
  },
};

interface Seen {
  board: string;
  /** How much of the room the titles' stage hides. */
  stage: number;
  playing: boolean;
}
/** Every different board from here on, and what hid it as it came. */
const watchBoard = (page: Page) =>
  page.evaluate(() => {
    const seen: Seen[] = [];
    (window as unknown as { boards: Seen[] }).boards = seen;
    const look = (): void => {
      const box = document
        .querySelector("[data-place=board]")!
        .getBoundingClientRect();
      const board = [box.x, box.y, box.width].map(Math.round).join(" ");
      const stage = document.querySelector(".tr-stage");
      if (seen.at(-1)?.board !== board)
        seen.push({
          board,
          stage: stage === null ? 0 : Number(getComputedStyle(stage).opacity),
          playing: document.querySelector("[data-replayed]") !== null,
        });
      requestAnimationFrame(look);
    };
    look();
  });
const boards = async (page: Page): Promise<Seen[]> => {
  await frames(page, 4);
  return page.evaluate(() => (window as unknown as { boards: Seen[] }).boards);
};
const STILLS = process.env["TOUCH_SHOTS"];

for (const [width, height] of TABLETS)
  for (const titled of [false, true])
    test(`a finish by touch at ${width} by ${height}, ${titled ? "with titles" : "with none"}: the board stands where the keys had it, and moves once, ${titled ? "behind their stage" : "as the solve is played"}`, async () => {
      const room = await openRoom(
        { viewport: { width, height }, isMobile: true, hasTouch: true },
        titled ? TITLES : undefined,
      );
      const { page } = room;
      const still = (name: string) =>
        STILLS === undefined
          ? Promise.resolve()
          : page.screenshot({
              path: `${STILLS}/finish-${width}x${height}-${titled ? "titles-" : ""}${name}.png`,
            });
      const { socket } = await toConnected(room, false);
      const keys = page.locator('[aria-label="On-screen keyboard"]');
      await expect(keys).toBeVisible();
      await watchBoard(page);
      await still("1-solving");
      for (const message of finish(iso(room.now)))
        socket.send(JSON.stringify(message));
      const endgame = page.locator("[data-testid=endgame]");
      await expect(endgame).toHaveAttribute("data-handover", "done");
      await expect(keys).toHaveCount(0);
      await still("2-finished");
      if (titled) {
        const stage = page.locator(".tr-stage");
        await expect(stage).toBeVisible();
        await expect(stage).toHaveCount(0, { timeout: 60_000 });
        await expect(endgame).toHaveAttribute("data-bloom", "gone");
      } else {
        await atRest(page);
        await settle(page);
        expect(await boards(page)).toHaveLength(1);
        await still("3-rest");
        await page
          .getByRole("button", { name: "Play the solve", exact: true })
          .tap();
        await expect(endgame).toHaveAttribute("data-replayed", "");
      }
      await still("4-after");
      const seen = await boards(page);
      expect(seen).toHaveLength(2);
      if (titled) expect(seen[1]!.stage).toBe(1);
      else expect(seen[1]!.playing).toBe(true);
      // And where it is now is where a room opened finished has it.
      const later = await openRoom({
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
      });
      await toConnected(later, true);
      await atRest(later.page);
      await watchBoard(later.page);
      expect((await boards(later.page))[0]!.board).toBe(seen[1]!.board);
      await later.page.context().close();
      await page.context().close();
    });
