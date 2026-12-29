// Stepping back from the board to everyone round it (apps/web/src/around/), in a real browser on the lab
// behind `?demo=around`: the production live room on a synthetic store, with no backend. What is held here is
// what only a page can show: where a letter goes, what moves and what does not, and what a key, a press, a
// pinch and a screen reader each find.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, atRest, frames, staysAt } from "./settle";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;
const open: Page[] = [];

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
});
test.afterEach(async () => {
  for (const page of open.splice(0)) await page.context().close();
});
test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

interface Lab {
  readonly store: {
    readonly cursors: ReadonlyMap<string, { cell: number }>;
    readonly participants: readonly { userId: string; color: string }[];
    renderValue(cell: number): string | null;
  };
  steal(): void;
  arrive(): void;
}
const lab = <T>(page: Page, read: (room: Lab) => T): Promise<T> =>
  page.evaluate(
    `(${read.toString()})(window.aroundLab)`,
  ) as unknown as Promise<T>;

async function room(
  query: string,
  options: BrowserContextOptions = {},
): Promise<Page> {
  const context = await browser.newContext({
    ...PINNED,
    reducedMotion: "no-preference",
    viewport: { width: 1440, height: 900 },
    ...options,
  });
  const page = await context.newPage();
  open.push(page);
  await page.goto(`${web.url}/?demo=around&${query}`);
  await expect(board(page)).toBeVisible();
  return page;
}
const board = (page: Page) => page.locator("[data-place=board]").first();
const people = (page: Page) =>
  page.locator('.around-one:not([data-stands="free"]) .around-press');
const free = (page: Page) =>
  page.locator('.around-one[data-stands="free"] .around-press');
const line = (page: Page) => page.locator(".around-line");
const faces = (page: Page) => page.locator("[data-part=presence]");
const width = async (page: Page): Promise<number> =>
  (await board(page).boundingBox())!.width;
/** The square you are on: the board's gold one. */
const yours = (page: Page): Promise<number> =>
  page
    .locator('.board g[data-cell]:has(> rect[fill="var(--cell-current)"])')
    .first()
    .evaluate((g) => Number((g as SVGGElement).dataset["cell"]));

/** The board's width once it stands still. */
const still = (page: Page): Promise<number> => atRest(page, () => width(page));
async function stepBack(page: Page): Promise<void> {
  await page.keyboard.press("-");
  await still(page);
  await expect(people(page).first()).toBeVisible();
}

const PHONE: BrowserContextOptions = {
  viewport: { width: 375, height: 667 },
  isMobile: true,
  hasTouch: true,
};
/** Two fingers over the middle of the board, this far from it and then that far. */
async function fingers(page: Page, from: number, to: number): Promise<void> {
  const box = (await board(page).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const cdp = await page.context().newCDPSession(page);
  const at = (d: number) => [
    { x: x - d, y, id: 1 },
    { x: x + d, y, id: 2 },
  ];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: at(from),
  });
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: at(from + ((to - from) * i) / 12),
    });
    await frames(page, 1);
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
}

test("the minus key steps back and the next letter goes into your square and brings the board back", async () => {
  const page = await room("n=4&empty=1");
  const full = await still(page);
  const at = await yours(page);
  await stepBack(page);
  expect(await width(page)).toBeLessThan(full * 0.75);
  await expect(people(page)).toHaveCount(4);
  // As fast as the page takes them: none is lost to the board on its way back.
  await page.keyboard.type("qzjx");
  expect(
    await page.evaluate(
      (cell) =>
        [cell, cell + 1, cell + 2, cell + 3].map((c) =>
          (window as unknown as { aroundLab: Lab }).aroundLab.store.renderValue(
            c,
          ),
        ),
      at,
    ),
  ).toEqual(["Q", "Z", "J", "X"]);
  expect(await still(page)).toBe(full);
  // And there is nothing left of any of it.
  await expect(page.locator(".around")).toHaveCount(0);
  expect(await board(page).getAttribute("style")).not.toContain("transform");
});

