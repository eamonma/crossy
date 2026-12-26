// @vitest-environment happy-dom
// The rooms on home, from what the server is asked to what the page says: read again on coming back to the
// tab, every room reachable however many there are, and a read that failed never passed over.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { Copy } from "@crossy/copy/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { createMockIdentity } from "./identity";
import type { GameSummary, PuzzleSummary } from "./ui/homeData";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
};
const PAGE = 50;
/** The nth newest room, solved. */
const room = (n: number, over: Partial<GameSummary> = {}): GameSummary => ({
  gameId: `g${n}`,
  name: `Room ${n}`,
  role: "solver",
  createdAt: new Date(Date.UTC(2026, 5, 1) - n * 60_000).toISOString(),
  createdBy: "u1",
  memberCount: 2,
  members: [],
  completedAt: "2026-06-02T00:00:00.000Z",
  abandonedAt: null,
  lastActivityAt: null,
  puzzle: { puzzleId: "p", rows: 1, cols: 2, title: null, mask: [".."] },
  ...over,
});
const PUZZLE: PuzzleSummary = {
  puzzleId: "p",
  createdAt: "2026-06-01T00:00:00.000Z",
  rows: 1,
  cols: 2,
  features: null,
  title: "Tuesday",
  author: null,
  mask: [".."],
};

let rooms: GameSummary[];
let down: boolean;
let host: HTMLElement;
let root: Root;
/** Each read of the rooms, by where it started. */
let reads: (string | null)[];

function answer(url: URL): Response {
  if (url.pathname === "/puzzles") return Response.json({ puzzles: [PUZZLE] });
  if (url.pathname !== "/games") return new Response("{}", { status: 404 });
  const before = url.searchParams.get("before");
  reads.push(before);
  const page = rooms
    .filter((one) => before === null || one.createdAt < before)
    .slice(0, PAGE);
  return Response.json({
    games: page,
    nextBefore: page.length === PAGE ? page.at(-1)!.createdAt : null,
  });
}

beforeEach(() => {
  reads = [];
  down = false;
  vi.stubGlobal("fetch", (input: string) =>
    down
      ? Promise.reject(new TypeError("offline"))
      : Promise.resolve(answer(new URL(input))),
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

async function open(path: string): Promise<void> {
  window.history.replaceState({}, "", path);
  await act(async () =>
    root.render(
      <App
        config={CONFIG}
        identity={createMockIdentity({
          initialSession: {
            userId: "u1",
            displayName: "Ada",
            isAnonymous: false,
            avatarUrl: null,
          },
        })}
      />,
    ),
  );
}
const comeBack = () =>
  act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
const main = () => host.querySelector("main") ?? host;
const button = (label: string) =>
  [...main().querySelectorAll("button")].find((b) => b.textContent === label);
const press = (label: string) => act(async () => button(label)!.click());
const cards = () => main().querySelectorAll('[data-testid="room-card"]').length;

describe("the rooms on home", () => {
  it("are read again on coming back to the tab, once", async () => {
    rooms = [room(0, { completedAt: null })];
    await open("/");
    expect(reads).toHaveLength(1);
    rooms = [room(0), room(1)];
    await comeBack();
    expect(reads).toHaveLength(2);
    expect(cards()).toBe(2);
  });

  it("are fifty at first, with the older ones a press away", async () => {
    rooms = Array.from({ length: 120 }, (_, n) => room(n));
    await open("/");
    expect(cards()).toBe(PAGE);
    await press(Copy.rooms.showOlder);
    expect(cards()).toBe(2 * PAGE);
    await press(Copy.rooms.showOlder);
    expect(cards()).toBe(120);
    expect(button(Copy.rooms.showOlder)).toBeUndefined();
    // Coming back reads as far down as before, so nothing on screen goes.
    await comeBack();
    expect(cards()).toBe(120);
  });

  it("have no older ones to show when every one is there", async () => {
    rooms = [room(0)];
    await open("/");
    expect(button(Copy.rooms.showOlder)).toBeUndefined();
  });

  it("stay when they could not be read again, under a line that says so", async () => {
    rooms = [room(0)];
    await open("/");
    down = true;
    await comeBack();
    expect(cards()).toBe(1);
    expect(main().textContent).toContain(Copy.rooms.loadFailed);
    down = false;
    await press(Copy.rooms.retry);
    expect(main().textContent).not.toContain(Copy.rooms.loadFailed);
  });

  it("say so by the button when the older ones could not be read, which reads them once pressed again", async () => {
    rooms = Array.from({ length: 60 }, (_, n) => room(n));
    await open("/");
    down = true;
    await press(Copy.rooms.showOlder);
    expect(cards()).toBe(PAGE);
    expect(main().textContent).toContain(Copy.rooms.loadFailed);
    expect(button(Copy.rooms.retry)).toBeUndefined();
    down = false;
    await press(Copy.rooms.showOlder);
    expect(cards()).toBe(60);
  });
});
