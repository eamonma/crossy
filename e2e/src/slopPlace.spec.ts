// The waiting room's board is the game's board (apps/web/src/slop/BoardPlace.tsx, design/solve/FRAME.md):
// it has not moved by a pixel when the clues land. A wait with no look is watched from four windows by
// people with accounts and by guests, whose line the page has over the board. Each look has the same four,
// with guests in two of them: eight browsers painting one look at once starve each other of a processor.
// And somebody with a layout of their own waits where their room will stand.

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { repoRoot, SmokeHarness } from "./harness";
import { signedIn } from "./signedIn";
import { staysAt } from "./settle";

const LOOKS = readdirSync(join(repoRoot, "apps/web/src/slop/looks"), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory() && entry.name !== "kit")
  .map(({ name }) => name);
const SIZES = [
  [820, 1180],
  [1280, 560],
  [1440, 900],
  [2560, 1300],
] as const;
const STILLS = process.env["SLOP_STILLS"];

const harness = new SmokeHarness();
let browser: Browser;
const errors: string[] = [];
test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({
    features: ["slop", "slopmaking"],
    maker: true,
  });
  browser = await launchBrowser();
});
test.afterAll(async () => {
  await browser?.close();
  await harness.stop();
});
test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

interface Watcher {
  readonly name: string;
  readonly page: Page;
  board: readonly number[];
}
const rectOf = (page: Page, selector: string): Promise<number[]> =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map(
        (v) => Math.round(v * 100) / 100,
      );
    });
const BOARD = "[data-testid=slop-pattern] svg";
/** Each browser has an address of its own (RFC 5737's), as eight people would: the services limit what
 * one address may ask for. */
let addresses = 0;