test("nothing else on the page moves, and the board comes back by a press beside it, the faces, Escape and the same key", async () => {
  const page = await room("n=4");
  const rest = () =>
    page.evaluate(() =>
      ["band", "tray", "across", "down"].map((place) => {
        const r = document
          .querySelector(`[data-place=${place}]`)!
          .getBoundingClientRect();
        return [r.x, r.y, r.width, r.height];
      }),
    );
  const full = await still(page);
  const before = await rest();
  const at = await yours(page);
  const back: (() => Promise<void>)[] = [
    () => page.locator(".around-floor").click({ position: { x: 6, y: 6 } }),
    () => faces(page).click(),
    () => page.keyboard.press("Escape"),
    () => page.keyboard.press("-"),
    () => page.keyboard.press("="),
  ];
  for (const go of back) {
    await faces(page).click();
    await expect(faces(page)).toHaveAttribute("aria-expanded", "true");
    expect(await still(page)).toBeLessThan(full);
    expect(await rest()).toEqual(before);
    await go();
    await expect(faces(page)).toHaveAttribute("aria-expanded", "false");
    expect(await still(page)).toBe(full);
    expect(await yours(page)).toBe(at);
  }
});

test("a press on a small square is a press on that square, with somebody lit or nobody, and a black one goes in alone", async () => {
  const page = await room("n=4&empty=1");
  const full = await still(page);
  const square = (cell: number) =>
    page.locator(`.board g[data-cell="${cell}"] > rect`).first();
  await stepBack(page);
  await square(113).click();
  expect(await still(page)).toBe(full);
  expect(await yours(page)).toBe(113);
  await expect(page.getByTestId("grid")).toBeFocused();

  await stepBack(page);
  await people(page).nth(1).click();
  await expect(line(page)).toBeVisible();
  await square(20).click();
  expect(await still(page)).toBe(full);
  expect(await yours(page)).toBe(20);
  await expect(page.locator("g[data-lit]")).toHaveCount(0);

  await stepBack(page);
  await page
    .locator('.board g:has(> rect[fill="var(--cell-block)"]) > rect')
    .first()
    .click();
  expect(await still(page)).toBe(full);
  expect(await yours(page)).toBe(20);
});

test("a press on somebody lights their squares, with Go to for anyone and Remove for the host", async () => {
  const page = await room("n=4&away=1&host=1");
  await stepBack(page);
  await people(page).nth(1).click();
  await expect(line(page)).toContainText("Ivo");
  const said = await line(page).innerText();
  const lit = await page.locator('g[data-lit="on"]').count();
  expect(lit).toBeGreaterThan(3);
  expect(said).toContain(`${lit} squares`);
  await expect(
    line(page).getByRole("button", { name: "Remove" }),
  ).toBeVisible();
  // Somebody away has no square to go to.
  await people(page).nth(2).click();
  await expect(line(page)).toContainText("Away");
  await expect(line(page).getByRole("button", { name: "Go to" })).toHaveCount(
    0,
  );
  await people(page).nth(1).click();
  const theirs = await page.evaluate(
    () =>
      (window as unknown as { aroundLab: Lab }).aroundLab.store.cursors.get(
        "around-1",
      )!.cell,
  );
  await line(page).getByRole("button", { name: "Go to" }).click();
  await still(page);
  expect(await yours(page)).toBe(theirs);
  await expect(page.locator("g[data-lit]")).toHaveCount(0);
});

test("nobody but the host is offered Remove", async () => {
  const page = await room("n=4");
  await stepBack(page);
  await people(page).nth(2).click();
  await expect(line(page).getByRole("button", { name: "Go to" })).toBeVisible();
  await expect(line(page).getByRole("button", { name: "Remove" })).toHaveCount(
    0,
  );
});

