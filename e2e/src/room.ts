// A room as every spec opens, fills and finishes one. What a room knows is read from the page's own store,
// which the client leaves on its window.

import { expect } from "@playwright/test";
import type { ConsoleMessage, Page } from "@playwright/test";
import type { SmokeHarness } from "./harness";

interface RoomFrame {
  readonly type: string;
  readonly row?: number;
  readonly playback?: { readonly row: number } | null;
  readonly by?: string;
  readonly via?: string;
}
export interface RoomStore {
  readonly sync: string;
  readonly seq: number;
  readonly status: string;
  readonly selfUserId: string | null;
  readonly cursors: ReadonlyMap<
    string,
    {
      readonly userId: string;
      readonly cell: number;
      readonly direction: string;
    }
  >;
  renderValue(cell: number): string | null;
  renderHand(cell: number): string | undefined;
  placeLetter(
    cell: number,
    value: string,
    commandId?: string,
    pencil?: boolean,
    hand?: string,
  ): void;
  clearCell(cell: number): void;
  /** A frame as the server would send it, to this page alone. */
  receive(frame: object): void;
  connectionLost(): void;
  react(emoji: string, cell: number): void;
  /** Tells what was last said of the room at once, then all that follows. */
  subscribeRoomFeed(listener: (frame: RoomFrame) => void): () => void;
}
declare global {
  interface Window {
    __crossy?: { readonly store: RoomStore; drop(): void };
  }
}

/** A room's address for somebody who comes with a token, and no sign-in of the page's own. */
export const roomUrl = (
  harness: SmokeHarness,
  gameId: string,
  token: string,
): string =>
  `${harness.webUrl}/game/${gameId}` +
  `?api=${encodeURIComponent(harness.apiUrl)}` +
  `&token=${encodeURIComponent(token)}`;

/** Wait until the room is live: the server has this page's hello, and what is typed now is kept. */
export async function live(page: Page): Promise<void> {
  // Long enough for a page that is still walking its reconnect backoff (PROTOCOL.md section 7).
  await page.waitForFunction(
    () => window.__crossy?.store.sync === "live",
    null,
    { timeout: 60_000 },
  );
}

/**
 * Come to a room as somebody who has been in it already in this tab, so that it opens at the board. The first
 * time, a room with somebody else in it opens with everyone round the board (apps/web/src/around/). For a
 * spec that measures the board; any other just presses, since a press goes through to its square.
 */
export async function beenBefore(page: Page, gameId: string): Promise<void> {
  await page.addInitScript(
    (key) => sessionStorage.setItem(key, "1"),
    `crossy:looked:${gameId}`,
  );
}

/** Whether the browser is only telling that a solved puzzle ends with nothing: that answer is a 404
 * (PROTOCOL.md section 12), and a browser reports every one as an error. */
export const noEnding = (message: ConsoleMessage): boolean =>
  message.location().url.endsWith("/ending");

/** Open a room, and wait until it is live. `more` goes on the end of the address. */
export async function openRoom(
  page: Page,
  harness: SmokeHarness,
  gameId: string,
  token: string,
  more = "",
): Promise<void> {
  await page.goto(roomUrl(harness, gameId, token) + more);
  await live(page);
}

/** The first squares of the board as this page shows them, what it has sent and not yet heard back
 * included (INV-10). */
export const squares = (page: Page, count = 25): Promise<(string | null)[]> =>
  page.evaluate((n) => {
    const store = window.__crossy?.store;
    return store === undefined
      ? []
      : Array.from({ length: n }, (_, cell) => store.renderValue(cell));
  }, count);

/** Type letters into the harness's 5 by 5 from its first square, as a person does: a row, then Tab. */
export async function typeRows(
  page: Page,
  rows: readonly string[] = Array<string>(5).fill("ABCDE"),
): Promise<void> {
  await page.locator("[data-testid=grid]").focus();
  for (const [n, row] of rows.entries()) {
    if (n > 0) await page.keyboard.press("Tab");
    await page.keyboard.type(row, { delay: 30 });
    await expect
      .poll(async () =>
        (await squares(page)).slice(n * 5, n * 5 + row.length).join(""),
      )
      .toBe(row);
  }
}

/** Fill the 5 by 5 at once, the same word in each row. */
export const fill = (page: Page, row = "ABCDE"): Promise<void> =>
  page.evaluate((letters) => {
    for (let cell = 0; cell < 25; cell += 1)
      window.__crossy!.store.placeLetter(cell, letters[cell % 5]!);
  }, row);

/** Wait until the room is solved, as this page has it from the server. */
export async function solved(page: Page): Promise<void> {
  await page.waitForFunction(
    () => window.__crossy?.store.status === "completed",
    null,
    { timeout: 30_000 },
  );
}
