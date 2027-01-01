// Deleting an account takes its handwriting with it (DESIGN.md section 8, D54), end to end: the real API, the
// real session service, and a friend's page on the built web client. Ana writes by hand in a room that is
// still open and in one they have finished, and deletes her account. The letters stay, and a moment later her
// hands are nowhere: not in the database, on the friend's page, in the next snapshot or in the replay. Then
// the same with the session down, which the deletion does not mind. The hands are made up.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { SmokeHarness } from "./harness";
import { openRoom, solved } from "./room";

const HAND = "AQECZms1QGZ0zWA";

let harness: SmokeHarness;
let browser: Browser;

test.beforeAll(async () => {
  harness = new SmokeHarness();
  await harness.start({ told: true });
  browser = await launchBrowser();
});
test.afterAll(async () => {
  await browser?.close();
  await harness?.stop();
});

const write = (page: Page, from: number, to: number, hand?: string) =>
  page.evaluate(
    ([first, last, text]) => {
      for (let cell = first; cell < last; cell += 1)
        window.__crossy!.store.placeLetter(
          cell,
          "ABCDE"[cell % 5]!,
          undefined,
          false,
          text,
        );
    },
    [from, to, hand] as const,
  );
const hands = (page: Page) =>
  page.evaluate(() => {
    const { store } = window.__crossy!;
    return Array.from({ length: 25 }, (_, cell) => cell).filter(
      (cell) => store.renderHand(cell) !== undefined,
    );
  });
const call = (path: string, token: string, method = "GET") =>
  fetch(harness.apiUrl + path, {
    method,
    headers: { authorization: `Bearer ${token}` },
  });

test("her hands go with her account, from a room that is open and one that is finished, and her letters stay (D54)", async () => {
  const open = await harness.createGame();
  const done = await harness.createGame(undefined, {
    host: open.hostToken,
    other: open.bToken,
  });
  const ana = await browser.newPage();
  const bo = await browser.newPage();

  // The room they finish: three of its letters are hers and by hand, and one is Bo's.
  await openRoom(ana, harness, done.gameId, done.hostToken);
  await openRoom(bo, harness, done.gameId, done.bToken);
  await write(ana, 0, 3, HAND);
  await write(bo, 3, 4, HAND);
  await write(ana, 4, 25);
  await solved(bo);
  const replay = async () => {
    const res = await call(`/games/${done.gameId}/keystrokes`, done.bToken);
    expect(res.status).toBe(200);
    const { events } = (await res.json()) as {
      events: { cell: number; value: string; hand?: string }[];
    };
    return events;
  };
  const handwritten = async () =>
    (await replay())
      .filter((event) => event.hand !== undefined)
      .map((event) => event.cell)
      .sort((a, b) => a - b);
  expect(await handwritten()).toEqual([0, 1, 2, 3]);

  // The one still open. What she writes here has not all been saved when she goes.
  await openRoom(ana, harness, open.gameId, open.hostToken);
  await openRoom(bo, harness, open.gameId, open.bToken);
  await write(ana, 0, 3, HAND);
  await write(bo, 3, 4, HAND);
  await expect.poll(() => hands(bo)).toEqual([0, 1, 2, 3]);

  const gone = await call("/account", open.hostToken, "DELETE");
  expect(gone.status).toBe(200);

  // Bo is sent the room without them, and a page that opens now gets the same.
  await expect.poll(() => hands(bo)).toEqual([3]);
  const again = await browser.newPage();
  await openRoom(again, harness, open.gameId, open.bToken);
  expect(await hands(again)).toEqual([3]);
  expect(
    await again.evaluate(() =>
      [0, 1, 2, 3].map((cell) => window.__crossy!.store.renderValue(cell)),
    ),
  ).toEqual(["A", "B", "C", "D"]);

  // The replay, and what the database keeps of both rooms, the open one once it has been saved.
  expect(await handwritten()).toEqual([3]);
  expect(await replay()).toHaveLength(25);
  const kept = async (gameId: string) => {
    const letters = await harness.lettersKept(gameId);
    return [
      letters.length,
      letters.filter((row) => row.hand !== null).map((row) => row.cell),
    ];
  };
  expect(await kept(done.gameId)).toEqual([25, [3]]);
  await expect.poll(() => kept(open.gameId)).toEqual([4, [3]]);

  // Bo goes while the session is down. His account is deleted all the same, and his hands as it comes back.
  await harness.stopSession();
  expect((await call("/account", open.bToken, "DELETE")).status).toBe(200);
  expect(await kept(done.gameId)).toEqual([25, [3]]);
  await harness.startSession();
  for (const [gameId, letters] of [
    [done.gameId, 25],
    [open.gameId, 4],
  ] as const)
    await expect.poll(() => kept(gameId)).toEqual([letters, []]);
});
