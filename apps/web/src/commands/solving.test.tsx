// @vitest-environment happy-dom
// The solving commands in the production room (LiveApp's LiveGame) on the real store, run from the
// command menu as a person runs them: opened at the sidebar's entry, which takes focus back when the
// menu closes, so each command has to work from there.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board, ClientMessage, Participant } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { SidebarMenu, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveGame } from "../LiveApp";
import { fixturePuzzle } from "../flare/fixture";
import { createMockIdentity } from "../identity";
import type { WsTransport } from "../net/wsTransport";
import { GameStore } from "../store/gameStore";
import { NavPrefsProvider } from "../ui/useNavPrefs";
import { ThemeProvider } from "../ui/useTheme";
import { dismissToasts } from "../components/ui/sonner";
import { CommandMenu } from "./CommandMenu";
import { CommandMenuEntry } from "./CommandMenuEntry";
import { CommandMenuProvider } from "./CommandMenuProvider";

let host: HTMLElement;
let root: Root;
let store: GameStore;
let frames: ClientMessage[];

const person = (
  userId: string,
  role: Participant["role"] = "solver",
): Participant => ({
  userId,
  displayName: userId,
  avatarUrl: null,
  color: "#6F66D4",
  role,
  connected: true,
});

const board = (people: Participant[], status: Board["status"]): Board =>
  ({
    seq: 1,
    status,
    firstFillAt: null,
    completedAt: null,
    abandonedAt: status === "abandoned" ? "2026-12-01T00:00:00Z" : null,
    cells: Array.from({ length: 20 }, () => ({ v: null, by: null })),
    checkedWrongCells: [],
    checkCount: 0,
    participants: people,
    cursors: [],
    recentCommandIds: [],
    stats: null,
  }) as Board;

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  vi.useFakeTimers();
  frames = [];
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
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 404 })),
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1400);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(830);
  store = new GameStore({ transport: { send: (m) => frames.push(m) } });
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
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const wait = (ms = 50) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

async function open({
  role = "host",
  people = [person("me", "host"), person("mara")],
  status = "ongoing",
  welcomed = true,
}: {
  role?: Participant["role"];
  people?: Participant[];
  status?: Board["status"];
  welcomed?: boolean;
} = {}) {
  if (welcomed)
    store.receive({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "me", role },
      board: board(people, status),
    });
  await act(async () =>
    root.render(
      <ThemeProvider>
        <NavPrefsProvider>
          <CommandMenuProvider>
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
                    puzzle: fixturePuzzle(),
                    role,
                    gameId: "g1",
                    code: null,
                    name: "Friday five",
                    apiBase: "https://api.test",
                    selfId: "me",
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
  await wait();
  frames.length = 0;
}

const entry = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
    b.textContent?.includes(Copy.shell.nav.search),
  )!;
const grid = () => document.querySelector<HTMLElement>("[data-testid=grid]")!;
const rebusBox = () => document.querySelector<HTMLElement>(".rebus-lens");
const rows = () => [...document.querySelectorAll<HTMLElement>("[cmdk-item]")];
const labels = () => rows().map((r) => r.textContent ?? "");
const row = (label: string) =>
  rows().find((r) => r.textContent?.startsWith(label));

/** Open the menu at the sidebar's entry. */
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
/** A key where the keyboard is, as a person types it. */
const type = (key: string) =>
  act(async () => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
const sent = <T extends ClientMessage["type"]>(kind: T) =>
  frames.filter((f) => f.type === kind);

const REBUS = Copy.command.game.rebus;
const CALL = Copy.room.flare.button;
const ASK = Copy.asking.menu.shortcut;
const { pencilOn, pencilOff } = Copy.command.game;

describe("the solving commands, from the sidebar's entry", () => {
  it("Enter a rebus opens the entry with the keyboard in it, so letters land there", async () => {
    await open();
    await run(REBUS);
    expect(rebusBox()).not.toBeNull();
    expect(document.activeElement).toBe(grid());
    await type("a");
    await type("b");
    expect(rebusBox()!.textContent).toContain("AB");
    expect(sent("placeLetter")).toEqual([]);
  });

  it("Enter a rebus opens on the square the cursor has moved to", async () => {
    await open();
    await act(async () => grid().focus());
    await type("ArrowRight");
    await run(REBUS);
    await type("a");
    await type("b");
    await act(async () =>
      document
        .querySelector(`[data-square="7"]`)!
        .dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(sent("placeLetter")).toMatchObject([{ cell: 1, value: "AB" }]);
  });

  it("offers no second rebus while an entry is open", async () => {
    await open();
    await run(REBUS);
    await openMenu();
    expect(row(REBUS)).toBeUndefined();
  });

  it("the pencil's row turns it on, then offers to turn it off", async () => {
    await open();
    await run(pencilOn);
    await act(async () => grid().focus());
    await type("a");
    expect(sent("placeLetter")).toMatchObject([{ value: "A", pencil: true }]);
    await openMenu();
    expect(row(pencilOn)).toBeUndefined();
    expect(row(pencilOff)).toBeDefined();
  });

  it("the call goes out at once to the cursor's word, then its row rests (FLARE.md F5)", async () => {
    await open();
    await run(CALL);
    expect(sent("flare")).toMatchObject([{ cell: 0, direction: "across" }]);
    await openMenu();
    expect(row(CALL)!.getAttribute("aria-disabled")).toBe("true");
    expect(row(CALL)!.textContent).toContain(Copy.room.flare.resting);
  });

  it("Ask opens the clue's own menu, and it stays open (ASKING.md A5)", async () => {
    await open();
    await run(ASK);
    await wait(300);
    const menu = document.querySelector<HTMLElement>("[data-ask-menu]")!;
    expect(menu.dataset["state"]).toBe("open");
    expect(menu.textContent).toContain("Giver, no strings");
    expect(menu.contains(document.activeElement)).toBe(true);
  });
});

describe("who has the solving commands", () => {
  const offered = () =>
    [pencilOn, REBUS, CALL, ASK].filter((label) => row(label) !== undefined);

  it("somebody alone has nobody to ask", async () => {
    await open({ people: [person("me", "host")] });
    await openMenu();
    expect(offered()).toEqual([pencilOn, REBUS, CALL]);
  });

  it("a spectator has none of them", async () => {
    await open({
      role: "spectator",
      people: [person("me", "spectator"), person("mara", "host")],
    });
    await openMenu();
    expect(labels().length).toBeGreaterThan(0);
    expect(offered()).toEqual([]);
  });

  it("an ended room has none of them", async () => {
    await open({ status: "abandoned" });
    await openMenu();
    expect(offered()).toEqual([]);
  });

  it("before the room has synced there is only the pencil, as in the toolbar", async () => {
    await open({ welcomed: false });
    await openMenu();
    expect(offered()).toEqual([pencilOn]);
  });
});
