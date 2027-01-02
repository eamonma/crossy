// People's pictures on the party TV, on the built client's `?demo=party-tv` lab: the production TV fed the
// snapshots a session would send. No backend.
//
//   - in the lobby and in a finished room at rest, a picture leaves a rim of its person's colour round it,
//     and with no picture, or one that failed, the face is its colour and initial, the same size;
//   - each way a face in the strip is lit keeps its look over a picture (strip.ts Glow);
//   - during a check vote, a face still to vote is its initial in a dashed ring, its picture away until
//     its person votes;
//   - with reduced motion, a letter put over another is seen once its flash is over.
//
// With TV_STILLS set to a folder, each state is captured at 1920 by 1080, with pictures and with none.

import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
const STILLS = process.env["TV_STILLS"];

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser(["--disable-audio-output"]);
});

test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

/** A drawn picture, nobody's: hills under a sun. */
const picture = (sky: string, hill: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="${sky}"/><circle cx="62" cy="34" r="13" fill="#fff4d6"/><path d="M0 70Q26 40 52 66T96 58V96H0Z" fill="${hill}"/></svg>`,
  )}`;

/** In room order. Bo has no picture and Cy's does not load. */
const PEOPLE = [
  { id: "ada", name: "Ada", avatarUrl: picture("#8fb8c9", "#2f4b3c") },
  { id: "bo", name: "Bo", avatarUrl: null },
  { id: "cy", name: "Cy", avatarUrl: "data:image/png;base64,AAAA" },
  { id: "dee", name: "Dee", avatarUrl: picture("#d9c7a8", "#6b4a3a") },
  { id: "eve", name: "Eve", avatarUrl: picture("#c4cbd3", "#3a4560") },
] as const;
const IDS = PEOPLE.map((p) => p.id);
const CELLS = 15 * 15;

type State = "lobby" | "vote" | "rest";

/** The room's snapshot in this state (PROTOCOL.md section 4). In the vote Ada asked, Dee said to keep
 * solving, and everyone else is still to vote. */
function snapshot(state: State, pictures: boolean) {
  const started = Date.now() - 20 * 60_000;
  return {
    type: "sync",
    board: {
      seq: 10,
      status: state === "rest" ? "completed" : "ongoing",
      firstFillAt: state === "lobby" ? null : new Date(started).toISOString(),
      completedAt:
        state === "rest" ? new Date(started + 900_000).toISOString() : null,
      abandonedAt: null,
      cells: Array.from({ length: CELLS }, (_, i) =>
        state === "rest" || (state === "vote" && i < 60)
          ? {
              v: String.fromCharCode(65 + ((i * 7) % 26)),
              by: IDS[i % IDS.length],
            }
          : { v: null, by: null },
      ),
      checkedWrongCells: [],
      checkCount: 0,
      checkVote:
        state === "vote"
          ? {
              openedSeq: 10,
              by: "ada",
              electorate: IDS,
              approvals: ["ada"],
              rejections: ["dee"],
              needed: 3,
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            }
          : null,
      participants: PEOPLE.map((p, i) => ({
        userId: p.id,
        displayName: p.name,
        avatarUrl: pictures ? p.avatarUrl : null,
        color: `#${(i * 2).toString(16).padStart(6, "0")}`,
        role: i === 0 ? "host" : "solver",
        connected: true,
      })),
      cursors: [],
      recentCommandIds: [],
      stats: null,
    },
  };
}

interface Lab {
  partyTvLab?: { receive(frame: unknown): void };
}

async function tv(state: State, pictures = true): Promise<Page> {
  const page = await browser.newPage({
    ...PINNED,
    viewport: { width: 1920, height: 1080 },
    reducedMotion: "reduce",
  });
  await page.goto(`${web.url}/?demo=party-tv&chrome=0&drive=0&lobby=1`);
  await expect(page.locator(".tv-person").first()).toBeVisible();
  await page.evaluate(
    (frame) => (window as Lab).partyTvLab!.receive(frame),
    snapshot(state, pictures),
  );
  await expect(page.locator(".tv")).toHaveAttribute("data-phase", state);
  await expect(page.getByText("Ada", { exact: true }).first()).toBeVisible();
  await settle(page);
  if (STILLS !== undefined)
    await page.screenshot({
      path: `${STILLS}/${state}-${pictures ? "pictures" : "none"}.png`,
    });
  return page;
}

const stripFace = (page: Page, name: string): Locator =>
  page
    .locator(".tv-person")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator(".tv-face");
const rollFace = (page: Page, name: string): Locator =>
  page
    .locator(".tv-roll-row")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator(".tv-roll-face");

/** How a face is drawn: its size, its colours, and how much of its colour stands on each side of the
 * picture as a share of the face, null with no picture shown. */
const drawn = (face: Locator) =>
  face.evaluate((el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const img = el.querySelector("img");
    const shown = img?.checkVisibility() ? img.getBoundingClientRect() : null;
    const share = (px: number) => Math.round((px / box.width) * 100);
    return {
      initial: el.textContent,
      width: box.width,
      height: box.height,
      ground: style.backgroundColor,
      ink: style.color,
      border: style.borderTopStyle,
      round: img === null ? null : getComputedStyle(img).borderRadius,
      rim:
        shown === null
          ? null
          : [
              share(shown.left - box.left),
              share(shown.top - box.top),
              share(box.right - shown.right),
              share(box.bottom - shown.bottom),
            ],
    };
  });

const CLEAR = "rgba(0, 0, 0, 0)";

for (const state of ["lobby", "rest"] as const)
  test(`PROTOCOL.md section 4: in the ${state === "lobby" ? "lobby" : "finished room"} a picture keeps a rim of its person's colour, and no picture is the initial`, async () => {
    const page = await tv(state);
    const bare = await tv(state, false);
    for (const { name } of PEOPLE) {
      const face = await drawn(stripFace(page, name));
      const without = await drawn(stripFace(bare, name));
      const pictured = name !== "Bo" && name !== "Cy";
      expect(face.rim, name).toEqual(pictured ? [9, 9, 9, 9] : null);
      if (pictured) expect(face.round, name).toBe("999px");
      expect(face.ground, name).not.toBe(CLEAR);
      // Everything but the picture is as it is with none: nothing moves when one arrives.
      expect({ ...face, rim: null, round: null }, name).toEqual(without);
    }
    await page.close();
    await bare.close();
  });

test("each way a face in the strip is lit keeps its look over a picture", async () => {
  const page = await tv("lobby");
  const person = page.locator(".tv-person").first();
  const face = person.locator(".tv-face");
  const look = async (glow: string) => {
    await person.evaluate((el, g) => el.setAttribute("data-glow", g), glow);
    await settle(page);
    return {
      ...(await drawn(face)),
      glows: await face.evaluate(
        (el) => getComputedStyle(el).boxShadow !== "none",
      ),
      opacity: await person.evaluate((el) => getComputedStyle(el).opacity),
    };
  };
  const rim = [9, 9, 9, 9];
  for (const glow of ["on", "check"])
    expect(await look(glow), glow).toMatchObject({
      rim,
      glows: true,
      opacity: "1",
    });
  expect(await look("rest")).toMatchObject({ rim, glows: false, opacity: "1" });
  for (const glow of ["idle", "keep"])
    expect(await look(glow), glow).toMatchObject({
      rim,
      glows: false,
      opacity: "0.5",
    });
  expect(await look("undecided")).toMatchObject({
    initial: "A",
    rim: null,
    ground: CLEAR,
    border: "dashed",
    glows: false,
  });
  await page.close();
});

test("a face still to vote is its initial in a dashed ring, and its picture comes back with the vote", async () => {
  const page = await tv("vote");
  await (await tv("vote", false)).close();
  const votes = (name: string, glow: string) =>
    expect(rollFace(page, name), name).toHaveAttribute("data-glow", glow);
  await votes("Ada", "check");
  await votes("Dee", "keep");
  await votes("Eve", "undecided");
  for (const name of ["Ada", "Dee"])
    expect((await drawn(rollFace(page, name))).rim, name).toEqual([9, 9, 9, 9]);

  // Eve has a picture, and it is not shown.
  await expect(rollFace(page, "Eve").locator("img")).toHaveCount(1);
  await expect(rollFace(page, "Eve").locator("img")).toBeHidden();
  const eve = await drawn(rollFace(page, "Eve"));
  expect(eve).toMatchObject({
    initial: "E",
    rim: null,
    ground: CLEAR,
    border: "dashed",
  });
  expect(eve.ink).not.toBe(CLEAR);

  await page.evaluate(() =>
    (window as Lab).partyTvLab!.receive({
      type: "checkVoteCast",
      seq: 11,
      voteSeq: 10,
      by: "eve",
      approve: false,
      commandId: "eve-1",
      at: new Date().toISOString(),
    }),
  );
  await votes("Eve", "keep");
  await expect(rollFace(page, "Eve").locator("img")).toBeVisible();
  await page.close();
});

test("PROTOCOL.md section 8: with reduced motion the flash of a letter put over another goes, and the letter is seen", async () => {
  const page = await tv("vote");
  await page.evaluate(
    () =>
      new Promise<void>((seen) => {
        new MutationObserver((_, all) => {
          if (!document.querySelector(".conflict-flash")) return;
          all.disconnect();
          seen();
        }).observe(document.body, { childList: true, subtree: true });
        (window as Lab).partyTvLab!.receive({
          type: "cellSet",
          seq: 11,
          cell: 0,
          value: "Q",
          by: "eve",
          commandId: "eve-2",
          at: new Date().toISOString(),
        });
      }),
  );
  await expect(page.locator(".conflict-flash")).toHaveCount(0);
  await page.close();
});
