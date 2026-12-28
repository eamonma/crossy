// @vitest-environment happy-dom
// What waits for the reader, on home (design/solve/ASKING.md A18 to A21).
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskedRoom } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { standing } from "../domain/ending";
import { SidebarProvider } from "../components/ui/sidebar";
import { Toaster, dismissToasts } from "../components/ui/sonner";
import { ThemeProvider } from "../ui/useTheme";
import { InvitationsProvider } from "../crews/InvitationsProvider";
import { Home } from "../ui/Home";
import type { GameSummary } from "../ui/homeData";
import { askBy, roomOf } from "./fixture";
import { roomsShown } from "./useHomeAsks";

const API = "https://api.test";
const game = (gameId: string): GameSummary => ({
  gameId,
  name: null,
  role: "solver",
  createdAt: "2026-12-27T18:00:00.000Z",
  createdBy: "greg",
  memberCount: 1,
  members: [],
  completedAt: null,
  abandonedAt: null,
  lastActivityAt: null,
  puzzle: {
    puzzleId: "p",
    rows: 3,
    cols: 3,
    title: `Puzzle ${gameId}`,
    mask: ["..#", "...", "#.."],
  },
});

let host: HTMLElement;
let root: Root;
let rooms: AskedRoom[];
let join: () => Response;
let calls: string[];
let opened: unknown[];

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  vi.useFakeTimers();
  calls = [];
  opened = [];
  join = () => Response.json({ gameId: "g2", role: "solver" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace(API, "");
      const body = typeof init?.body === "string" ? ` ${init.body}` : "";
      calls.push(`${init?.method ?? "GET"} ${path}${body}`);
      if (path === "/asks") return Response.json({ rooms });
      if (path.endsWith("/join")) return join();
      if (path.endsWith("/asks")) return new Response(null, { status: 204 });
      return new Response("{}", { status: 404 });
    }),
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => {
    dismissToasts();
    await vi.advanceTimersByTimeAsync(1000);
    root.unmount();
  });
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const BEARER = {
  getToken: () => Promise.resolve("t"),
  refresh: () => Promise.resolve(null),
};
async function home(games: GameSummary[]) {
  await act(async () =>
    root.render(
      <ThemeProvider>
        <SidebarProvider>
          <InvitationsProvider
            you="me"
            guest={false}
            apiBase={API}
            bearer={BEARER}
            epoch="home"
            board={false}
            open={null}
            rooms={null}
            onRoom={() => {}}
            onCrew={() => {}}
            onWait={() => Promise.resolve(null)}
            onAsked={(gameId, clue) => opened.push([gameId, clue])}
          >
            <Home
              surface="games"
              apiBase={API}
              bearer={BEARER}
              session={{
                userId: "me",
                displayName: "Me",
                isAnonymous: false,
                avatarUrl: null,
              }}
              games={{ phase: "ready", data: games }}
              reloadGames={() => {}}
              onOpenGame={() => {}}
              onNewGame={() => {}}
              onCreate={() => {}}
              onCrew={() => {}}
              onAllCrews={() => {}}
            />
          </InvitationsProvider>
        </SidebarProvider>
        <Toaster />
      </ThemeProvider>,
    ),
  );
  await wait(20);
}
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => (b.getAttribute("aria-label") ?? b.textContent) === label,
  )!;
const press = async (label: string) => {
  await act(async () => button(label).click());
  await wait(50);
};
const says = (text: string) => document.body.textContent!.includes(text);
const cards = () => document.querySelectorAll("[data-ask-card]").length;

describe("A20 home", () => {
  it("A20: a room the reader is in says so on its own card, and has no second one", async () => {
    rooms = [roomOf("g1", [askBy("greg", 36, "down")])];
    await home([game("g1"), game("g9")]);
    expect(cards()).toBe(1);
    expect(says("Greg asked you about 36 Down")).toBe(true);
    expect(says("Harbor sight at dawn")).toBe(true);
    expect(document.body.textContent!.split("Puzzle g1")).toHaveLength(2);
    expect(says("Puzzle g9")).toBe(true);
    expect(button(Copy.asking.home.join)).toBeUndefined();
  });

  it("A20: more than one clue is one line with everybody who asked, and how many", async () => {
    rooms = [
      roomOf("g1", [
        askBy("ana", 4, "across"),
        askBy("greg", 4, "across"),
        askBy("greg", 2, "down"),
      ]),
    ];
    await home([]);
    expect(says("Ana and Greg asked you about 2 clues")).toBe(true);
  });

  it("A18, A20: a room they are not in has Join, which comes in and opens it on the newest clue", async () => {
    rooms = [
      roomOf("g2", [askBy("greg", 36, "down"), askBy("greg", 4, "across")], {
        inRoom: false,
      }),
    ];
    await home([]);
    await press(Copy.asking.home.join);
    expect(calls).toContain("POST /games/g2/asks/join");
    // The room it opens is one being solved, before the room has said so.
    expect(standing("g2")).toBe("ongoing");
    expect(opened).toEqual([
      ["g2", { number: 36, direction: "down", wasFilled: false }],
    ]);
  });

  it.each([
    ["ASK_ENDED", 409, Copy.asking.ended],
    ["DENIED", 403, Copy.common.removedByHost],
  ])("A19: %s stays on home and says why", async (error, status, line) => {
    join = () => Response.json({ error, message: "" }, { status });
    rooms = [roomOf("g2", [askBy("greg", 36, "down")], { inRoom: false })];
    await home([]);
    await press(Copy.asking.home.join);
    expect(says(line)).toBe(true);
    expect(opened).toEqual([]);
  });

  it("A20: GET /asks is read again every 30 seconds while home is looked at", async () => {
    rooms = [];
    await home([]);
    await wait(30_000);
    expect(calls.filter((c) => c === "GET /asks")).toHaveLength(2);
  });

  it("A20: a card that arrives waits for the page to be left alone", () => {
    const one = roomOf("g1", [askBy("greg", 36, "down")]);
    const two = roomOf("g2", [askBy("ana", 4, "across")]);
    expect(roomsShown(null, [one], false)).toEqual([one]);
    expect(roomsShown([one], [two, one], false)).toEqual([one]);
    expect(roomsShown([one], [two, one], true)).toEqual([two, one]);
    // What is on a card that is there already is never held back, and none goes from under a finger.
    const more = roomOf("g1", [askBy("ana", 2, "down"), ...one.asks]);
    expect(roomsShown([one], [more], false)).toEqual([more]);
    expect(roomsShown([one], [], false)).toEqual([one]);
  });
});

describe("A21 mute", () => {
  it("A21: muting a room changes nothing on its card but the button", async () => {
    rooms = [roomOf("g1", [askBy("greg", 36, "down")])];
    await home([]);
    await press(Copy.asking.mute.mute);
    expect(calls).toContain('PATCH /games/g1/asks {"notifications":"muted"}');
    expect(says(Copy.asking.mute.muted)).toBe(true);
    expect(says("Greg asked you about 36 Down")).toBe(true);
    await press(Copy.asking.mute.unmute);
    expect(calls).toContain('PATCH /games/g1/asks {"notifications":"on"}');
    expect(button(Copy.asking.mute.mute)).toBeDefined();
  });
});
