// Endgame names, one to a line when a row will not fit (the rule iOS and Android follow): in the
// titles reveal's caption band and in the Marquee, names sit in one row while that row fits at full
// size, else one per line at full size. A name is never cut short with an ellipsis and never shrunk;
// only a name wider than its line wraps. The band once wrapped its names like running text, and the
// Marquee's lead on a phone ended long names with an ellipsis.
//
// No backend: the built client's `?demo=endgame` lab. Its long room seats six people with long
// names; `bare=1` takes every title's squares away, so each moment names its people in the band.
// The reveal runs on Playwright's clock, stepped until the moment under test is on screen.
//
// CROSSY_STILLS=<dir> also writes review stills there.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
const stills = process.env["CROSSY_STILLS"];

// Stepping a whole ceremony on the page's clock takes a while.
test.setTimeout(240_000);

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
  if (stills) mkdirSync(stills, { recursive: true });
});

test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 820, height: 1180 },
  { name: "desk", width: 1440, height: 900 },
] as const;
type Size = (typeof SIZES)[number];

const T0 = Date.parse("2026-12-20T12:00:00Z");

async function open(size: Size, query: string, clock: boolean) {
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  // The clock stands still between steps, so what is measured is what was shot.
  if (clock) {
    await page.clock.install({ time: T0 });
    await page.clock.pauseAt(T0 + 500);
  }
  await page.goto(`${web.url}/?demo=endgame&${query}`);
  // Before the clock is stepped: a reveal that is not there yet has none of its time gone by.
  await expect(page.locator(".er-board")).toBeVisible();
  return { context, page };
}

/** Step the reveal's clock until the band names `count` people at full strength, under `title`
 * when one is given. */
async function playToNames(
  page: Page,
  count: number,
  title?: string,
): Promise<void> {
  // Jump the clock rather than run every frame between: the reveal reads the time each frame.
  for (let i = 0; i < 600; i++) {
    await page.clock.fastForward(300);
    const shown = await page.evaluate(
      ([n, t]) => {
        const names = document.querySelector<HTMLElement>(
          ".tr-band .tr-names:not([aria-hidden])",
        );
        if (!names) return false;
        const said = document.querySelector(".tr-band .tr-title-text");
        return (
          names.querySelectorAll(":scope > .tr-who").length === n &&
          getComputedStyle(names).opacity === "1" &&
          (t === null || said?.textContent === t)
        );
      },
      [count, title ?? null] as const,
    );
    if (shown) {
      // Let the layout that follows a measure land, then the fonts.
      await page.clock.runFor(400);
      await page.evaluate(() => document.fonts.ready);
      return;
    }
  }
  throw new Error(`the band never named ${count}`);
}

interface Lines {
  /** How many lines the names take, and how many names each holds. */
  readonly perLine: readonly number[];
  /** Whether the names, laid out as one unbroken row, fit the band's width. */
  readonly rowFits: boolean;
  /** Each name's font size, in px. */
  readonly sizes: readonly number[];
  /** Text drawn outside a box that clips it, or off the screen. */
  readonly cut: readonly string[];
}

/** Every text node under `root` drawn whole: inside each clipping box over it, and on screen. */
const CUT = `(root) => {
  const out = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = (n.textContent || "").trim();
    if (!text || text === "·") continue;
    const host = n.parentElement;
    if (!host || host.closest(".sr-only")) continue;
    // The unseen copies a layout measures itself by are hidden, not drawn.
    if (getComputedStyle(host).visibility === "hidden") continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width === 0) continue;
    if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5)
      out.push(text + " off screen");
    for (let el = host; el && el !== document.body; el = el.parentElement) {
      const s = getComputedStyle(el);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      if (s.overflowX === "auto" || s.overflowX === "scroll") break;
      const b = el.getBoundingClientRect();
      if (r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5)
        out.push(text + " cut by ." + el.className.split(" ")[0]);
    }
    if (getComputedStyle(host).textOverflow === "ellipsis" && host.scrollWidth > host.clientWidth + 0.5)
      out.push(text + " ends in an ellipsis");
  }
  return out;
}`;

