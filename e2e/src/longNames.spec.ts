// People's names are whole on every page (PROTOCOL.md section 12d, "Names"), so the pages that name people
// hold names as long as a name can be, with no place to break, in another script, of one letter and of
// emoji. Held here, in a real browser at the width of a large phone and at a desk: no page scrolls sideways,
// no name runs out over the window's edge, and one too long for its place wraps, or ends in an ellipsis the
// browser drew. The built client as static files, with the few answers it needs from the API given here.
//
// CROSSY_STILLS=<dir> also writes a still of each page there.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

const API = "http://127.0.0.1:9/api";
const DAY = 24 * 60 * 60;
const NOW = Date.parse("2026-12-23T20:00:00Z");
const TOKEN = "Zk3_9-abcdefghijklmnop";
const YOU = "you";

/** The lab's (apps/web/src/demo/hardNames.ts). */
const NAMES = [
  "Wilhelmina Cholmondeley-Featherstone",
  "the quick brown fox",
  "李小龙",
  "X",
  "🦊🌈✨",
  "Bartholomew Featherstonehaugh-Cholmondly",
  "Wolfeschlegelsteinhausenbergerdorff",
  "Priya Raman",
  "Oskar Lindqvist",
  "Maximiliana Konstantinopoulou",
  "Theo Adeyemi",
];
const SIZES = {
  phone: { width: 440, height: 956 },
  desk: { width: 1440, height: 900 },
  tv: { width: 1920, height: 1080 },
} as const;
type Size = keyof typeof SIZES;

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
const stills = process.env["CROSSY_STILLS"];
test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
  if (stills) mkdirSync(stills, { recursive: true });
});
test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

const time = (minutesAgo: number): string =>
  new Date(NOW - minutesAgo * 60_000).toISOString();
const person = (i: number, asked = false) => ({
  userId: i < 0 ? YOU : `p${i}`,
  name: i < 0 ? "Ada" : NAMES[i]!,
  avatarUrl: null,
  slot: i + 1,
  joinedAt: asked ? null : time(9_000 - i),
  asked,
});
/** The reader is the second, so every crew is called by somebody else first. */
const people = (n: number, asked = false) => [
  person(0),
  person(-1),
  ...Array.from({ length: n - 2 }, (_, i) => person(i + 1, asked && i === 0)),
];
const face = (gameId: string, title: string) => ({
  gameId,
  title,
  rows: 5,
  cols: 5,
  mask: ["...##", ".....", ".....", ".....", "##..."],
});
const crewOf = (n: number, on = false) => ({
  crewId: `c${n}`,
  name: null,
  madeBy: "p0",
  canRemove: "p0",
  people: people(n),
  you: { invitations: "on", asked: [] },
  on: on
    ? [
        {
          ...face("g1", "Second Breakfast"),
          startedBy: "p0",
          startedAt: time(4),
          here: ["p0", "p1", "p2"].slice(0, n - 1),
          inRoom: false,
        },
      ]
    : [],
  making: on
    ? [
        {
          waitingRoomId: "w1",
          askedBy: "p0",
          askedAt: time(1),
          size: 15,
          level: "medium",
          words: "a pigeon's five year plan",
          here: ["p0"],
          inRoom: false,
        },
      ]
    : [],
  lastSolvedAt: time(3_000),
});
const brief = ({ crewId, name, people }: ReturnType<typeof crewOf>) => ({
  crewId,
  name,
  people,
});
const CREWS = [crewOf(4, true), crewOf(7), crewOf(5), crewOf(12)];
const INVITATIONS = {
  waiting: [
    {
      kind: "puzzle",
      invitationId: "i1",
      askedAt: time(4),
      askedBy: { userId: "p0", name: NAMES[0], inCrew: true },
      crew: brief(CREWS[0]!),
      fromGameId: null,
      game: { ...face("g1", "Second Breakfast"), here: ["p0", "p1", "p2"] },
      toast: true,
    },
    {
      kind: "wait",
      invitationId: "i3",
      askedAt: time(1),
      askedBy: { userId: "p0", name: NAMES[0], inCrew: true },
      crew: brief(CREWS[1]!),
      fromGameId: null,
      game: null,
      wait: {
        waitingRoomId: "w2",
        size: 15,
        level: "medium",
        words: "a pigeon's five year plan",
        here: ["p0", "p1", "p2"],
      },
      toast: true,
    },
  ],
  passed: [],
  ended: [
    {
      kind: "puzzle",
      invitationId: "i2",
      askedAt: time(400),
      askedBy: { userId: "p5", name: NAMES[5], inCrew: true },
      crew: brief(CREWS[1]!),
      fromGameId: null,
      game: { ...face("g2", "Slow Burn"), here: null },
      how: "solved",
      solve: { seconds: 2460, by: ["p0", "p1", "p5"], others: 0 },
    },
  ],
  notices: [],
};
const WAIT = {
  waitingRoomId: "w1",
  link: `https://crossy.party/slop/${TOKEN}`,
  host: "p0",
  people: [person(0), person(-1), person(1), person(2), person(5)].map(
    ({ userId, name, avatarUrl }, i) => ({
      userId,
      name,
      avatarUrl,
      here: i !== 3,
      start: null,
    }),
  ),
  ask: {
    askId: "a1",
    state: "words",
    why: null,
    ahead: 0,
    words: "a pigeon's five year plan",
    wordsPrivate: false,
    namesSomeone: false,
    title: null,
    idea: null,
    turned: null,
    tries: [],
    mask: null,
    entries: null,
    size: 9,
    level: "medium",
    askedAt: time(1),
    usuallySeconds: 90,
  },
  gameId: null,
  crew: brief(crewOf(12)),
};
/** With both fields, as the API sends them. */
const linkPeople = [0, 1, 2, 5].map((i, slot) => ({
  name: NAMES[i],
  firstName: NAMES[i],
  slot,
}));

