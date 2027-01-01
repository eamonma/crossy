// Puzzle files on the website, in a real browser: a mixed set dropped and chosen at once, each line naming
// its file, and a maker's note in the room, closed until it is opened. The bytes are the vectors'
// (vectors/puzzle-files/), sent as the page sends them; the API's answers are given here, from what the
// vectors say of each file.
//
// No backend. CROSSY_STILLS=<dir> also writes a still of each page there.

import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { beenBefore, live } from "./room";
import { PINNED, settle } from "./settle";
import { SESSION_KEY, sessionOf } from "./signedIn";

const API = "http://127.0.0.1:9/api";
const WS = "ws://127.0.0.1:9/ws";
const ROOM = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f";
const SELF = "11111111-1111-4111-8111-111111111111";
const HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};
const SIZES: Record<string, BrowserContextOptions> = {
  phone: {
    viewport: { width: 440, height: 956 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  desk: { viewport: { width: 1440, height: 900 } },
};
const stills = process.env["CROSSY_STILLS"];

interface Vector {
  readonly name: string;
  readonly file?: string;
  readonly document?: unknown;
  readonly expect: {
    readonly error?: string;
    readonly title?: string;
    readonly puzzle?: { readonly note?: string };
    readonly leftOut?: readonly string[];
  } & Record<string, unknown>;
}
const vectors = (format: string): Vector[] =>
  JSON.parse(
    readFileSync(
      new URL(`../../vectors/puzzle-files/${format}.json`, import.meta.url),
      "utf8",
    ),
  ) as Vector[];
const PUZ = vectors("puz");
const IPUZ = vectors("ipuz");
const named = (all: readonly Vector[], start: string): Vector =>
  all.find((one) => one.name.startsWith(start))!;

interface Sent {
  readonly name: string;
  readonly bytes: string;
}
const puz = (name: string, vector: string): Sent => ({
  name,
  bytes: named(PUZ, vector).file!,
});
const text = (name: string, some: string): Sent => ({
  name,
  bytes: Buffer.from(some).toString("base64"),
});
const ipuz = (name: string, vector: string): Sent =>
  text(name, JSON.stringify(named(IPUZ, vector).document));
const MIXED: readonly Sent[] = [
  puz("small-hours.puz", "a plain file"),
  puz("saturday.puz", "locked answers"),
  puz("mail-attachment.puz", "cut short in its third clue"),
  ipuz("four-seasons.ipuz", "two colours are one shade"),
  ipuz("nine-by-nine.ipuz", "another kind of puzzle: sudoku"),
  text("scan-of-the-paper.pdf", "%PDF-1.7"),
];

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
const still = async (page: Page, name: string): Promise<void> => {
  if (!stills) return;
  await settle(page);
  await page.screenshot({ path: `${stills}/${name}.png` });
};

/** The page for somebody signed in, and every body it posted to /puzzles. */
async function open(
  path: string,
  size: string,
  puzzles: object[],
): Promise<{ page: Page; posted: { format: string; document: string }[] }> {
  const posted: { format: string; document: string }[] = [];
  const context = await browser.newContext({
    ...PINNED,
    ...SIZES[size],
    reducedMotion: "reduce",
    storageState: {
      cookies: [],
      origins: [
        {
          origin: web.url,
          localStorage: [
            {
              name: SESSION_KEY,
              value: sessionOf({ userId: SELF, token: "token" }),
            },
          ],
        },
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
    const request = route.request();
    const at = new URL(request.url()).pathname.slice("/api".length);
    const answer = (json: object, status = 200) =>
      route.fulfill({ status, headers: HEADERS, json });
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: HEADERS });
    if (at === "/me")
      return answer({
        userId: SELF,
        displayName: "Ada",
        isAnonymous: false,
        avatarUrl: null,
        needsName: false,
        reactionSet: null,
        features: [],
      });
    if (at === "/games") return answer({ games: [] });
    if (at === "/puzzles" && request.method() === "GET")
      return answer({ puzzles });
    if (at === "/puzzles") {
      const body = request.postDataJSON() as (typeof posted)[number];
      posted.push(body);
      const found = [...PUZ, ...IPUZ].find(
        (one) =>
          (one.file ?? JSON.stringify(one.document ?? null)) === body.document,
      )!;
      const { error, title, leftOut, ...facts } = found.expect;
      if (error !== undefined) return answer({ error, ...facts }, 422);
      const puzzleId = `p${posted.length}`;
      puzzles.unshift({
        puzzleId,
        createdAt: new Date(Date.now() + posted.length).toISOString(),
        rows: 3,
        cols: 3,
        features: null,
        title: found === named(IPUZ, "two colours") ? "Four Seasons" : title,
        author: "Ada Vale",
        mask: ["...", ".#.", "..."],
      });
      return answer(
        { puzzleId, puzzle: {}, ...(leftOut!.length > 0 && { leftOut }) },
        201,
      );
    }
    return answer({ error: "NOT_FOUND" }, 404);
  });
  const page = await context.newPage();
  await page.goto(`${web.url}${path}`);
  return { page, posted };
}

const drop = (page: Page, files: readonly Sent[]) =>
  page.evaluate((files) => {
    const dataTransfer = new DataTransfer();
    for (const { name, bytes } of files)
      dataTransfer.items.add(
        new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], name),
      );
    for (const kind of ["dragover", "drop"])
      document.body.dispatchEvent(
        new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer }),
      );
  }, files);