test("your own place offers every free colour, and one you take changes over with yours and moves nobody", async () => {
  const page = await room("n=4&crew=some");
  await page.locator("[data-part=self]").click();
  await page.getByRole("button", { name: "Change colour" }).click();
  await still(page);
  await expect(free(page)).toHaveCount(8);
  await expect(line(page)).toContainText("Orange, in Tuesday crew too");
  const spots = () =>
    page
      .locator(".around-one")
      .evaluateAll((all) =>
        all.map((el) => (el as HTMLElement).style.transform),
      );
  const names = () =>
    free(page).evaluateAll((all) => all.map((el) => el.getAttribute("title")));
  const before = await spots();
  const stood = await names();
  await page.getByRole("button", { name: "Take red" }).click();
  await expect(line(page)).toContainText("Red, in Tuesday crew too");
  expect(await spots()).toEqual(before);
  expect(await names()).toEqual(
    stood.map((name) => (name === "Red" ? "Orange" : name)),
  );
  await expect(people(page).first()).toHaveAccessibleName("You, red");
  expect(
    await lab(page, ({ store }) =>
      store.participants.map((p) => parseInt(p.color.slice(1), 16) % 12),
    ),
  ).toEqual([10, 5, 2, 4]);
  // Somebody else takes one, and it stops being offered.
  await lab(page, (r) => r.steal());
  await expect(free(page)).toHaveCount(8);
  await expect(people(page).nth(1)).not.toHaveAccessibleName("Ivo, blue");
});

test("a full crew is told why there is nothing to take, and a finished room keeps its colours", async () => {
  const full = await room("n=4&crew=full");
  await stepBack(full);
  await people(full).first().click();
  await expect(line(full)).toContainText(
    "Every colour is taken until somebody leaves Tuesday crew",
  );
  await expect(free(full)).toHaveCount(0);

  const solved = await room("n=4&solved=1");
  await expect(solved.locator("[data-form=play]")).toBeVisible();
  await expect(faces(solved)).toHaveAttribute("aria-expanded", "false");
  await stepBack(solved);
  await people(solved).first().click();
  await expect(line(solved)).toContainText(/Orange\s*\d+ squares/);
  await expect(free(solved)).toHaveCount(0);
  await solved.keyboard.press("Escape");
  await solved.keyboard.press("Escape");
  await expect(solved.locator(".around")).toHaveCount(0);
  await solved.locator("[data-part=self]").click();
  await expect(
    solved.getByRole("button", { name: "Change colour" }),
  ).toHaveCount(0);
});

test("on a finished board one light answers to the places round it and to the sentence beside it", async () => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 440, height: 956 },
  ]) {
    const page = await room("room=four", { viewport });
    const lit = () =>
      page.evaluate(() => {
        const svg = document.querySelector<SVGElement>(".er-stage .eg-board")!;
        return svg.hasAttribute("data-lit")
          ? [
              svg.querySelectorAll("g[data-on]").length,
              svg.style.getPropertyValue("--lit"),
            ]
          : null;
      });
    const chair = (i: number) => people(page).nth(i);
    const colour = (i: number) =>
      chair(i).evaluate((el) =>
        getComputedStyle(el).getPropertyValue("--person"),
      );
    // The reader's own squares are lit from the sentence, as they are just after the ceremony.
    const part = (name: string) =>
      page.locator(".ps").getByRole("button", { name: new RegExp(`^${name}`) });
    await part("Everyone").click();
    await part("You were").click();
    await page.mouse.move(1, 1);
    await expect.poll(async () => (await lit())?.[0]).toBe(51);
    await stepBack(page);
    // Each place in turn, the reader's own among them, and nobody else's with it.
    for (const [i, many] of [
      [1, 55],
      [2, 56],
      [0, 51],
      [3, 24],
    ] as const) {
      await chair(i).click();
      await expect.poll(lit).toEqual([many, await colour(i)]);
      await expect(line(page)).toContainText(`${many} squares`);
      await expect(page.locator('.ps [aria-pressed="true"]')).toHaveCount(1);
    }
    // The same one again puts the board back, and not the light it took.
    await chair(3).click();
    await expect.poll(lit).toBeNull();
    // A part of the sentence takes the light from a place.
    await chair(1).click();
    await part("Sena").click();
    await page.mouse.move(1, 1);
    await expect.poll(async () => (await lit())?.[0]).toBe(56);
    await expect(chair(1)).toHaveAttribute("aria-pressed", "false");
    // The board coming near again puts the light out.
    await chair(1).click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.locator(".around")).toHaveCount(0);
    await expect.poll(lit).toBeNull();
    // Off the finish, a place pressed goes there first. Playing puts it back.
    await page.keyboard.press("Escape");
    await page.keyboard.press("ArrowLeft");
    await stepBack(page);
    await chair(1).click();
    await expect.poll(async () => (await lit())?.[0]).toBe(55);
    await page.getByRole("button", { name: "Play the solve" }).click();
    await expect.poll(lit).toBeNull();
    await expect(chair(1)).toHaveAttribute("aria-pressed", "false");
  }
});