/** How the band lays its names out. */
const bandLines = (page: Page): Promise<Lines> =>
  page.evaluate((cut) => {
    const isCut = new Function(`return ${cut}`)() as (
      root: Element,
    ) => string[];
    const band = document.querySelector<HTMLElement>(".tr-band")!;
    const names = band.querySelector<HTMLElement>(
      ".tr-names:not([aria-hidden])",
    )!;
    const who = Array.from(
      names.querySelectorAll<HTMLElement>(":scope > .tr-who"),
    );
    // The line each name starts on, by the top of its first box.
    const tops: number[] = [];
    const perLine: number[] = [];
    for (const w of who) {
      const name = w.lastElementChild as HTMLElement;
      const top = Math.round(name.getClientRects()[0]!.top);
      const at = tops.findIndex((t) => Math.abs(t - top) < 2);
      if (at === -1) {
        tops.push(top);
        perLine.push(1);
      } else perLine[at]! += 1;
      // A name that starts on one line and runs onto the next holds that line too.
      for (const r of Array.from(name.getClientRects()).slice(1)) {
        const t = Math.round(r.top);
        const on = tops.findIndex((x) => Math.abs(x - t) < 2);
        if (on === -1) {
          tops.push(t);
          perLine.push(1);
        } else perLine[on]! += 1;
      }
    }
    // The names as one unbroken row, measured beside the band.
    const row = names.cloneNode(true) as HTMLElement;
    row.removeAttribute("data-stack");
    row.style.cssText =
      "position:absolute;visibility:hidden;white-space:nowrap;width:max-content;display:inline-block";
    for (const sep of Array.from(row.querySelectorAll<HTMLElement>(".tr-sep")))
      sep.style.display = "inline";
    band.appendChild(row);
    const rowFits = row.getBoundingClientRect().width <= band.clientWidth + 0.5;
    row.remove();
    return {
      perLine,
      rowFits,
      sizes: who.map((w) =>
        parseFloat(getComputedStyle(w.lastElementChild!).fontSize),
      ),
      cut: isCut(document.querySelector(".tr-stage")!),
    };
  }, CUT);

/** The rule: a row while it fits at full size, else one name to a line; never cut, never shrunk. */
function expectTheRule(lines: Lines, count: number, size: number): void {
  expect(lines.cut, "no name cut short").toEqual([]);
  expect(new Set(lines.sizes), "every name at full size").toEqual(
    new Set([size]),
  );
  if (lines.rowFits) expect(lines.perLine, "one row").toEqual([count]);
  else
    expect(
      lines.perLine.every((n) => n === 1),
      `one name to a line, got ${JSON.stringify(lines.perLine)}`,
    ).toBe(true);
}

/** The band's names' full size: the band's own font size, in px. */
const bandSize = (page: Page): Promise<number> =>
  page
    .locator(".tr-band .tr-names:not([aria-hidden])")
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

const shoot = async (page: Page, name: string) => {
  if (stills) await page.screenshot({ path: `${stills}/${name}.png` });
};

/** The room's closing line (Copy.endgame.reveal.closing.room). */
const CLOSING = "We solved the puzzle.";

const BAND_CASES: readonly {
  name: string;
  query: string;
  count: number;
  title?: string;
}[] = [
  {
    name: "one-short",
    query: "room=four&titles=1&bare=1&scene=live",
    count: 1,
  },
  {
    name: "four",
    query: "room=four&titles=1&scene=live",
    count: 4,
    title: CLOSING,
  },
  // The full house in the long room: its stacked tag is too tall for the board, so its names go in
  // the band.
  { name: "six-long", query: "room=long&titles=1&scene=live", count: 6 },
  {
    name: "six-long-closing",
    query: "room=long&titles=1&scene=live",
    count: 6,
    title: CLOSING,
  },
];

