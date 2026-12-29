// Any hand on the log takes the replay, however small the movement and wherever play is, and the room and
// its TV are told (design/post-game/ENDGAME-SURFACE.md 2.4, PROTOCOL.md §9a). Small movements, because a
// large one reaches another row and hides what a small one does not: at the top and at the end there may be
// nothing to scroll, a row's own moment holds the log still, and a few pixels go back to the row they left.
//
//   - on the built client's `?demo=endgame` lab, with no backend: a wheel, a finger, a mouse and the keys
//     each stop the play they meet;
//   - in a real room with a TV: one member plays, the other's hand takes over, and the TV says so.
//
// And only a hand does: a page that nobody touches says nothing to the room, ever.
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness, serveWeb } from "./harness";
import { openRoom, typeRows } from "./room";
import { PINNED, atRest, frames, settle, staysAt } from "./settle";
import { openTv, showOnTv, tvRoot } from "./tv";

const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

test.setTimeout(300_000);

/** Where a play is met. The top is where play waits before its first keystroke; the end is the finished
 * board's own hold after the last. */
type Moment = "start" | "middle" | "end";
const MOMENTS: readonly Moment[] = ["start", "middle", "end"];

const state = (page: Page) =>
  page.evaluate(() => {
    const log = document.querySelector<HTMLElement>(".ec-page")!;
    return {
      playing: document.querySelector(".er-board[data-playing]") !== null,
      at: log.scrollTop,
      end: log.hasAttribute("data-at-end"),
    };
  });

/** Whether this page has played since it was last asked to forget. */
type Seen = { __played?: boolean };
const forget = (page: Page): Promise<void> =>
  page.evaluate(() => {
    (window as unknown as Seen).__played = false;
  });

/** Wait for the play on this page to come to that moment, and say whether it did. Looked for every frame, since
 * each is short. The end is within `near` pixels of the last row. A page that follows a TV and runs behind is
 * taken to the finish without playing the last of the way: that play had no such moment. */
const reach = (page: Page, moment: Moment, near = 2): Promise<boolean> =>
  page
    .waitForFunction(
      ({ m, near }) => {
        const log = document.querySelector<HTMLElement>(".ec-page")!;
        const seen = window as unknown as Seen;
        if (document.querySelector(".er-board[data-playing]") === null)
          return seen.__played === true && log.hasAttribute("data-at-end")
            ? "missed"
            : false;
        seen.__played = true;
        const last = Array.from(
          log.querySelectorAll<HTMLElement>(".ec-row"),
        ).at(-1)!;
        const tick = log.querySelector(".ec-tick")!.getBoundingClientRect();
        const row = last.getBoundingClientRect();
        // The last row stands on the line, or above it where the page can go no further.
        const over = row.top - tick.top < near;
        if (m === "start") return log.scrollTop < 1;
        if (m === "end") return over;
        return log.scrollTop > 60 && row.top - tick.top > 60;
      },
      { m: moment, near },
      { polling: "raf", timeout: 60_000 },
    )
    .then((found) => found.jsonValue())
    .then((found) => found !== "missed");

/** The middle of the log, and the pointer over it. */
async function overLog(page: Page): Promise<{ x: number; y: number }> {
  const box = (await page.locator(".ec-page").boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(at.x, at.y);
  return at;
}

type Act = (page: Page, at: { x: number; y: number }) => Promise<void>;
const HANDS: Readonly<Record<string, Act>> = {
  "a small wheel down": (page) => page.mouse.wheel(0, 20),
  "a small wheel up": (page) => page.mouse.wheel(0, -20),
  "one turn of a wheel": (page) => page.mouse.wheel(0, 120),
  "a mouse's small drag": async (page, { x, y }) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 4);
    await page.mouse.move(x, y + 9);
    await page.mouse.up();
  },
  "a step key": (page) => page.keyboard.press("ArrowLeft"),
};