test("a room being solved opens with a look round and then the board, once in a tab, and waits for whoever started it", async () => {
  const joined = await room("n=4&opens=1");
  await expect(people(joined)).toHaveCount(4);
  await expect(joined.locator(".around")).toHaveCount(0, { timeout: 4_000 });
  await joined.reload();
  await expect(board(joined)).toBeVisible();
  await staysAt(() => joined.locator(".around").count(), 0, 600);
  await stepBack(joined);

  // A press before the board is back is not lost.
  const hasty = await room("n=4&opens=1&empty=1");
  await expect(people(hasty)).toHaveCount(4);
  await hasty.locator('.board g[data-cell="113"] > rect').first().click();
  await expect(hasty.locator(".around")).toHaveCount(0);
  expect(await yours(hasty)).toBe(113);
  // Nor is a Tab, which is the next clue there and not the way to the people.
  const quick = await room("n=4&opens=1&host=1&empty=1");
  await expect(people(quick)).toHaveCount(4);
  const first = await yours(quick);
  await quick.keyboard.press("Tab");
  await expect(quick.locator(".around")).toHaveCount(0);
  expect(await yours(quick)).toBeGreaterThan(first);

  const solved = await room("n=4&opens=1&solved=1");
  await expect(solved.locator("[data-form=play]")).toBeVisible();
  await staysAt(() => solved.locator(".around").count(), 0, 1_000);

  const started = await room("n=4&opens=1&host=1&empty=1");
  await staysAt(() => people(started).count(), 4, 2_600);
  await started.keyboard.press("a");
  await expect(started.locator(".around")).toHaveCount(0);

  // Nobody is company but somebody here: not alone, nor with everybody else of the crew still to come.
  for (const query of ["n=1&opens=1", "n=1&crew=5&opens=1"]) {
    const alone = await room(query);
    await staysAt(() => alone.locator(".around").count(), 0, 400);
  }
});

test("alone it steps back as anywhere, by the key, a pinch and Change colour, and eleven colours are free", async () => {
  const page = await room("n=1&crew=none");
  const full = await still(page);
  await stepBack(page);
  expect(await width(page)).toBeLessThan(full * 0.75);
  await expect(people(page)).toHaveCount(1);
  // It waits for a press, as with anybody else there.
  await staysAt(() => people(page).count(), 1, 600);
  await page.keyboard.press("Escape");
  expect(await still(page)).toBe(full);
  await page.locator("[data-part=self]").click();
  await page.getByRole("button", { name: "Change colour" }).click();
  await expect(line(page)).toContainText("Your colour");
  await expect(free(page)).toHaveCount(11);

  const phone = await room("n=1&crew=none", PHONE);
  const size = await still(phone);
  await fingers(phone, 120, 50);
  await expect(people(phone)).toHaveCount(1);
  expect(await still(phone)).toBeLessThan(size * 0.75);
  await fingers(phone, 40, 90);
  await expect(phone.locator(".around")).toHaveCount(0);
  expect(await still(phone)).toBe(size);
});

