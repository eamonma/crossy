// One whole run of Slop (PROTOCOL.md section 12e; design/slop/ARCHITECTURE.md): the API and the maker, each
// a process of its own as its own role, with nothing between them but Postgres. The model is a stand-in;
// the words, the builder and the grid are real. Somebody asks, friends gather, and everyone is seated: once
// over the routes, and once in two browsers on the built client, to a solved board.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { signedIn } from "./signedIn";

const harness = new SmokeHarness();
let browser: Browser;
const errors: string[] = [];
test.beforeAll(async () => {
  test.setTimeout(120_000);
  // Each answer of the model takes a while, so there is a wait to see.
  await harness.start({
    features: ["slop", "slopmaking"],
    maker: { pauseMs: 4_000 },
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

interface Wait {
  readonly waitingRoomId: string;
  readonly link: string;
  readonly ask: {
    readonly state: string;
    readonly words: string | null;
    readonly title: string | null;
    readonly mask: readonly string[] | null;
  };
  readonly gameId: string | null;
}
interface Game {
  readonly puzzleTitle: string;
  readonly puzzleAuthor: string;
  readonly puzzle: { readonly rows: number; readonly cols: number };
  readonly members: readonly {
    readonly userId: string;
    readonly role: string;
  }[];
}
interface Person {
  readonly userId: string;
  readonly token: string;
}

async function call<T>(
  { token }: Person,
  path: string,
  method = "GET",
  body?: object,
): Promise<T> {
  const res = await fetch(`${harness.apiUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body !== undefined && { "content-type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(`${method} ${path} answered ${res.status}`);
  return (await res.json()) as T;
}

test("somebody asks, friends wait with them, and everyone is seated in the finished puzzle", async () => {
  test.setTimeout(180_000);
  const mara = await harness.account("Mara");
  const ivo = await harness.account("Ivo");
  const guest = await harness.guest();

  const asked = await call<Wait>(mara, "/slop/rooms", "POST", {
    words: "a quiet farm",
    size: 9,
    level: "easy",
  });
  const token = asked.link.split("/").at(-1)!;
  for (const friend of [ivo, guest])
    expect(await call(friend, `/slop/link/${token}/join`, "POST")).toEqual({
      waitingRoomId: asked.waitingRoomId,
    });

  const seen: Wait[] = [];
  await expect
    .poll(
      async () => {
        const wait = await call<Wait>(
          ivo,
          `/slop/rooms/${asked.waitingRoomId}`,
        );
        seen.push(wait);
        return wait.gameId;
      },
      { timeout: 90_000, intervals: [100] },
    )
    .not.toBeNull();
  const { gameId, ask } = seen.at(-1)!;
  expect(ask).toMatchObject({ state: "ready", words: "a quiet farm" });
  expect(ask.mask!.join("")).toMatch(/^[.#]{81}$/);
  // The grid takes four seconds, so a friend who looks this often has seen the title before the pattern.
  expect(seen.some(({ ask }) => ask.title !== null && ask.mask === null)).toBe(
    true,
  );

  for (const person of [mara, ivo, guest]) {
    const game = await call<Game>(person, `/games/${gameId}`);
    expect(game.puzzle).toMatchObject({ rows: 9, cols: 9 });
    expect(game.puzzleTitle).toBe(ask.title);
    expect(game.puzzleAuthor).toBe("Slop, for Mara");
    expect(
      Object.fromEntries(game.members.map((m) => [m.userId, m.role])),
    ).toEqual({
      [mara.userId]: "host",
      [ivo.userId]: "solver",
      [guest.userId]: "spectator",
    });
  }
  // She can ask again: nothing of hers is still running.
  const { games } = await call<{ games: readonly { gameId: string }[] }>(
    mara,
    "/games",
  );
  expect(games.map((game) => game.gameId)).toContain(gameId);
  await call(mara, "/slop/rooms", "POST", {
    words: "shrimp law",
    size: 9,
    level: "easy",
  });
});

interface Crossy {
  readonly store: {
    readonly sync: string;
    readonly status: string;
    placeLetter(cell: number, value: string): void;
  };
}
const crossy = <T>(page: Page, look: (crossy: Crossy) => T): Promise<T> =>
  page.evaluate(
    `(${look.toString()})(window.__crossy ?? { store: {} })`,
  ) as Promise<T>;

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const pattern = (page: Page) => page.getByTestId("slop-pattern");

/** Everything the API and the session have told a page, so far. */
function heardBy(page: Page): string[] {
  const heard: string[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith(harness.apiUrl))
      void response.text().then(
        (body) => heard.push(body),
        () => undefined,
      );
  });
  page.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => heard.push(String(payload))),
  );
  return heard;
}

/** Every string there is in a page's memory. */
async function memoryOf(page: Page): Promise<ReadonlySet<string>> {
  const devtools = await page.context().newCDPSession(page);
  let snapshot = "";
  devtools.on(
    "HeapProfiler.addHeapSnapshotChunk",
    ({ chunk }) => (snapshot += chunk),
  );
  await devtools.send("HeapProfiler.takeHeapSnapshot");
  await devtools.detach();
  return new Set((JSON.parse(snapshot) as { strings: string[] }).strings);
}

/** Every answer of a grid, as its words read. */
function answersOf(solution: readonly (string | null)[], size: number) {
  const lines = Array.from({ length: size }, (_, i) => [
    solution.slice(i * size, (i + 1) * size),
    solution.filter((_, cell) => cell % size === i),
  ]).flat();
  return lines.flatMap((line) =>
    line
      .map((square) => square ?? " ")
      .join("")
      .split(" ")
      .filter((word) => word.length > 1),
  );
}

const boxOf = async (page: Page, selector: string) =>
  (await page.locator(selector).first().boundingBox())!;

test("in two browsers: she asks, he has only the link, and the clues land on the pattern they waited at", async () => {
  test.setTimeout(240_000);
  const mara = await harness.account("Mara Lindqvist");
  const ivo = await harness.account("Ivo Brandt");
  const [hers, his] = [
    await signedIn(browser, harness, mara, errors),
    await signedIn(browser, harness, ivo, errors),
  ];
  await hers.grantPermissions(["clipboard-read", "clipboard-write"]);
  const [her, him] = [await hers.newPage(), await his.newPage()];
  // He is on a phone.
  await him.setViewportSize({ width: 390, height: 844 });
  const heard = [heardBy(her), heardBy(him)];

  // She asks.
  await her.goto(harness.webUrl);
  await button(her, "Slop").click();
  await her
    .getByLabel("What should the puzzle be about?")
    .fill("a quiet farm in the hills");
  await her.getByRole("radio", { name: "9 × 9" }).click();
  await her.getByRole("radio", { name: "Easy" }).click();
  await button(her, "Make the puzzle").click();
  await her.waitForURL(/\/slop\/[A-Za-z0-9_-]{22}$/);
  await expect(her.getByTestId("waiting-room")).toBeVisible();
  await button(her, "Copy room link").click();
  const link = await her.evaluate(() => navigator.clipboard.readText());
  const address = `${harness.webUrl}${new URL(link).pathname}`;
  await expect(her).toHaveTitle("Making a puzzle · Crossy");
  // What a page holds before there is a grid is the program's own: "ERROR" is a word too.
  const program = await memoryOf(her);

  // He has the link and nothing else, and comes in while the puzzle is being made.
  await him.goto(address);
  await expect(
    him.getByText("Mara Lindqvist is in the waiting room."),
  ).toBeVisible();
  await button(him, "Join the waiting room").click();
  await expect(him.getByTestId("waiting-room")).toBeVisible();
  await expect(
    her.getByRole("listitem").filter({ hasText: "Ivo" }),
  ).toBeVisible();

  // The pattern settles, and each of them picks a square.
  for (const page of [her, him])
    await expect(pattern(page)).toHaveAttribute("data-picks", "true", {
      timeout: 60_000,
    });
  await expect(her.getByRole("heading", { name: "Field Work" })).toBeVisible();
  // She would rather pick than play snake for one.
  await button(her, "Pick a square instead").click();
  await expect(pattern(her)).toBeFocused();
  await her.keyboard.press("ArrowDown");
  await expect(her.getByTestId("slop-start")).toBeVisible();
  await her.keyboard.press("ArrowDown");
  await her.keyboard.press("ArrowRight");
  const start = await her.getByTestId("slop-start").evaluate((square) => {
    const [x, y] = ["x", "y"].map((side) =>
      Math.floor(Number(square.getAttribute(side)) / 36),
    );
    return y! * 9 + x!;
  });
  await expect(
    him.getByRole("listitem").filter({ hasText: "Mara" }),
  ).toContainText("Starting at");
  const stood = [
    await boxOf(her, "[data-testid=slop-pattern] svg"),
    await boxOf(him, "[data-testid=slop-pattern] svg"),
  ];
  const memories = [await memoryOf(her), await memoryOf(him)];
  const before = heard.map((all) => all.join("\n"));
  // Both were read while there was no game.
  expect(new URL(her.url()).pathname).toContain("/slop/");
  expect(before.every((all) => !all.includes('"clues":{'))).toBe(true);

  // Nobody presses anything.
  for (const page of [her, him]) {
    await page.waitForURL(/\/game\//, { timeout: 60_000 });
    await expect
      .poll(() => crossy(page, ({ store }) => store.sync))
      .toBe("live");
  }
  const gameId = new URL(her.url()).pathname.split("/")[2]!;
  for (const [i, page] of [her, him].entries()) {
    const landed = await boxOf(page, "[data-testid=grid] svg");
    for (const side of ["x", "y", "width", "height"] as const)
      expect(Math.abs(landed[side] - stood[i]![side]), side).toBeLessThan(0.5);
  }
  // Her first cursor is the square she picked, and the board has the keys.
  await expect(
    her.locator(`[data-testid=grid] [data-square="${start}"]`),
  ).toHaveAttribute("fill", "var(--cell-current)");
  await expect(her.getByTestId("grid")).toBeFocused();
  await button(her, "Field Work").click();
  await expect(her.getByText("By Slop, for Mara Lindqvist")).toBeVisible();
  await her.keyboard.press("Escape");
  // The art has gone.
  await expect(her.locator(".slop-mascot")).toHaveCount(0);

  // INV-6: until there was a game, neither browser had been told an answer or a clue, or held one.
  const solution = await harness.solutionOf(gameId);
  const answers = [...new Set(answersOf(solution, 9))];
  expect(answers.length).toBeGreaterThan(15);
  for (const all of before)
    expect(
      answers.filter(
        (answer) =>
          answer.length > 3 && new RegExp(`\\b${answer}\\b`).test(all),
      ),
    ).toEqual([]);
  for (const memory of memories) {
    expect(
      answers.filter(
        (answer) =>
          answer.length > 3 && memory.has(answer) && !program.has(answer),
      ),
    ).toEqual([]);
    expect([...memory].filter((text) => /^Xq\d+z/.test(text))).toEqual([]);
  }

  // To a solved board.
  await her.evaluate((letters) => {
    const { store } = (window as unknown as { __crossy: Crossy }).__crossy;
    letters.forEach((letter, cell) => {
      if (letter !== null) store.placeLetter(cell, letter);
    });
  }, solution);
  for (const page of [her, him])
    await expect
      .poll(() => crossy(page, ({ store }) => store.status), {
        timeout: 30_000,
      })
      .toBe("completed");

  // The link, after the solve: who solved, and a room of one's own. Never the finished board.
  const sena = await harness.account("Sena Okafor");
  const late = await (await signedIn(browser, harness, sena, errors)).newPage();
  await late.goto(address);
  await expect(
    late.getByText("Mara Lindqvist and Ivo Brandt solved the puzzle."),
  ).toBeVisible();
  await button(late, "Solve the puzzle").click();
  await late.waitForURL(/\/game\//);
  expect(late.url()).not.toContain(gameId);
  await expect
    .poll(() => crossy(late, ({ store }) => store.status))
    .toBe("ongoing");
  // Someone who was there goes back to the room.
  await him.goto(address);
  await button(him, "Solve the puzzle").click();
  await him.waitForURL(new RegExp(`/game/${gameId}`));
});

test("words kept to whoever typed them, a stop, and another try with the link he already has", async () => {
  test.setTimeout(180_000);
  const mara = await harness.account("Mara Lindqvist");
  const ivo = await harness.account("Ivo Brandt");
  const her = await (await signedIn(browser, harness, mara, errors)).newPage();
  const him = await (await signedIn(browser, harness, ivo, errors)).newPage();
  const heard = heardBy(him);

  await her.goto(`${harness.webUrl}/slop`);
  await her
    .getByLabel("What should the puzzle be about?")
    .fill("Priya rows and hates coriander");
  await her.getByRole("switch", { name: "Keep the words private" }).click();
  await button(her, "Make the puzzle").click();
  await expect(her.getByTestId("waiting-room")).toBeVisible();
  const address = her.url();
  await him.goto(address);
  await expect(
    him.getByText("Mara Lindqvist asked Slop for a crossword."),
  ).toBeVisible();
  await button(him, "Join the waiting room").click();
  await expect(him.getByText("The words are private")).toBeVisible();

  // Asking again from anywhere leads to the puzzle being made.
  await her.goto(`${harness.webUrl}/slop`);
  await her.waitForURL(address);
  await button(her, "Stop making the puzzle").click();
  await expect(her.getByText("You stopped the puzzle").first()).toBeVisible();
  await expect(
    him.getByText("Mara Lindqvist stopped the puzzle").first(),
  ).toBeVisible();
  // Nothing he was sent held a word of them.
  expect(heard.join("\n")).not.toMatch(/coriander/i);

  await button(her, "Change the words").click();
  await her
    .getByLabel("What should the puzzle be about?")
    .fill("a quiet farm at dawn");
  await her.getByRole("switch", { name: "Keep the words private" }).click();
  await button(her, "Make the puzzle").click();
  await expect(him.getByText(/a quiet farm at dawn/).first()).toBeVisible();
  // Nothing of hers is left running for whoever is next.
  await button(her, "Stop making the puzzle").click();
  await expect(her.getByText("You stopped the puzzle").first()).toBeVisible();
});