const ANSWERS: Record<string, unknown> = {
  "/me": {
    userId: YOU,
    displayName: "Ada",
    isAnonymous: false,
    avatarUrl: null,
    needsName: false,
    reactionSet: null,
    features: ["crews", "slop", "slopmaking"],
  },
  "/games": { games: [] },
  "/puzzles": {
    puzzles: [
      {
        puzzleId: "z1",
        title: "Second Breakfast",
        author: null,
        rows: 5,
        cols: 5,
        createdAt: time(60),
        mask: ["...##", ".....", ".....", ".....", "##..."],
      },
    ],
  },
  "/crews": { crews: CREWS },
  ...Object.fromEntries(
    CREWS.map((crew) => [
      `/crews/${crew.crewId}`,
      {
        crew,
        link: `https://crossy.party/crew/${TOKEN}`,
        games: [
          {
            ...face("g9", "Small Hours"),
            completedAt: time(3_000),
            seconds: 2460,
            by: crew.people.map(({ userId }) => userId),
            others: 0,
            open: true,
          },
        ],
        nextBefore: null,
      },
    ]),
  ),
  "/invitations": INVITATIONS,
  [`/crews/link/${TOKEN}`]: { name: null, people: linkPeople, full: false },
  [`/slop/link/${TOKEN}`]: {
    state: "waiting",
    host: NAMES[0],
    people: linkPeople.map(({ name }) => name),
    title: null,
    words: "a pigeon's five year plan",
    wordsPrivate: false,
  },
  "/slop/rooms/w1": WAIT,
};

