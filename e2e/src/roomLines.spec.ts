// What lies over the reactions of a room, and a phone's strip for a vote, at the widths a room is read at, with names
// short and long, at the usual text and at twice it (design/solve/ASKING.md A27, design/check-vote/UX.md U8). A line
// gets shorter by whole words before anything in it touches or is cut, and only a name may be.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { openRoom } from "./room";
import { settle } from "./settle";

let harness: SmokeHarness;
let browser: Browser;
let game: Awaited<ReturnType<SmokeHarness["createGame"]>>;
test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start();
  browser = await launchBrowser();
  game = await harness.createGame();
});
test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];
const USUAL = "Mara Lindqvist";
const LONG = "Mara Lindqvist-Hughes";
const LONGEST = "Bartholomew Featherstonehaugh-Cholmondly";

/** Somebody of this name is in the room, and the page's text is this large. */
const meet = (page: Page, name: string, text: number) =>
  page.evaluate(
    ([name, text]) => {
      document.documentElement.style.fontSize = `${text}%`;
      for (const [userId, displayName] of [
        ["mara", name],
        ["theo", "Theo Adeyemi"],
      ])
        window.__crossy!.store.receive({
          type: "playerConnected",
          userId: userId!,
          displayName: displayName!,
          avatarUrl: null,
          color: "#883498",
          role: "solver",
          connected: true,
        });
    },
    [name, text] as const,
  );

/** The parts of a line in view, from the left: what each says, and where it is. */
const partsOf = async (page: Page, line: string) => {
  await settle(page);
  return page
    .locator(line)
    .filter({ visible: true })
    .evaluate((card) => {
      const inView = (one: Element) => one.getClientRects().length > 0;
      const box = card.getBoundingClientRect();
      const parts = [
        ...Array.from(
          card.querySelectorAll(
            "span.whitespace-pre, ul, button:not([data-flare-go]), .tabular-nums, .text-text-muted.truncate",
          ),
        ),
      ]
        .filter(
          (one) =>
            inView(one) &&
            one.parentElement!.closest("span.whitespace-pre, ul") === null,
        )
        .map((one) => {
          const { left, right, top, bottom } = one.getBoundingClientRect();
          return { says: one.textContent ?? "", left, right, top, bottom };
        })
        .sort((a, b) => a.left - b.left);
      return {
        parts,
        /** What an ellipsis ends. */
        cut: Array.from(card.querySelectorAll(".truncate"))
          .filter((one) => inView(one) && one.scrollWidth > one.clientWidth)
          .map((one) => one.textContent ?? ""),
        inside:
          parts.every(
            (one) => one.left >= box.left - 0.5 && one.right <= box.right + 0.5,
          ) &&
          // What is said holds in its own place, and is not cut off at the end of that.
          Array.from(card.querySelectorAll(".overflow-hidden:not(.truncate)"))
            .filter(inView)
            .every((place) => place.scrollWidth <= place.clientWidth + 1),
      };
    });
};
type Parts = Awaited<ReturnType<typeof partsOf>>;

/** Nothing touches what is beside it. */
function expectApart({ parts, inside }: Parts): void {
  expect(inside, JSON.stringify(parts)).toBe(true);
  for (const [i, one] of parts.entries())
    for (const other of parts.slice(i + 1)) {
      const onOneLine = one.top < other.bottom && other.top < one.bottom;
      if (onOneLine)
        expect(
          other.left - one.right,
          `${one.says} | ${other.says}`,
        ).toBeGreaterThanOrEqual(3.5);
    }
}

for (const viewport of SIZES)
  test(`at ${viewport.width} wide a vote, a call and a lost connection are each said whole, and nothing in them touches`, async () => {
    const page = await browser.newPage({ viewport });
    for (const text of [100, 200])
      for (const name of [USUAL, LONG, LONGEST]) {
        await openRoom(page, harness, game.gameId, game.bToken);
        await meet(page, name, text);

        await page.evaluate(() => {
          const { store } = window.__crossy!;
          store.receive({
            type: "flare",
            userId: "mara",
            cell: 12,
            direction: "across",
          });
        });
        const call = await partsOf(page, "[data-flare-line]");
        expectApart(call);
        const here = call.parts.find(({ says }) => says.endsWith("is here"))!;
        expect(here.says).toBe(`${name} is here`);
        // The clue gives way first. At the usual text a usual name is whole everywhere, and a long one from a
        // phone of today on.
        const whole = name === USUAL || (name === LONG && viewport.width > 320);
        if (text === 100 && whole) expect(call.cut).not.toContain(name);
        await page.locator("[data-flare-go]").click();
        expectApart(await partsOf(page, "[data-flare-line]"));
        await page.locator("[data-flare-dismiss]").click();

        await page.evaluate(() => {
          const { store } = window.__crossy!;
          store.receive({
            type: "checkVoteOpened",
            seq: store.seq + 1,
            by: "mara",
            electorate: ["mara", "theo", store.selfUserId!],
            needed: 2,
            commandId: "vote",
            at: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 30_000).toISOString(),
          });
        });
        const vote = await partsOf(page, ".vote-surface-enter");
        expectApart(vote);
        expect(vote.parts.map(({ says }) => says)).toEqual(
          expect.arrayContaining(["Keep solving", "Check puzzle"]),
        );
        expect(
          vote.cut.every((one) => one === name),
          vote.cut.join(),
        ).toBe(true);
        if (text === 100 && name === USUAL) expect(vote.cut).toEqual([]);
      }

    await openRoom(page, harness, game.gameId, game.bToken);
    const row = page.locator("[data-place=tray]");
    const was = await row.boundingBox();
    await page.evaluate(() => window.__crossy!.store.connectionLost());
    const lost = row.locator("[data-part=connection]");
    await expect(lost).toHaveText("Reconnecting…");
    await settle(page);
    await expect(page.locator(".flare-tray")).toHaveCSS("opacity", "0");
    expect(await row.boundingBox()).toEqual(was);
    const board = (await page.locator("[data-testid=grid]").boundingBox())!;
    const at = (await lost.boundingBox())!;
    const beside =
      at.x >= board.x + board.width || at.y >= board.y + board.height;
    expect(beside, "over no letter").toBe(true);
    await page.close();
  });