for (const size of Object.keys(SIZES)) {
  test(`on a ${size}, a mixed set: the good ones are added, and each other line names its file and what is wrong`, async () => {
    const { page, posted } = await open("/new", size, []);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Add your first puzzle",
    );
    await still(page, `drop-${size}-empty`);
    // Only refusals first: the empty board stays, and says so on itself.
    await drop(page, MIXED.slice(1, 3));
    const news = page.getByRole("alert");
    await expect(news).toContainText("No puzzles added");
    await expect(news.getByRole("listitem")).toHaveText([
      /^saturday\.puz\s*The answers are locked\./,
      /^mail-attachment\.puz\s*The file stops after 2 clues\./,
    ]);
    await still(page, `drop-${size}-refused`);

    if (size === "desk") await drop(page, MIXED);
    else
      await page.locator("input[type=file]").setInputFiles(
        MIXED.map(({ name, bytes }) => ({
          name,
          mimeType: "application/octet-stream",
          buffer: Buffer.from(bytes, "base64"),
        })),
      );
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Small Hours",
    );
    await expect(news).toContainText("2 puzzles added · 4 files not added");
    await expect(news.getByRole("listitem")).toHaveText([
      /^saturday\.puz/,
      /^mail-attachment\.puz/,
      /^nine-by-nine\.ipuz\s*The file is a sudoku\./,
      /^scan-of-the-paper\.pdf\s*Crossy can’t open \.pdf files\./,
      /^four-seasons\.ipuz\s*Added without the different colours of squares\./,
    ]);
    // Every byte came as it is in the file, and the PDF never left the browser.
    expect(posted.slice(2).map((one) => one.document)).toEqual(
      MIXED.filter((one) => !one.name.endsWith(".pdf")).map(
        ({ name, bytes }) =>
          name.endsWith(".puz")
            ? bytes
            : Buffer.from(bytes, "base64").toString("utf8"),
      ),
    );
    // Nothing runs out of the page, and Start game can be reached.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await expect(
      page.getByRole("button", { name: "Start game", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await still(page, `drop-${size}-mixed`);
    await page.getByRole("button", { name: "Close the list of files" }).click();
    await expect(news).toHaveCount(0);
    await page.context().close();
  });

  test(`on a ${size}, a maker's note is there from the start and closed until it is opened`, async () => {
    const context = await browser.newContext({
      ...PINNED,
      ...SIZES[size],
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const { puzzle } = named(PUZ, "the notepad is the note").expect;
    const b64 = (x: unknown) =>
      Buffer.from(JSON.stringify(x)).toString("base64url");
    const token = `${b64({ alg: "ES256" })}.${b64({ sub: SELF, exp: 4102444800 })}.sig`;
    await page.route(`${API}/**`, (route) =>
      new URL(route.request().url()).pathname === `/api/games/${ROOM}`
        ? route.fulfill({
            headers: HEADERS,
            json: {
              puzzle,
              members: [
                {
                  userId: SELF,
                  role: "host",
                  joinedAt: "2026-12-16T11:00:00.000Z",
                },
              ],
              session: { ws: WS },
              name: "Small Hours",
              inviteCode: "ABCDEFGH",
              puzzleTitle: "Small Hours",
              puzzleAuthor: "Ada Vale",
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
              seq: 0,
              status: "ongoing",
              firstFillAt: null,
              completedAt: null,
              abandonedAt: null,
              cells: Array.from({ length: 9 }, () => ({ v: null, by: null })),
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
    const note = page
      .getByRole("button", { name: "Note from the maker" })
      .filter({ visible: true });
    await expect(note).toHaveCount(1);
    await expect(page.getByText("Read the circles last.")).toHaveCount(0);
    await still(page, `note-${size}-closed`);
    await note.click();
    await expect(page.getByText("Read the circles last.")).toBeVisible();
    await expect(page.getByText("Thank you to T.J. & Co.")).toBeVisible();
    await still(page, `note-${size}-open`);
    await page.keyboard.press("Escape");
    if (size === "desk")
      await expect(page.getByText("© 2026 Ada Vale")).toBeVisible();
    await context.close();
  });
}