/** A finger that goes 9 pixels: more than a tap's, and less than the browser scrolls for. */
const finger: Act = async (page, { x, y }) => {
  const cdp = await page.context().newCDPSession(page);
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    moved: number,
  ) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y: y + moved }],
    });
  await touch("touchStart", 0);
  for (const moved of [3, 6, 9]) await touch("touchMove", moved);
  await touch("touchEnd", 9);
  await cdp.detach();
};

test.describe("on one page", () => {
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

  for (const [name, act, phone] of [
    ...Object.entries(HANDS).map(([n, a]) => [n, a, false] as const),
    ["a finger's small drag", finger, true] as const,
    ["Page Up", (page: Page) => page.keyboard.press("PageUp"), false] as const,
  ])
    test(`${name} stops the play it meets, at the start, in the middle and at the end`, async () => {
      const context = await browser.newContext({
        ...PINNED,
        viewport: phone ? PHONE : DESK,
        hasTouch: phone,
        isMobile: phone,
      });
      const page = await context.newPage();
      for (const moment of MOMENTS) {
        await page.goto(`${web.url}/?demo=endgame&titles=1&room=two`);
        await expect(page.locator(".er-board")).toBeVisible();
        await settle(page);
        // From the last moment but the finish, so the end is soon.
        if (moment === "end") await page.keyboard.press("ArrowLeft");
        await frames(page, 2);
        const at = await (phone
          ? page
              .locator(".ec-page")
              .boundingBox()
              .then((b) => ({
                x: b!.x + b!.width / 2,
                y: b!.y + b!.height / 2,
              }))
          : overLog(page));
        // A key goes to what has the keyboard, and the log has it once it was pressed.
        if (name === "Page Up")
          await page.locator(".ec-page").evaluate((el) => el.focus());
        await page.keyboard.press("Space");
        expect(await reach(page, moment)).toBe(true);
        await act(page, at);
        await expect
          .poll(async () => (await state(page)).playing, {
            message: moment,
            timeout: 1_000,
          })
          .toBe(false);
        // And it was the hand: play does not come back, and the page comes to rest.
        await staysAt(async () => (await state(page)).playing, false, 700);
        await atRest(page, async () => (await state(page)).at);
      }
      await context.close();
    });
});