async function open(
  path: string,
  size: Size,
  {
    signedIn = true,
    storage = {} as Record<string, string>,
    answers = {} as Record<string, unknown>,
  } = {},
): Promise<Page> {
  const now = Math.floor(Date.now() / 1000);
  const session = {
    access_token: "token",
    refresh_token: "unused",
    token_type: "bearer",
    expires_in: DAY,
    expires_at: now + DAY,
    user: {
      id: YOU,
      aud: "authenticated",
      is_anonymous: false,
      app_metadata: {},
      user_metadata: {},
    },
  };
  const kept = {
    ...(signedIn && { "sb-127-auth-token": JSON.stringify(session) }),
    ...storage,
  };
  const context = await browser.newContext({
    ...PINNED,
    viewport: SIZES[size],
    deviceScaleFactor: size === "phone" ? 2 : 1,
    reducedMotion: "reduce",
    storageState: {
      cookies: [],
      origins: [
        {
          origin: web.url,
          localStorage: Object.entries(kept).map(([name, value]) => ({
            name,
            value,
          })),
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
    const path = new URL(route.request().url()).pathname.slice("/api".length);
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "*",
    };
    if (route.request().method() !== "GET")
      return route.fulfill({ status: 204, headers });
    const json = answers[path] ?? ANSWERS[path];
    return json === undefined
      ? route.fulfill({ status: 404, headers, json: { error: "NOT_FOUND" } })
      : route.fulfill({ headers, json });
  });
  const page = await context.newPage();
  await page.goto(`${web.url}${path}`);
  return page;
}

/** Text that is on the page and past the window's side, or cut by a box with no ellipsis to say so. */
const runsOut = (page: Page): Promise<string[]> =>
  page.evaluate((names) => {
    const found: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) found.push("the page scrolls");
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = walk.currentNode.textContent ?? "";
      const el = walk.currentNode.parentElement!;
      if (!names.some((name) => text.includes(name))) continue;
      if (!el.checkVisibility({ opacityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      const box = range.getBoundingClientRect();
      if (box.width <= 1) continue;
      let left = box.left;
      let right = box.right;
      let bottom = box.bottom;
      const { top } = box;
      let says = false;
      const strip = el.closest("[data-strip]") !== null;
      for (let at: Element | null = el; at !== null; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (style.clipPath !== "none" || style.position === "fixed") break;
        if (style.overflowX === "visible" && style.overflowY === "visible")
          continue;
        const clip = at.getBoundingClientRect();
        // A row that has not scrolled in yet.
        if (top >= clip.bottom - 1 || bottom <= clip.top + 1) break;
        // On a phone the crews, and who is in a crew's waiting room, are one row that scrolls sideways.
        if (at.matches("[data-strip]")) break;
        says ||=
          style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none";
        const cut =
          left < clip.left - 1 ||
          right > clip.right + 1 ||
          bottom > clip.bottom + 1;
        if (cut && !says) found.push(`${text} is cut`);
        left = Math.max(left, clip.left);
        right = Math.min(right, clip.right);
        bottom = Math.min(bottom, clip.bottom);
      }
      if (!strip && (left < -1 || right > innerWidth + 1))
        found.push(`${text} is past the edge`);
    }
    // Two names on one another, round a table or a board.
    const boxes = [
      ...Array.from(
        document.querySelectorAll(".crew-name-who, .ng-seat-name > span"),
      ),
    ].flatMap((el) => {
      if (!el.checkVisibility()) return [];
      const range = document.createRange();
      range.selectNodeContents(el);
      const [text, own] = [
        range.getBoundingClientRect(),
        el.getBoundingClientRect(),
      ];
      return [
        {
          said: el.textContent,
          left: Math.max(text.left, own.left),
          right: Math.min(text.right, own.right),
          top: own.top,
          bottom: own.bottom,
        },
      ];
    });
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1))
        if (
          a.left < b.right - 1 &&
          b.left < a.right - 1 &&
          a.top < b.bottom - 2 &&
          b.top < a.bottom - 2
        )
          found.push(`${a.said} is on ${b.said}`);
    });
    return found;
  }, NAMES);