for (const size of SIZES)
  for (const c of BAND_CASES)
    test(`the band at ${size.width} px, ${c.name}: a row while it fits, else one to a line`, async () => {
      const { context, page } = await open(size, c.query, true);
      await playToNames(page, c.count, c.title);
      await shoot(page, `band-${c.name}-${size.width}`);
      const lines = await bandLines(page);
      expectTheRule(lines, c.count, await bandSize(page));
      if (c.name.startsWith("six-long"))
        expect(lines.rowFits, "six long names never fit a row").toBe(false);
      if (c.name === "one-short") expect(lines.perLine).toEqual([1]);
      await context.close();
    });

/** Every name in the Marquee's credits drawn whole. */
const marqueeCut = (page: Page, selector: string): Promise<string[]> =>
  page.evaluate(
    ([cut, sel]) => {
      const isCut = new Function(`return ${cut}`)() as (
        root: Element,
      ) => string[];
      return Array.from(document.querySelectorAll(sel)).flatMap((el) =>
        isCut(el),
      );
    },
    [CUT, selector] as const,
  );

const MARQUEE_ROOMS = [
  { name: "four", query: "room=four&titles=1" },
  { name: "six-long", query: "room=long&titles=1" },
] as const;

for (const size of SIZES)
  for (const room of MARQUEE_ROOMS)
    test(`the Marquee at ${size.width} px, ${room.name}: no name cut short`, async () => {
      const { context, page } = await open(size, room.query, false);
      const marquee = page.locator(".tm-marquee");
      await expect(marquee).toBeVisible();
      await settle(page);
      const narrow = size.width < 768;
      await shoot(page, `marquee-${room.name}-${size.width}`);
      if (narrow) {
        expect(
          await marqueeCut(page, ".tm-row[data-narrow] .tm-credit"),
        ).toEqual([]);
        // The head holds its credit whole: nothing hangs past its foot.
        const spill = await marquee.evaluate((nav) => {
          const b = nav.getBoundingClientRect().bottom;
          return Array.from(nav.querySelectorAll(".tm-row[data-narrow] *"))
            .map((el) => el.getBoundingClientRect().bottom - b)
            .filter((d) => d > 0.5);
        });
        expect(spill, "the head holds its credit").toEqual([]);
        await page.locator(".tm-more").click();
        await expect(page.locator(".tm-panel")).toBeVisible();
        await settle(page);
        await shoot(page, `marquee-${room.name}-${size.width}-more`);
        expect(await marqueeCut(page, ".tm-panel .tm-credit")).toEqual([]);
        // The list ends above the column's foot, and scrolls to its last credit.
        const past = await page.locator(".tm-panel").evaluate((el) => {
          const foot = parseFloat(
            getComputedStyle(el).getPropertyValue("--c-foot"),
          );
          return (
            el.getBoundingClientRect().bottom -
            (innerHeight - (Number.isFinite(foot) ? foot : 0))
          );
        });
        expect(past, "the list stands clear of the foot").toBeLessThanOrEqual(
          0.5,
        );
        await page
          .locator(".tm-panel .tm-credit")
          .last()
          .scrollIntoViewIfNeeded();
        await expect(
          page.locator(".tm-panel .tm-credit").last(),
        ).toBeInViewport({
          ratio: 1,
        });
      } else {
        // The wide row scrolls sideways; within it, no credit clips its own names.
        const clipped = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll(".tm-row[data-wide] .tm-credit *"),
          )
            .filter(
              (el) =>
                getComputedStyle(el).overflowX !== "visible" &&
                el.scrollWidth > el.clientWidth + 0.5,
            )
            .map((el) => el.textContent),
        );
        expect(clipped).toEqual([]);
      }
      await context.close();
    });
