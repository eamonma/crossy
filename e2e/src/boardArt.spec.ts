// A maker's picture on the board, in a real browser: letters keep their contrast over a dark picture and a
// coloured one, by day and by night; the picture shows on black squares and through bare ones, and under
// nothing that says where people are; a press goes through it; Plain grid takes it off this screen and is
// remembered; and a picture that does not come leaves no broken mark.
//
// No backend. Every picture is drawn here. CROSSY_STILLS=<dir> also writes a still of each room.

import { mkdirSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { beenBefore, live } from "./room";
import { frames, PINNED, settle } from "./settle";

const API = "http://127.0.0.1:9/api";
const WS = "ws://127.0.0.1:9/ws";
const ROOM = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f";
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
  desk: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
};
const stills = process.env["CROSSY_STILLS"];

/* ---- The puzzle and its people ---- */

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
const SIDE = MASK.length;
const isBlack = (cell: number): boolean =>
  MASK[Math.floor(cell / SIDE)]![cell % SIDE] === "#";
const blocks = Array.from({ length: SIDE * SIDE }, (_, cell) => cell).filter(
  isBlack,
);
const WORDS = [
  "Way over the water",
  "It gathers no moss",
  "Bank deposit",
  "Heron's lunch",
  "Current event",
  "Dry spell's opposite",
  "Skipping need",
  "What still waters do",
];
/** Something to read by every number: the page finds the words itself. */
const listed = Array.from({ length: 80 }, (_, i) => ({
  number: i + 1,
  text: WORDS[(i * 5) % WORDS.length]!,
  cellIndices: [],
}));
const CLUES = { across: listed, down: [...listed].reverse() };
const [ME, ANA, KOFI, YUKI] = [1, 2, 3, 4].map(
  (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`,
) as [string, string, string, string];
const PEOPLE = [
  { userId: ME, displayName: "Ada", color: "#3e63dd", cell: 0 },
  { userId: ANA, displayName: "Ana", color: "#d6409f", cell: 95 },
  { userId: KOFI, displayName: "Kofi", color: "#30a46c", cell: 140 },
  { userId: YUKI, displayName: "Yuki", color: "#f76b15", cell: 207 },
] as const;

const SEAT = { gameId: ROOM, seatId: "s1", token: "s".repeat(43) };

/* ---- Pictures, in the board's own squares ---- */

type Rgba = readonly [r: number, g: number, b: number, a: number];
type Paint = (x: number, y: number) => Rgba;
/** Pixels in a square, and the line round the board that a picture covers as well. */
const FINE = 32;
const LINE = 0.125;
const FRAME = { x: -LINE, y: -LINE, w: SIDE + 2 * LINE, h: SIDE + 2 * LINE };

function draw(paint: Paint): Buffer {
  const side = Math.round(FRAME.w * FINE);
  const rows = Buffer.alloc(side * (1 + side * 4));
  for (let y = 0; y < side; y += 1)
    for (let x = 0; x < side; x += 1)
      rows.set(
        paint((x + 0.5) / FINE - LINE, (y + 0.5) / FINE - LINE).map((v) =>
          Math.max(0, Math.min(255, Math.round(v))),
        ),
        y * (1 + side * 4) + 1 + x * 4,
      );
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const whole = Buffer.alloc(body.length + 8);
    whole.writeUInt32BE(data.length, 0);
    body.copy(whole, 4);
    whole.writeUInt32BE(crc32(body), body.length + 4);
    return whole;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 6], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const CLEAR: Rgba = [0, 0, 0, 0];
const noise = (x: number, y: number): number => {
  const wild = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return wild - Math.floor(wild);
};
/** A river over the open squares, and stepping stones where the black ones are. */
const river: Paint = (x, y) => {
  const cell = Math.floor(y) * SIDE + Math.floor(x);
  const inGrid = x >= 0 && y >= 0 && x < SIDE && y < SIDE;
  const off = Math.abs(y - (7.4 + 3.6 * Math.sin(x / 2.3)));
  if (inGrid && isBlack(cell)) {
    const [u, v] = [x - Math.floor(x) - 0.5, y - Math.floor(y) - 0.5];
    const edge = Math.max(0, (Math.hypot(u, v) - 0.42) * 6);
    const light = 1 - (u + v) * 0.55 - edge * 0.5;
    const grain = noise(Math.floor(x * 9), Math.floor(y * 9)) * 14;
    const moss = Math.max(0, 1 - off / 3);
    return [
      (84 - 34 * moss) * light + grain,
      (96 + 18 * moss) * light + grain,
      (112 - 46 * moss) * light + grain,
      255,
    ];
  }
  if (off > 1.5) return CLEAR;
  const ripple = Math.sin(x * 5 + Math.sin(y * 3) * 2) > 0.86 ? 46 : 0;
  return [
    44 + ripple,
    128 + ripple,
    196 + ripple,
    118 * Math.min(1, (1.5 - off) * 4),
  ];
};
const night: Paint = (x, y) =>
  noise(Math.floor(x * 7), Math.floor(y * 7)) > 0.993
    ? [255, 244, 214, 255]
    : [14, 16, 36 + y * 2, 255];
const awning: Paint = (x, y) =>
  Math.floor((x + y) / 1.5) % 2 === 0
    ? [196, 30, 46, 255]
    : [244, 186, 40, 255];
const PICTURES = { river, night, awning };
type Name = keyof typeof PICTURES;
const HASH: Record<Name, string> = {
  river: "a1".repeat(32),
  night: "b2".repeat(32),
  awning: "c3".repeat(32),
};
const drawn = new Map<Name, Buffer>();

/* ---- The room ---- */

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
  for (const name of Object.keys(PICTURES) as Name[])
    drawn.set(name, draw(PICTURES[name]));
  if (stills) mkdirSync(stills, { recursive: true });
});
test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

interface Room {
  readonly page: Page;
  /** The pictures it asked for, and what it came with. */
  readonly asked: { readonly path: string; readonly by: string | undefined }[];
}
async function room(
  picture: Name,
  {
    size = "desk",
    dark = false,
    comes = true,
    tv = false,
  }: {
    size?: keyof typeof SIZES;
    dark?: boolean;
    comes?: boolean;
    /** The room's TV, which reads as a screen's seat and not as a person. */
    tv?: boolean;
  } = {},
): Promise<Room> {
  const context = await browser.newContext({
    ...PINNED,
    ...SIZES[size],
    colorScheme: dark ? "dark" : "light",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const asked: { path: string; by: string | undefined }[] = [];
  const b64 = (x: unknown) =>
    Buffer.from(JSON.stringify(x)).toString("base64url");
  const token = `${b64({ alg: "ES256" })}.${b64({ sub: ME, exp: 4102444800 })}.sig`;
  const role = (userId: string) => (userId === ME ? "host" : "solver");
  await page.route(`${API}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === `/api/games/${ROOM}`)
      return route.fulfill({
        headers: HEADERS,
        json: {
          puzzle: {
            rows: SIDE,
            cols: SIDE,
            blocks,
            circles: [],
            clues: CLUES,
            art: [
              { picture: HASH[picture], alt: "A picture", frame: FRAME },
              // Drawn by something this page has never heard of.
              { alt: null, frame: FRAME, kit: "confetti" },
            ],
          },
          members: PEOPLE.map(({ userId }) => ({
            userId,
            role: role(userId),
            joinedAt: "2026-12-16T11:00:00.000Z",
          })),
          session: { ws: WS },
          name: "Tuesday",
          inviteCode: "ABCDEFGH",
          puzzleTitle: "Stepping Stones",
          puzzleAuthor: "Ada Vale",
        },
      });
    if (pathname.includes("/pictures/") && route.request().method() === "GET") {
      asked.push({
        path: pathname,
        by: route.request().headers()["authorization"],
      });
      if (comes)
        return route.fulfill({
          headers: { ...HEADERS, "content-type": "image/png" },
          body: drawn.get(picture)!,
        });
    }
    return route.fulfill({ status: 404, headers: HEADERS, json: {} });
  });
  await page.routeWebSocket(WS, (ws) => {
    ws.onMessage((message) => {
      if ((JSON.parse(String(message)) as { type: string }).type !== "hello")
        return;
      const by = [ME, ANA, KOFI, YUKI];
      ws.send(
        JSON.stringify({
          type: "welcome",
          protocolVersion: 1,
          self: tv
            ? { kind: "screen", seatId: SEAT.seatId }
            : { userId: ME, role: "host" },
          board: {
            seq: 40,
            status: "ongoing",
            firstFillAt: "2026-12-16T11:00:00.000Z",
            completedAt: null,
            abandonedAt: null,
            // Two squares in three have a letter, and some of those are in pencil.
            cells: Array.from({ length: SIDE * SIDE }, (_, cell) =>
              isBlack(cell) || cell % 3 === 1
                ? { v: null, by: null }
                : {
                    v: "ETAOINSHRDLU"[cell % 12],
                    by: by[cell % 4],
                    ...(cell % 7 === 0 && { p: true }),
                  },
            ),
            checkedWrongCells: [],
            checkCount: 0,
            checkVote: null,
            participants: PEOPLE.map(({ userId, displayName, color }) => ({
              userId,
              displayName,
              avatarUrl: null,
              color,
              role: role(userId),
              connected: true,
            })),
            cursors: PEOPLE.slice(1).map(({ userId, cell }) => ({
              userId,
              cell,
              direction: "across",
            })),
            recentCommandIds: [],
            stats: null,
          },
        }),
      );
    });
  });
  await beenBefore(page, ROOM);
  if (tv)
    await page.addInitScript(
      (seat) => localStorage.setItem("crossy.tv.seat", seat),
      JSON.stringify(SEAT),
    );
  const api = `api=${encodeURIComponent(API)}`;
  await page.goto(
    tv
      ? `${web.url}/tv?${api}&ws=${encodeURIComponent(WS)}`
      : `${web.url}/game/${ROOM}?${api}&token=${encodeURIComponent(token)}`,
  );
  if (tv) {
    await expect(picturesOn(page).first()).toBeAttached();
    return { page, asked };
  }
  await live(page);
  if (comes) await expect(picturesOn(page)).toHaveCount(1);
  await settle(page);
  return { page, asked };
}
const picturesOn = (page: Page) => page.locator("[data-art-under] image");
const still = async (page: Page, name: string): Promise<void> => {
  if (stills) await page.screenshot({ path: `${stills}/${name}.png` });
};
/** Your own panel, where the switch is. */
const plainGrid = (page: Page) =>
  page.getByRole("switch", { name: "Plain grid" });
