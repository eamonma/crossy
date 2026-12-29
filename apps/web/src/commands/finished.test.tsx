// @vitest-environment happy-dom
// A finished game's commands in the production room (LiveApp's LiveGame) on the real store and the
// two routes' own shapes, run from the command menu as a person runs them: opened at the sidebar's
// entry, which takes focus back when the menu closes.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { SidebarMenu, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveGame } from "../LiveApp";
import { endgameFixture } from "../demo/endgameFixtures";
import { fixtureTitles } from "../demo/titlesFixture";
import { createMockIdentity } from "../identity";
import type { WsTransport } from "../net/wsTransport";
import { GameStore } from "../store/gameStore";
import { NavPrefsProvider } from "../ui/useNavPrefs";
import { ThemeProvider } from "../ui/useTheme";
import { CommandMenu } from "./CommandMenu";
import { CommandMenuEntry } from "./CommandMenuEntry";
import { CommandMenuProvider, useCommandRegistry } from "./CommandMenuProvider";
import type { CommandRegistry } from "./registry";

const fixture = endgameFixture("four");
const { puzzle } = fixture;
const G = Copy.command.game;
const { play: P, word: W } = Copy.endgame;

let host: HTMLElement;
let root: Root;
let registry: CommandRegistry;

const board = (): Board =>
  ({
    seq: 1,
    status: "completed",
    firstFillAt: "2026-12-01T00:00:00Z",
    completedAt: "2026-12-01T00:20:00Z",
    abandonedAt: null,
    cells: Array.from({ length: puzzle.cols * puzzle.rows }, (_, i) => ({
      v: fixture.letters.get(i) ?? null,
      by: null,
    })),
    checkedWrongCells: [],
    checkCount: 0,
    participants: fixture.members.map((m, i) => ({
      userId: m.userId,
      displayName: m.name,
      avatarUrl: null,
      color: m.color,
      role: i === 0 ? "host" : "solver",
      connected: true,
    })),
    cursors: [],
    recentCommandIds: [],
    stats: null,
  }) as unknown as Board;

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  vi.useFakeTimers();
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: query.includes("min-width"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1400);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(830);
  // happy-dom lays nothing out and has no offsetParent, which the log's tail walks.
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get: () => null,
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  Reflect.deleteProperty(HTMLElement.prototype, "offsetParent");
  host.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const wait = (ms = 50) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

function Registry() {
  registry = useCommandRegistry()!;
  return null;
}

type Answers = "play" | "list" | "waiting";

/** A room opened already finished. */
async function open({
  answers = "play",
  titles = false,
}: { answers?: Answers; titles?: boolean } = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/keystrokes")) {
        if (answers === "waiting") return new Promise<Response>(() => {});
        return Promise.resolve(
          answers === "list"
            ? new Response("{}", { status: 403 })
            : Response.json(fixture.keystrokes),
        );
      }
      if (url.endsWith("/picks"))
        return Promise.resolve(
          Response.json({
            picks: fixture.picks,
            ...(titles ? { titles: { reveal: fixtureTitles(fixture) } } : {}),
          }),
        );
      return Promise.resolve(new Response("{}", { status: 404 }));
    }),
  );
  const selfId = fixture.members[0]!.userId;
  const store = new GameStore({ transport: { send: () => {} } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: selfId, role: "host" },
    board: board(),
  });
  await act(async () =>
    root.render(
      <ThemeProvider>
        <NavPrefsProvider>
          <CommandMenuProvider>
            <Registry />
            <SidebarProvider>
              <TooltipProvider>
                <SidebarMenu>
                  <CommandMenuEntry />
                </SidebarMenu>
                <LiveGame
                  ready={{
                    connection: {
                      store,
                      transport: {} as WsTransport,
                      close: () => {},
                    },
                    puzzle,
                    role: "host",
                    gameId: "g1",
                    code: null,
                    name: "Friday five",
                    apiBase: "https://api.test",
                    selfId,
                    isAnonymous: false,
                    members: [],
                    puzzleTitle: null,
                    puzzleAuthor: null,
                    crew: null,
                  }}
                  identity={createMockIdentity({})}
                  navigate={() => {}}
                  inShell={false}
                  params={new URLSearchParams("token=t")}
                />
                <CommandMenu />
              </TooltipProvider>
            </SidebarProvider>
          </CommandMenuProvider>
        </NavPrefsProvider>
      </ThemeProvider>,
    ),
  );
  await wait(200);
}