test("whoever of the crew has not come has an outline, which says so and fills where it stands as they come in", async () => {
  const page = await room("n=2&crew=5", PHONE);
  await still(page);
  await page.keyboard.press("-");
  await still(page);
  const outlines = page.locator('.around-one[data-stands="toCome"]');
  await expect(people(page)).toHaveCount(5);
  await expect(outlines).toHaveCount(3);
  const sena = page.getByRole("button", { name: "Sena, teal, not here yet" });
  await sena.click();
  await expect(line(page)).toContainText("Not here yet");
  await expect(line(page).getByRole("button")).toHaveCount(0);
  await expect(page.locator("g[data-lit]")).toHaveCount(0);
  const spots = () =>
    page
      .locator(".around-one")
      .evaluateAll((all) =>
        all.map((el) => (el as HTMLElement).style.transform),
      );
  const before = await spots();
  await lab(page, (r) => r.arrive());
  await expect(outlines).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: "Sena, teal", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(line(page)).not.toContainText("Not here yet");
  expect(await spots()).toEqual(before);

  // Not to somebody who is not in the crew, and nobody is still to come once the puzzle is over.
  for (const query of ["n=2&crew=none", "n=2&crew=5&solved=1"]) {
    const other = await room(query);
    if (query.includes("solved"))
      await expect(other.locator("[data-form=play]")).toBeVisible();
    await stepBack(other);
    await expect(people(other)).toHaveCount(2);
  }
});

/** Everything round the board, a frame at a time from now on. */
interface Seen {
  readonly t: number;
  readonly board: readonly number[];
  readonly people: readonly (readonly [number, number])[];
  readonly free: readonly (readonly [number, number, number])[];
}
const record = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const w = window as unknown as { seen: Seen[] };
    w.seen = [];
    const spot = (el: Element): [number, number] => {
      const m = new DOMMatrix(getComputedStyle(el).transform);
      return [m.e, m.f];
    };
    const all = (which: string) => Array.from(document.querySelectorAll(which));
    const look = (t: number) => {
      const r = document
        .querySelector("[data-place=board]")!
        .getBoundingClientRect();
      w.seen.push({
        t,
        board: [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10)),
        people: all('.around-one:not([data-stands="free"])').map(spot),
        free: all('.around-one[data-stands="free"]').map((el) => {
          const { opacity, visibility } = getComputedStyle(el);
          return [
            ...spot(el),
            visibility === "hidden" ? 0 : Number(opacity),
          ] as const;
        }),
      });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
const seen = (page: Page): Promise<Seen[]> =>
  page.evaluate(() => (window as unknown as { seen: Seen[] }).seen);

for (const n of [1, 2, 5])
  test(`the free colours of a room of ${n} come in clear of everything on the smallest phone, and nothing at rest moves`, async () => {
    const page = await room(`n=${n}&crew=none`, PHONE);
    await still(page);
    await page.keyboard.press("-");
    await still(page);
    await record(page);
    await people(page).first().click();
    await expect(free(page)).toHaveCount(12 - n);
    await atRest(page, async () =>
      (await seen(page)).at(-1)!.free.flat().join(),
    );
    const said = await seen(page);
    expect(new Set(said.map((one) => one.board.join())).size).toBe(1);
    expect(new Set(said.map((one) => one.people.join())).size).toBe(1);
    // What is drawn: a seat fills 0.86 of its place. A name is its letters.
    const { seats, names } = await page.evaluate(() => ({
      seats: Array.from(document.querySelectorAll(".around-press")).map(
        (el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.x + r.width / 2,
            y: r.y + r.height / 2,
            r: r.width * 0.43,
            free: el.closest('[data-stands="free"]') !== null,
          };
        },
      ),
      names: Array.from(document.querySelectorAll(".around-name b")).map(
        (el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        },
      ),
    }));
    for (const [i, one] of seats.entries()) {
      for (const other of seats.slice(i + 1)) {
        const far = Math.hypot(one.x - other.x, one.y - other.y);
        expect(far).toBeGreaterThan(one.r + other.r + 4);
        if (one.free || other.free) expect(far).toBeGreaterThanOrEqual(44);
      }
      if (!one.free) continue;
      for (const name of names) {
        const dx = Math.max(name.x - one.x, 0, one.x - name.x - name.w);
        const dy = Math.max(name.y - one.y, 0, one.y - name.y - name.h);
        expect(Math.hypot(dx, dy)).toBeGreaterThan(one.r);
      }
    }
  });