async function holds(page: Page, still: string): Promise<void> {
  await settle(page);
  if (stills) await page.screenshot({ path: `${stills}/${still}.png` });
  // The whole of the longest is on the page, whether or not all of it has room.
  await expect(page.getByText(NAMES[0]!).first()).toBeAttached();
  expect(await runsOut(page)).toEqual([]);
  await page.context().close();
}
for (const size of ["phone", "desk"] as const) {
  test(`home, its crews and invitations, on a ${size}`, async () => {
    const page = await open("/", size);
    await expect(page.getByTestId("crew-card").first()).toBeVisible();
    // What a crew is doing is whole as well, under its table or beside it.
    const lines = page.locator("[data-testid=crew-card] [data-line]");
    await expect(lines).toHaveCount(CREWS.length);
    const cut = await lines.evaluateAll((lines) =>
      lines
        .filter(
          (line) =>
            line.scrollWidth > line.clientWidth ||
            line.scrollHeight > line.clientHeight,
        )
        .map((line) => line.textContent),
    );
    expect(cut).toEqual([]);
    await holds(page, `home-${size}`);
  });

  test(`a name in Settings on a ${size}`, async () => {
    const page = await open("/settings", size, {
      answers: {
        "/me": { ...(ANSWERS["/me"] as object), displayName: NAMES[0] },
      },
    });
    const edit = page
      .getByRole("button", { name: "Edit", exact: true })
      .first();
    const [name, press] = await Promise.all([
      page.locator("#profile").getByText(NAMES[0]!).boundingBox(),
      edit.boundingBox(),
    ]);
    // Edit is on the name's row.
    expect(press!.y).toBeLessThan(name!.y + name!.height);
    expect(press!.y + press!.height).toBeGreaterThan(name!.y);
    // And what is under them hardly moves for the field: on a phone by the rows the longest name takes.
    const foot = page.locator("#profile > :last-child");
    const before = (await foot.boundingBox())!.y;
    await edit.click();
    await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
    const moved = Math.abs((await foot.boundingBox())!.y - before);
    expect(moved).toBeLessThanOrEqual(size === "phone" ? 32 : 1);
    await page.getByRole("button", { name: "Cancel" }).click();
    await holds(page, `settings-${size}`);
  });

  for (const crew of CREWS)
    test(`the page of a crew of ${crew.people.length} on a ${size}`, async () => {
      const page = await open(`/crews/${crew.crewId}`, size);
      await expect(page.getByText("Small Hours").first()).toBeVisible();
      await holds(page, `crew-${crew.people.length}-${size}`);
    });

  test(`a crew's link, signed out, on a ${size}`, async () => {
    const page = await open(`/crew/${TOKEN}`, size, { signedIn: false });
    await expect(page.locator(".crew-name").first()).toBeVisible();
    await holds(page, `crew-link-${size}`);
  });

  test(`New game with a crew on a ${size}`, async () => {
    const page = await open("/new?crew=c4", size);
    await expect(
      page.getByRole("button", { name: "Start game", exact: true }),
    ).toBeVisible();
    await holds(page, `new-game-${size}`);
  });

  test(`asking Slop for a crew on a ${size}`, async () => {
    const page = await open("/slop?crew=c4", size);
    const words = page.getByLabel("What should the puzzle be about?");
    await words.click();
    await words.pressSequentially("a pigeon's five year plan");
    // On a phone the poster has the page until Next.
    if (size === "phone")
      await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Make the puzzle" }),
    ).toBeVisible();
    await holds(page, `slop-ask-${size}`);
  });

  test(`Slop's link, signed out, on a ${size}`, async () => {
    const page = await open(`/slop/${TOKEN}`, size, { signedIn: false });
    await expect(page.locator(".slop-company")).toBeVisible();
    await holds(page, `slop-link-${size}`);
  });

  test(`Slop's waiting room on a ${size}`, async () => {
    const page = await open(`/slop/${TOKEN}`, size, {
      storage: {
        "crossy-slop": JSON.stringify({
          you: YOU,
          rooms: [{ roomId: "w1", token: TOKEN, mine: false }],
        }),
      },
    });
    await expect(page.locator(".slop-people")).toBeVisible();
    await holds(page, `slop-room-${size}`);
  });
}

const TV = [
  ["lobby", "drive=0&lobby=1", ".tv-name"],
  ["roll", "drive=0", ".tv-roll-clue"],
  ["screening", "screening=1&word=6D", ".tv-page-name"],
  ["replay", "screening=1", ".tv-cast-name"],
] as const;
for (const [name, query, shown] of TV)
  test(`the TV's ${name}`, async () => {
    const page = await open(
      `/?demo=party-tv&chrome=0&names=hard&${query}`,
      "tv",
      { signedIn: false },
    );
    await expect(page.locator(shown).first()).toBeVisible();
    await holds(page, `tv-${name}`);
  });