const entry = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
    b.textContent?.includes(Copy.shell.nav.search),
  )!;
const rows = () => [...document.querySelectorAll<HTMLElement>("[cmdk-item]")];
const row = (label: string) =>
  rows().find((r) => r.querySelector(".truncate")?.textContent === label);
const LABELS = [
  G.goToClue,
  P.start,
  P.pause,
  W.pauseReplay,
  W.resumeReplay,
  G.titles,
];
const offered = () => LABELS.filter((label) => row(label) !== undefined);
const playKey = () => document.querySelector<HTMLButtonElement>(".er-play")!;
const openWord = () =>
  document.querySelector(".ec-header .ec-label")?.textContent;

async function openMenu() {
  await act(async () => {
    entry().focus();
    entry().click();
  });
  await wait();
}
async function run(label: string) {
  await openMenu();
  await act(async () => row(label)!.click());
  await wait();
  expect(document.querySelector("[cmdk-input]")).toBeNull();
}
/** Go to clue, then the clue with this tag. */
async function goTo(tag: string) {
  await openMenu();
  await act(async () => row(G.goToClue)!.click());
  await wait();
  await act(async () =>
    rows()
      .find((r) => r.textContent?.startsWith(tag))!
      .click(),
  );
  await wait();
}

describe("a finished game's commands, from the sidebar's entry", () => {
  it("offers Go to clue and Play the solve, with the catalog's key", async () => {
    await open();
    await openMenu();
    expect(offered()).toEqual([G.goToClue, P.start]);
    expect(row(P.start)!.textContent).toBe(P.start + Copy.keyboard.key.space);
  });

  it("Play plays the solve, and its row then pauses it", async () => {
    await open();
    await run(P.start);
    expect(playKey().getAttribute("aria-label")).toBe(P.pause);
    await run(P.pause);
    expect(playKey().getAttribute("aria-label")).toBe(P.start);
  });

  it("leaves the keyboard on the play button, so Space pauses instead of pressing the sidebar", async () => {
    await open();
    await run(P.start);
    expect(document.activeElement).toBe(playKey());
    // A browser turns Space on a focused button into its click.
    await act(async () => playKey().click());
    expect(playKey().getAttribute("aria-label")).toBe(P.start);
  });

  it("Go to clue opens that clue's word, and the play row then speaks of its replay", async () => {
    await open();
    await goTo("5A");
    expect(openWord()).toBe("5 Across");
    expect(document.activeElement).toBe(playKey());
    await openMenu();
    expect(offered()).toEqual([G.goToClue, W.pauseReplay]);
    await act(async () => row(W.pauseReplay)!.click());
    await wait();
    await openMenu();
    expect(offered()).toEqual([G.goToClue, W.resumeReplay]);
  });

  it("playback publishes no new rows as it runs", async () => {
    await open();
    await run(P.start);
    const mine = () =>
      registry.snapshot().filter((c) => c.id.startsWith("endgame."));
    const before = mine();
    expect(before.map((c) => c.id)).toEqual([
      "endgame.goToClue",
      "endgame.play",
    ]);
    for (let i = 0; i < 40; i++) {
      await wait(100);
      const now = mine();
      expect(now).toHaveLength(before.length);
      now.forEach((c, k) => expect(c).toBe(before[k]));
    }
    expect(playKey().getAttribute("aria-label")).toBe(P.pause);
  });
});

describe("where a finished game has none of them", () => {
  it("while the answers are on their way", async () => {
    await open({ answers: "waiting" });
    await openMenu();
    expect(rows().length).toBeGreaterThan(0);
    expect(offered()).toEqual([]);
  });

  it("for somebody with only the list of moments: nothing plays and no word opens", async () => {
    await open({ answers: "list", titles: true });
    expect(document.querySelector('[data-form="list"]')).not.toBeNull();
    await openMenu();
    expect(offered()).toEqual([]);
  });

  it("over the titles; they come back when the titles are over", async () => {
    await open({ titles: true });
    await openMenu();
    expect(offered()).toEqual([G.goToClue, P.start, G.titles]);
    await act(async () => row(G.titles)!.click());
    await wait();
    expect(document.querySelector(".tr-stage")).not.toBeNull();
    await openMenu();
    expect(offered()).toEqual([]);
    // Escape steps out of the titles watched again.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    await wait(2000);
    expect(document.querySelector(".tr-stage")).toBeNull();
    await openMenu();
    expect(offered()).toEqual([G.goToClue, P.start, G.titles]);
  });
});
