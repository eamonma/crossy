// The sound of a finish on the website (design/post-game/ENDGAME.md section 5.11). Its switch is in Settings, off in
// a browser that never chose, and stays as it was set. With it on, a finish seen live starts one piece, as the finish
// starts to draw; with it off none, and no file of it is ever asked for. What is watched is what the page hands to
// the browser's own audio, and not how loud that is. A party TV plays the same piece, by its own switch, which is on.
//
// No backend: the built client, with the API and the session's socket answered from this file.
// CROSSY_STILLS=<dir> also writes the switch on a phone and a desk.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
} from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { live } from "./room";
import { PINNED, settle, staysAt } from "./settle";
import { SESSION_KEY, sessionOf } from "./signedIn";

const stills = process.env["CROSSY_STILLS"];
let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
test.beforeAll(async () => {
  web = await serveWeb();
  // With no device to play on, the audio clock would stand still.
  browser = await launchBrowser(["--disable-audio-output"]);
  if (stills) mkdirSync(stills, { recursive: true });
});
test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

const API = "http://127.0.0.1:9/api";
const WS = "ws://127.0.0.1:9/ws";
const GAME = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f";
const MAYA = "11111111-1111-4111-8111-111111111111";
const START = "2026-12-20T20:00:00.000Z";
const END = "2026-12-20T20:21:40.000Z";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, if-none-match",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};
const TOKEN = [
  { alg: "ES256" },
  { sub: MAYA, role: "authenticated", exp: 4102444800 },
]
  .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
  .concat("sig")
  .join(".");

const SIDE = 5;
const LAST = SIDE * SIDE - 1;
const words = (step: number, next: number) =>
  Array.from({ length: SIDE }, (_, i) => ({
    number: step === 1 && i > 0 ? SIDE + i : i + 1,
    text: "Opposite of west",
    cellIndices: Array.from({ length: SIDE }, (_, k) => i * next + k * step),
  }));
const ROOM = {
  gameId: GAME,
  createdBy: MAYA,
  createdAt: START,
  name: "Rainy Sunday",
  inviteCode: "K7M3P9QR",
  puzzle: {
    rows: SIDE,
    cols: SIDE,
    blocks: [],
    clues: { across: words(1, SIDE), down: words(SIDE, 1) },
  },
  puzzleTitle: null,
  puzzleAuthor: null,
  members: [{ userId: MAYA, role: "host", joinedAt: START }],
  session: { ws: `${WS}/${GAME}` },
  crew: null,
  slop: null,
};
const STATS = {
  solveTimeSeconds: 1300,
  activeSolveSeconds: 1300,
  totalEvents: 25,
  participantCount: 1,
  checkCount: 0,
};
const LOG = {
  durationSeconds: 1300,
  events: Array.from({ length: LAST + 1 }, (_, cell) => ({
    cell,
    userId: MAYA,
    value: "A",
    atSeconds: cell * 54,
    correct: true,
    first: true,
  })),
  rows: [],
};
const boardOf = (isOver: boolean) => ({
  seq: 30,
  status: isOver ? "completed" : "ongoing",
  firstFillAt: START,
  completedAt: isOver ? END : null,
  abandonedAt: null,
  cells: Array.from({ length: LAST + 1 }, (_, cell) =>
    isOver || cell !== LAST ? { v: "A", by: MAYA } : { v: null, by: null },
  ),
  checkedWrongCells: [],
  checkCount: 0,
  checkVote: null,
  participants: [
    {
      userId: MAYA,
      displayName: "Maya",
      color: "#3e63dd",
      role: "host",
      avatarUrl: null,
      connected: true,
    },
  ],
  cursors: [],
  recentCommandIds: [],
  stats: isOver ? STATS : null,
});

interface Heard {
  /** Seconds of each sound that was started, and when it was. */
  readonly started: { readonly seconds: number; readonly at: number }[];
  /** When the finish was first on the board. */
  drawn: number | null;
}
declare global {
  interface Window {
    __heard: Heard;
  }
}