const openPanel = (page: Page) => page.locator("[data-part=self]").click();

/** The least contrast that ink has with what is painted beside it, over every square that shows the
 * picture and has a letter in ink: read off the screen, at either side of the letter and clear of it.
 * But for one point in fifty: a star is no reason to hide the sky (apps/web/src/art/veil.ts). */
async function leastContrast(page: Page): Promise<number> {
  const shot = await page.locator("svg.board").screenshot();
  return page.evaluate(
    async ({ png, side }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const paint = canvas.getContext("2d")!;
      const read = (x: number, y: number) => [
        ...paint.getImageData(x, y, 1, 1).data,
      ];
      const light = (rgb: readonly number[]): number => {
        const [r, g, b] = rgb.slice(0, 3).map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const board = document.querySelector("svg.board")!;
      paint.fillStyle = getComputedStyle(board).getPropertyValue("--letter");
      paint.fillRect(0, 0, 1, 1);
      const ink = light(read(0, 0));
      paint.drawImage(image, 0, 0);
      const square = image.naturalWidth / side;
      const found: number[] = [];
      for (const g of Array.from(board.querySelectorAll("g[data-over-art]"))) {
        const letter = g.querySelector(".cell-letter");
        if (letter === null || letter.getAttribute("fill")!.includes("pencil"))
          continue;
        const cell = Number(g.getAttribute("data-cell"));
        const [left, top] = [cell % side, Math.floor(cell / side)];
        for (const across of [0.07, 0.93])
          for (const down of [0.5, 0.7]) {
            const ground = light(
              read((left + across) * square, (top + down) * square),
            );
            const [high, low] = [Math.max(ink, ground), Math.min(ink, ground)];
            found.push((high + 0.05) / (low + 0.05));
          }
      }
      found.sort((a, b) => a - b);
      return found[Math.floor(found.length * 0.02)]!;
    },
    { png: shot.toString("base64"), side: SIDE },
  );
}

/* ---- What must hold ---- */

for (const dark of [false, true])
  for (const picture of Object.keys(PICTURES) as Name[])
    test(`letters keep their contrast over the ${picture}, by ${dark ? "night" : "day"}`, async () => {
      const { page } = await room(picture, { dark });
      // A frame or two after the picture comes, it is measured and the veil is set.
      await expect.poll(() => leastContrast(page)).toBeGreaterThan(4.4);
      const veil = await page
        .locator("[data-art-veil]")
        .getAttribute("fill-opacity", { timeout: 1000 })
        .catch(() => null);
      // One that nobody would struggle to read through is not held back at all, or barely.
      const easy = dark ? picture === "night" : picture === "river";
      expect(Number(veil ?? 0)).toBeLessThan(easy ? 0.3 : 0.75);
      await still(page, `${picture}-${dark ? "night" : "day"}`);
      await page.context().close();
    });

for (const size of ["phone", "desk"] as const)
  for (const dark of [false, true])
    test(`a room with a picture, on a ${size} by ${dark ? "night" : "day"}, and with Plain grid on`, async () => {
      const { page, asked } = await room("river", { size, dark });
      const name = `room-${size}-${dark ? "night" : "day"}`;
      await still(page, name);

      // Asked for once, as somebody who is in the room, and never by a public address.
      expect(asked).toEqual([
        {
          path: `/api/games/${ROOM}/pictures/${HASH.river}`,
          by: expect.stringMatching(/^Bearer /) as unknown as string,
        },
      ]);
      // Whoever cannot see it hears the maker's words.
      await expect(page.locator("svg.board")).toHaveAccessibleDescription(
        "A picture",
      );
      // A press goes through the picture to its square.
      await page.locator('[data-square="16"]').click();
      await expect(
        page.locator('g[data-cell="16"] .cell-ground'),
      ).toHaveAttribute("fill", "var(--cell-current)");

      await openPanel(page);
      await plainGrid(page).click();
      await expect(picturesOn(page)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await settle(page);
      await still(page, `${name}-plain`);

      // Kept on this browser: the room opened again asks for no picture.
      await page.reload();
      await live(page);
      await settle(page);
      await expect(picturesOn(page)).toHaveCount(0);
      expect(asked).toHaveLength(1);
      await openPanel(page);
      await plainGrid(page).click();
      await expect(picturesOn(page)).toHaveCount(1);
      await page.context().close();
    });

test("the room's TV draws the picture, and reads it as its own seat", async () => {
  const { page, asked } = await room("river", { tv: true, dark: true });
  await still(page, "tv");
  for (const { by } of asked) expect(by).toBe(`Seat ${SEAT.token}`);
  expect(asked.length).toBeGreaterThan(0);
  await page.context().close();
});

test("a picture that does not come leaves the plain grid, and no broken mark", async () => {
  const { page, asked } = await room("river", { comes: false });
  await expect.poll(() => asked.length).toBe(1);
  await frames(page, 5);
  await expect(page.locator("[data-art-under]")).toHaveCount(0);
  await expect(page.locator("svg.board image")).toHaveCount(0);
  await expect(page.locator('g[data-cell="4"] .cell-ground')).toHaveAttribute(
    "style",
    "cursor: default;",
  );
  await page.context().close();
});