test("the free colours turn round wherever they are, and come once an answer that is late has come", async () => {
  /** The furthest anything seen went in one frame, for each millisecond of it. */
  const fastest = (said: readonly Seen[]): number =>
    Math.max(
      ...said.slice(1).map((one, i) => {
        const was = said[i]!;
        return Math.max(
          0,
          ...one.free.map(([x, y, shows], k) => {
            const from = was.free[k];
            return from === undefined || shows === 0 || from[2] === 0
              ? 0
              : Math.hypot(x - from[0], y - from[1]) / (one.t - was.t);
          }),
        );
      }),
    );
  /** Nothing that is out disappears between two frames: they go under the board. */
  const vanish = (said: readonly Seen[]): number =>
    said
      .slice(1)
      .filter(
        (one, i) =>
          one.free.length === 0 &&
          said[i]!.free.some(([, , shows]) => shows > 0),
      ).length;
  const page = await room("n=2&crew=none", PHONE);
  await still(page);
  await page.keyboard.press("-");
  await still(page);
  await record(page);
  const you = people(page).first();
  await you.click();
  await frames(page, 6);
  await you.click();
  await frames(page, 4);
  await you.click();
  await frames(page, 8);
  // Somebody else is pressed while they come, and then the board comes back with them half way.
  await people(page).nth(1).click();
  await expect(line(page)).toContainText("Ivo");
  await expect(free(page)).toHaveCount(0);
  await you.click();
  await frames(page, 8);
  await page.keyboard.press("-");
  await expect(page.locator(".around")).toHaveCount(0);
  const said = await seen(page);
  expect(fastest(said)).toBeLessThan(1.2);
  expect(vanish(said)).toBe(0);

  const late = await room("n=2&crew=none&late=900", PHONE);
  await still(late);
  await late.keyboard.press("-");
  await still(late);
  await people(late).first().click();
  await expect(line(late)).toContainText("Your colour");
  await expect(free(late)).toHaveCount(10);
});

test("a pinch on a trackpad goes there and back, and Control and a scroll stays the browser's", async () => {
  const page = await room("n=4");
  const full = await still(page);
  const box = (await board(page).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.evaluate(() => {
    const w = window as unknown as { kept: boolean[] };
    w.kept = [];
    window.addEventListener("wheel", (e) => {
      if (e.ctrlKey) w.kept.push(e.defaultPrevented);
    });
  });
  const kept = () =>
    page.evaluate(() =>
      (window as unknown as { kept: boolean[] }).kept.splice(0),
    );
  const cdp = await page.context().newCDPSession(page);
  // What a trackpad's pinch is to a page: Control on the event, and no key down.
  const pinch = async (deltaY: number, times: number) => {
    for (let i = 0; i < times; i++) {
      await cdp.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x,
        y,
        deltaX: 0,
        deltaY,
        modifiers: 2,
      });
      await frames(page, 1);
    }
  };
  await pinch(6, 14);
  await expect(people(page)).toHaveCount(4);
  expect(await still(page)).toBeLessThan(full * 0.75);
  expect(new Set(await kept())).toEqual(new Set([true]));
  await pinch(-6, 14);
  await expect(page.locator(".around")).toHaveCount(0);
  expect(await still(page)).toBe(full);
  await kept();
  // Larger at the board is the page's own.
  await pinch(-6, 3);
  expect(new Set(await kept())).toEqual(new Set([false]));

  await page.keyboard.down("Control");
  await pinch(6, 6);
  await page.keyboard.up("Control");
  expect(new Set(await kept())).toEqual(new Set([false]));
  await expect(page.locator(".around")).toHaveCount(0);
  // A small pinch that is let go comes back.
  await pinch(4, 2);
  await expect(page.locator(".around")).toHaveCount(0);
  expect(await still(page)).toBe(full);
});

test("two fingers on a phone go there and back, and leave no square pressed", async () => {
  const page = await room("n=7", {
    ...PHONE,
    viewport: { width: 390, height: 760 },
  });
  const full = await still(page);
  const at = await yours(page);
  await fingers(page, 120, 50);
  await expect(people(page)).toHaveCount(7);
  expect(await still(page)).toBeLessThan(full * 0.75);
  await fingers(page, 40, 90);
  await expect(page.locator(".around")).toHaveCount(0);
  expect(await still(page)).toBe(full);
  expect(await yours(page)).toBe(at);
  // The keys on the glass bring the board back too, with their letter.
  await faces(page).tap();
  await still(page);
  await page.getByRole("button", { name: "Q", exact: true }).tap();
  expect(await still(page)).toBe(full);
});