test.describe("in a room with a TV", () => {
  let harness: SmokeHarness;
  let browser: Browser;
  const contexts: BrowserContext[] = [];
  test.beforeAll(async () => {
    test.setTimeout(300_000);
    harness = new SmokeHarness();
    await harness.start();
    browser = await launchBrowser(["--disable-audio-output"]);
  });
  // A room left open goes on playing, and takes time from the next.
  test.afterEach(async () => {
    for (const c of contexts.splice(0)) await c.close().catch(() => undefined);
  });
  test.afterAll(async () => {
    await browser?.close();
    await harness?.stop();
  });

  /** A room that Ada and Bo are in with a TV, solved by both, so that both have something said of
   * them. `before` has Bo's page before it opens. */
  async function solved(before?: (bo: Page) => Promise<void>) {
    const game = await harness.createGame();
    await harness.name(game.hostToken, "Ada");
    await harness.name(game.bToken, "Bo");
    const open = async (viewport: { width: number; height: number }) => {
      const context = await browser.newContext({ ...PINNED, viewport });
      contexts.push(context);
      return context.newPage();
    };
    const tv = await open({ width: 1920, height: 1080 });
    const [ada, bo] = [await open(DESK), await open(DESK)];
    await before?.(bo);
    await openRoom(ada, harness, game.gameId, game.hostToken);
    await openRoom(bo, harness, game.gameId, game.bToken);
    await showOnTv(ada, await openTv(tv, harness));
    await expect(tvRoot(tv)).toHaveAttribute("data-phase", "lobby", {
      timeout: 30_000,
    });
    await typeRows(bo, ["AB"]);
    await typeRows(ada);
    return { tv, ada, bo };
  }

  for (const [when, comes] of [
    ["at once", ".er-play"],
    ["once what follows the finish has come", "[data-part=personalities]"],
  ] as const)
    test(`a page that nobody touches says nothing, from the solve to the end of a play pressed ${when}`, async () => {
      const said: string[] = [];
      const { tv, ada, bo } = await solved(async (page) => {
        page.on("websocket", (socket) =>
          socket.on("framesent", ({ payload }) => {
            if (String(payload).includes("movePlayback"))
              said.push(String(payload));
          }),
        );
        // A slow machine, which hears late of what the browser scrolled by itself.
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      });
      await expect(bo.locator(comes)).toBeVisible({ timeout: 90_000 });
      await ada.locator(".er-play").click({ timeout: 90_000 });
      await expect(tv.locator(".tv-mover")).toHaveText("Ada pressed play", {
        timeout: 20_000,
      });
      await expect
        .poll(async () => (await state(bo)).playing, { timeout: 60_000 })
        .toBe(true);
      await expect
        .poll(async () => (await state(bo)).playing, { timeout: 90_000 })
        .toBe(false);
      await staysAt(async () => said, [], 1_500);
    });

  test("whoever's hand is on the log has the room's replay, and the TV says so", async () => {
    const { tv, ada, bo } = await solved();
    await expect(tvRoot(tv)).toHaveAttribute("data-phase", "rest", {
      timeout: 60_000,
    });
    for (const page of [ada, bo])
      await expect(page.locator(".er-play")).toBeVisible({ timeout: 30_000 });
    const mover = tv.locator(".tv-mover");
    const at = await overLog(bo);
    // What the room heard, as Ada's page hears it: whose, and how.
    type Heard = { by: string; via: string };
    await ada.evaluate(() => {
      const heard: Heard[] = [];
      (window as unknown as { __heard: Heard[] }).__heard = heard;
      window.__crossy!.store.subscribeRoomFeed((f) => {
        if (f.type === "playback" && f.via !== "cue")
          heard.push({ by: f.by ?? "", via: f.via ?? "" });
      });
    });
    const heard = () =>
      ada.evaluate(() =>
        (window as unknown as { __heard: Heard[] }).__heard.splice(0),
      );

    for (const [name, act] of Object.entries(HANDS))
      for (const moment of MOMENTS) {
        const play = async (): Promise<boolean> => {
          // Everybody at the finish, and for the end back one moment, since play from there is short.
          await expect(async () => {
            if (!(await state(ada)).end) await ada.keyboard.press("ArrowRight");
            await frames(ada, 30);
            expect((await state(ada)).end).toBe(true);
          }).toPass();
          if (moment === "end") await ada.keyboard.press("ArrowLeft");
          await atRest(bo, async () => (await state(bo)).at);
          await heard();
          await forget(bo);
          await ada.locator(".er-play").click();
          await expect(mover).toHaveText("Ada pressed play");
          return reach(bo, moment, 110);
        };
        // A play whose moment Bo's page was carried past is no try at all.
        let came = await play();
        for (let again = 0; !came && again < 4; again += 1) came = await play();
        expect(came, `${name}, ${moment}`).toBe(true);
        await act(bo, at);
        const says =
          name === "a step key" ? "Bo paused" : "Bo moved the replay";
        await expect(mover, `${name}, ${moment}`).toHaveText(says, {
          timeout: 8_000,
        });
        await staysAt(async () => mover.textContent(), says, 900);
        // One hand, let go once, and nobody else's page takes the pause for a hand of its own.
        const [first, ...then] = await heard();
        expect(
          then.filter((h) => h.via !== "scrub").map((h) => h.via),
          `${name}, ${moment}`,
        ).toEqual([name === "a step key" ? "press" : "release"]);
        expect(then.some((h) => h.by === first!.by)).toBe(false);
        await expect(tvRoot(tv)).toHaveAttribute("data-screening", "paused");
        for (const page of [ada, bo])
          expect((await state(page)).playing, `${name}, ${moment}`).toBe(false);
      }
  });
});