async function wait(
  look: string | null,
  size: 9 | 15,
  who: readonly {
    readonly at: readonly [number, number];
    readonly guest: boolean;
    readonly place?: string;
    /** A finger is the main pointer, so the room will have keys under its board. */
    readonly touch?: boolean;
  }[],
): Promise<Watcher[]> {
  const post = async (
    { token }: { readonly token: string },
    path: string,
    body: object = {},
  ): Promise<Response> => {
    const answer = await fetch(`${harness.apiUrl}/slop${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    expect(answer.ok, path).toBe(true);
    return answer;
  };
  await harness.holdModel("clues");
  const host = await harness.account("Mara Lindqvist");
  const asked = await post(host, "/rooms", {
    words: "a quiet farm",
    size,
    level: "easy",
  });
  const { link } = (await asked.json()) as { link: string };
  const address = `${harness.webUrl}${new URL(link).pathname}`;

  return Promise.all(
    who.map(async ({ at: [width, height], guest, place, touch }, i) => {
      const account = guest
        ? { ...(await harness.guest()), guest }
        : await harness.account(`Friend ${i + 1}`);
      const context = await signedIn(browser, harness, account, errors);
      addresses += 1;
      await context.setExtraHTTPHeaders({
        "x-real-ip": `203.0.113.${addresses}`,
      });
      if (look === null)
        await context.route("**/assets/*.webp", (route) => route.abort());
      const page = await context.newPage();
      await page.setViewportSize({ width, height });
      if (place !== undefined)
        await page.addInitScript(
          (value) => localStorage.setItem("crossy:solve-layout", value),
          JSON.stringify({ wide: { place }, upright: { place } }),
        );
      if (touch === true)
        await page.addInitScript(() => {
          const ask = window.matchMedia.bind(window);
          window.matchMedia = (query) =>
            ask(query === "(pointer: coarse)" ? "all" : query);
        });
      await page.goto(look === null ? address : `${address}?look=${look}`);
      await page
        .getByRole("button", { name: "Join the waiting room", exact: true })
        .click({ timeout: 60_000 });
      await expect(page.getByTestId("waiting-room")).toBeVisible({
        timeout: 60_000,
      });
      return {
        name: `${width} by ${height}${guest ? ", a guest" : ""}${touch ? ", by touch" : ""}${place ? `, ${place}` : ""}`,
        page,
        board: [],
      };
    }),
  );
}

/** Watch it to the end: where the board stood, then where the game has it. */
async function land(watchers: Watcher[], stills?: string): Promise<void> {
  await Promise.all(
    watchers.map(async (one) => {
      await expect(one.page.locator(BOARD)).toBeVisible({ timeout: 60_000 });
      await expect(one.page.getByTestId("slop-pattern")).toHaveAttribute(
        "data-picks",
        "true",
        { timeout: 60_000 },
      );
      one.board = await rectOf(one.page, BOARD);
      // What is said under the board is whole: in the window, and clear of the art along its foot.
      expect(
        await one.page.evaluate(() => {
          const said = document.querySelector(".slop-under > p");
          const foot = document.querySelector(".slop-news");
          return (
            (said?.getBoundingClientRect().bottom ?? 0) <=
            (foot?.getBoundingClientRect().top ?? window.innerHeight)
          );
        }),
        one.name,
      ).toBe(true);
      // The frame round the board and the slab beside it do not touch.
      expect(
        await one.page.evaluate(() => {
          const frame = document
            .querySelector(".art-board-frame")
            ?.getBoundingClientRect();
          const slab = document
            .querySelector(".slop-slab")
            ?.getBoundingClientRect();
          if (frame === undefined || slab === undefined) return 99;
          return Math.max(
            slab.left - frame.right,
            frame.left - slab.right,
            slab.top - frame.bottom,
          );
        }),
        `${one.name}: from the frame to the slab`,
      ).toBeGreaterThanOrEqual(4);
      if (stills !== undefined)
        await one.page.screenshot({
          path: `${stills}-${one.name.replaceAll(/[ ,]+/g, "-")}.png`,
        });
    }),
  );
  await harness.letModelGo();
  await Promise.all(
    watchers.map(async ({ name, page, board }) => {
      await page.waitForURL(/\/game\//, { timeout: 90_000 });
      const grid = page.getByTestId("grid");
      await expect(grid).toBeVisible({ timeout: 60_000 });
      const landed = await rectOf(page, "[data-testid=grid] svg");
      landed.forEach((v, i) =>
        expect(
          Math.abs(v - board[i]!),
          `${name}: ${landed} was ${board}`,
        ).toBeLessThan(0.5),
      );
      // And it stays there once the room is live and the clues are in.
      // Held up over the keys they are behind a button.
      await expect(
        page
          .locator("[data-place=across], [data-part=clue-sheet]")
          .filter({ visible: true }),
      ).toHaveCount(1);
      await expect(grid).toHaveAttribute("aria-busy", "false", {
        timeout: 60_000,
      });
      await staysAt(() => rectOf(page, "[data-testid=grid] svg"), landed, 900);
      if (process.env["SLOP_RECTS"]) console.log(name, board.join(" "));
      await page.context().close();
    }),
  );
}

const EVERYBODY = SIZES.flatMap((at) =>
  [false, true].map((guest) => ({ at, guest })),
);

for (const [look, size, who] of [
  [null, 9, EVERYBODY],
  [null, 15, EVERYBODY],
  ...LOOKS.map(
    (name, turn) =>
      [
        name,
        9,
        SIZES.map((at, i) => ({ at, guest: (i + turn) % 2 === 1 })),
      ] as const,
  ),
] as const)
  test(`${look ?? "no look"}, ${size} by ${size}: the board has not moved when the clues land, in four windows, with an account and as a guest`, async () => {
    test.setTimeout(240_000);
    const watchers = await wait(look, size, who);
    for (const { page } of watchers)
      if (look === null) await expect(page.locator(".slop-art")).toHaveCount(0);
      else
        await expect(page.getByTestId("waiting-room")).toHaveAttribute(
          "data-dressed",
          "up",
        );
    await land(
      watchers,
      STILLS === undefined ? undefined : `${STILLS}/${look ?? "none"}-${size}`,
    );
  });

test("somebody with a layout of their own waits where their room will stand", async () => {
  test.setTimeout(240_000);
  const watchers = await wait(LOOKS[0]!, 9, [
    { at: [1440, 900], guest: false, place: "left" },
    { at: [1440, 900], guest: false, place: "right" },
    { at: [1440, 900], guest: true, place: "under" },
    { at: [820, 1180], guest: false, place: "left" },
  ]);
  for (const { page, name } of watchers)
    await expect(page.locator(".solve-frame")).toHaveAttribute(
      "data-framed",
      name.split(", ").at(-1)!,
    );
  await land(watchers);
});

// The keys' room is kept while they wait. A guest watches, and will have no keys.
for (const look of [null, LOOKS[0]!])
  test(`${look ?? "no look"}, by touch: the board has not moved when the clues land and the keys come up under it`, async () => {
    test.setTimeout(240_000);
    const watchers = await wait(look, 9, [
      { at: [1180, 820], guest: false, touch: true },
      { at: [820, 1180], guest: false, touch: true },
      { at: [1180, 820], guest: true, touch: true },
    ]);
    await land(
      watchers,
      STILLS === undefined ? undefined : `${STILLS}/${look ?? "none"}-touch`,
    );
  });