test("by keyboard alone: to the people, along them, and back to the board", async () => {
  const page = await room("n=4&away=1");
  await stepBack(page);
  const focused = () =>
    page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  await page.keyboard.press("Tab");
  expect(await focused()).toBe("You, orange");
  await page.keyboard.press("Tab");
  expect(await focused()).toBe("Ivo, blue");
  await page.keyboard.press("Enter");
  await expect(line(page)).toContainText("Ivo");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe(
    "Go to",
  );
  await page.keyboard.press("Tab");
  expect(await focused()).toBe("Sena, teal, away");
  await page.keyboard.press("Escape");
  await expect(line(page)).toHaveCount(0);
  await expect(people(page)).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(page.locator(".around")).toHaveCount(0);
  await expect(page.getByTestId("grid")).toBeFocused();
  // The faces by keyboard go on to the people, and the small board is a button there.
  await faces(page).focus();
  await page.keyboard.press("Enter");
  await expect(people(page).first()).toBeFocused();
  await page.getByRole("button", { name: "Back to the board" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".around")).toHaveCount(0);
  await expect(page.getByTestId("grid")).toBeFocused();
});

test("what is said and shown never names the furniture, and everything to press says what it is", async () => {
  const page = await room("n=12&away=1&photos=all&crew=none");
  await stepBack(page);
  await people(page).first().click();
  await expect(line(page)).toBeVisible();
  const said = await page.locator("body").ariaSnapshot();
  expect(said).toContain('group "Everyone in the room"');
  const ours = await page
    .locator(".around, .around-over")
    .evaluateAll((all) =>
      all.flatMap((el) =>
        [el, ...Array.from(el.querySelectorAll("*"))].flatMap((one) => [
          one.getAttribute("aria-label") ?? "",
          one.getAttribute("title") ?? "",
          one.children.length === 0 ? (one.textContent ?? "") : "",
        ]),
      ),
    );
  expect(ours.join(" ")).not.toMatch(/\b(table|chair|seat)s?\b/i);
  for (const button of await page.locator(".around button").all())
    await expect(button).toHaveAccessibleName(/\S/);
});

test("with Reduce Motion the board is there or away, and never in between", async () => {
  const page = await room("n=4", { reducedMotion: "reduce" });
  const full = await still(page);
  await page.evaluate(() => {
    const w = window as unknown as { widths: number[] };
    w.widths = [];
    const look = () => {
      w.widths.push(
        Math.round(
          document.querySelector("[data-place=board]")!.getBoundingClientRect()
            .width,
        ),
      );
      requestAnimationFrame(look);
    };
    look();
  });
  await stepBack(page);
  const small = await width(page);
  expect(small).toBeLessThan(full * 0.75);
  await page.keyboard.press("-");
  await still(page);
  const widths = await page.evaluate(
    () => (window as unknown as { widths: number[] }).widths,
  );
  expect(new Set(widths)).toEqual(
    new Set([Math.round(full), Math.round(small)]),
  );

  // And the free colours fade where they stand.
  const other = await room("n=4", { reducedMotion: "reduce" });
  await stepBack(other);
  await record(other);
  await people(other).first().click();
  await expect
    .poll(async () => (await seen(other)).at(-1)!.free.map(([, , o]) => o))
    .toEqual(Array.from({ length: 8 }, () => 1));
  await people(other).first().click();
  await expect(free(other)).toHaveCount(0);
  const shown = (await seen(other)).filter((one) => one.free.length > 0);
  expect(
    new Set(shown.map((one) => one.free.map(([x, y]) => [x, y]).join())).size,
  ).toBe(1);
  expect(shown.some((one) => one.free.some(([, , o]) => o > 0 && o < 1))).toBe(
    true,
  );
});