interface Visit {
  readonly page: Page;
  /** The sound files that were asked for. */
  readonly files: Set<string>;
}
async function visit(context: BrowserContext): Promise<Visit> {
  const page = await context.newPage();
  const files = new Set<string>();
  page.on("request", (request) => {
    if (request.url().endsWith(".mp3")) files.add(request.url());
  });
  await page.addInitScript(() => {
    const heard: Window["__heard"] = { started: [], drawn: null };
    window.__heard = heard;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      heard.started.push({
        seconds: this.buffer?.duration ?? 0,
        at: performance.now(),
      });
      return start.apply(this, args);
    };
    new MutationObserver(() => {
      if (document.querySelector(".er-bloom") !== null)
        heard.drawn ??= performance.now();
    }).observe(document, { childList: true, subtree: true });
  });
  return { page, files };
}
const heard = (page: Page): Promise<Heard> =>
  page.evaluate(() => window.__heard);

/** Come to the room. `isOver`: it was finished before. `asTv`: this screen shows the room to everybody. */
async function enter(
  page: Page,
  { isOver = false, asTv = false } = {},
): Promise<void> {
  await page.route(`${API}/**`, (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: CORS });
    const leaf = new URL(request.url()).pathname.split(GAME)[1];
    const body = {
      "": { ...ROOM, completedAt: isOver ? END : null, abandonedAt: null },
      "/keystrokes": LOG,
      "/picks": { pickerVersion: 3, picks: [] },
    }[leaf ?? "none"];
    return route.fulfill({
      status: body === undefined ? 404 : 200,
      headers: CORS,
      json: body ?? { error: "NOT_FOUND", message: "none" },
    });
  });
  await page.routeWebSocket(`${WS}/**`, (ws) => {
    const say = (frame: object) => ws.send(JSON.stringify(frame));
    ws.onMessage((message) => {
      const said = JSON.parse(String(message)) as {
        type?: string;
        commandId?: string;
        cell?: number;
        value?: string;
      };
      if (said.type === "hello")
        say({
          type: "welcome",
          protocolVersion: 1,
          self: { userId: MAYA, role: "host" },
          board: boardOf(isOver),
        });
      if (said.type !== "placeLetter") return;
      const { commandId, cell, value } = said;
      say({ type: "cellSet", seq: 31, cell, value, by: MAYA, commandId, at: END }); // prettier-ignore
      say({ type: "gameCompleted", seq: 32, at: END, stats: STATS });
    });
  });
  await page.goto(
    `${web.url}/game/${GAME}?api=${encodeURIComponent(API)}&token=${TOKEN}${asTv ? "&party=1" : ""}`,
  );
  await live(page);
}
/** The last square is pressed, as a hand would, and its letter typed. */
async function finish(page: Page): Promise<void> {
  await page.locator(`[data-square="${LAST}"]`).first().click();
  await page.keyboard.type("A");
  await expect(page.locator("[data-testid=endgame]")).toHaveAttribute(
    "data-bloom",
    "gone",
    { timeout: 20_000 },
  );
}

/** A browser of somebody signed in, for Settings. */
async function signedIn(
  options: BrowserContextOptions,
): Promise<BrowserContext> {
  const value = sessionOf({ userId: MAYA, token: TOKEN });
  const context = await browser.newContext({
    ...PINNED,
    ...options,
    storageState: {
      cookies: [],
      origins: [
        { origin: web.url, localStorage: [{ name: SESSION_KEY, value }] },
      ],
    },
  });
  await context.route("**/config.json", (route) =>
    route.fulfill({
      json: {
        supabaseUrl: "http://127.0.0.1:9",
        supabasePublishableKey: "e2e",
        apiBase: API,
        guestsEnabled: false,
      },
    }),
  );
  await context.route(`${API}/**`, (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: CORS });
    const isMe = route.request().url().endsWith("/me");
    return route.fulfill({
      status: isMe ? 200 : 404,
      headers: CORS,
      json: isMe
        ? {
            userId: MAYA,
            displayName: "Maya",
            isAnonymous: false,
            avatarUrl: null,
            needsName: false,
            reactionSet: null,
            features: [],
            colour: null,
          }
        : { error: "NOT_FOUND", message: "none" },
    });
  });
  return context;
}
const choice = (page: Page) =>
  page.getByRole("switch", { name: "Play a sound when a puzzle is finished" });

test("the switch is in Settings, starts off, plays the piece as it goes on, and stays as it was set", async () => {
  const context = await signedIn({ viewport: { width: 1440, height: 900 } });
  const { page, files } = await visit(context);
  await page.goto(`${web.url}/settings#sound`);
  await expect(choice(page)).toHaveAttribute("aria-checked", "false");
  expect(files.size).toBe(0);
  await choice(page).click();
  await expect(choice(page)).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => (await heard(page)).started.length).toBe(1);
  expect((await heard(page)).started[0]!.seconds).toBeCloseTo(5.2, 2);
  expect(files.size).toBe(11);
  await page.reload();
  await expect(choice(page)).toHaveAttribute("aria-checked", "true");
  await staysAt(async () => (await heard(page)).started.length, 0, 600);
  await choice(page).click();
  await page.reload();
  await expect(choice(page)).toHaveAttribute("aria-checked", "false");
  await context.close();
});

test("with the switch on, a finish seen live starts one piece as it starts to draw, and a room opened finished none", async () => {
  const context = await browser.newContext(PINNED);
  await context.addInitScript(() =>
    localStorage.setItem("crossy:finish-sound", "on"),
  );
  const { page, files } = await visit(context);
  await enter(page);
  // The files come with the first press, whatever it is on, and all of them (INV-6).
  await page.locator(`[data-square="0"]`).first().click();
  await expect.poll(() => files.size).toBe(11);
  expect((await heard(page)).started).toHaveLength(0);
  await finish(page);
  const { started, drawn } = await heard(page);
  expect(started).toHaveLength(1);
  expect(started[0]!.seconds).toBeCloseTo(5.2, 2);
  // A busy machine may take longer over it than a few frames, and then the page starts none at all.
  expect(Math.abs(started[0]!.at - drawn!)).toBeLessThan(200);

  const later = await visit(context);
  await enter(later.page, { isOver: true });
  await expect(later.page.locator("[data-testid=endgame]")).toBeVisible();
  await later.page.mouse.click(5, 5);
  await staysAt(async () => (await heard(later.page)).started.length, 0, 600);
  expect(later.files.size).toBe(0);
  await context.close();
});

test("with the switch off, a finish starts nothing and no file of it is asked for", async () => {
  const context = await browser.newContext(PINNED);
  const { page, files } = await visit(context);
  await enter(page);
  await finish(page);
  expect((await heard(page)).started).toHaveLength(0);
  expect(files.size).toBe(0);
  await context.close();
});

test("a TV plays the same piece for its finish, by its own switch, and brings all of it at its first press", async () => {
  const context = await browser.newContext({ ...PINNED, viewport: { width: 1920, height: 1080 } }); // prettier-ignore
  const { page, files } = await visit(context);
  await enter(page, { asTv: true });
  expect(files.size).toBe(0);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => files.size).toBe(11);
  // Its sounds are made, and it has said hello.
  await expect
    .poll(async () => (await heard(page)).started.length)
    .toBeGreaterThan(0);
  const pieces = async () =>
    (await heard(page)).started.filter(
      ({ seconds }) => Math.abs(seconds - 5.2) < 0.01,
    ).length;
  expect(await pieces()).toBe(0);
  await page.evaluate(
    (cell) => window.__crossy!.store.placeLetter(cell, "A"),
    LAST,
  );
  await expect(page.locator("[data-phase=finish]")).toBeVisible();
  await staysAt(pieces, 1, 600);
  await context.close();
});

test("stills of the switch", async () => {
  test.skip(stills === undefined, "CROSSY_STILLS names no folder");
  for (const [name, options] of [
    ["desk", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }],
    ["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }], // prettier-ignore
  ] as const)
    for (const colorScheme of ["light", "dark"] as const) {
      const context = await signedIn({ ...options, colorScheme });
      const page = await context.newPage();
      await page.goto(`${web.url}/settings#sound`);
      await choice(page).scrollIntoViewIfNeeded();
      await page.locator("#sound").evaluate((el) => el.scrollIntoView());
      await settle(page);
      await page.screenshot({ path: `${stills}/switch-${name}-${colorScheme}-off.png` }); // prettier-ignore
      await choice(page).click();
      await settle(page);
      await page.screenshot({ path: `${stills}/switch-${name}-${colorScheme}-on.png` }); // prettier-ignore
      await context.close();
    }
});
