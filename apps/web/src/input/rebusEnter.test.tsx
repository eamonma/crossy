// @vitest-environment happy-dom
// Enter in the production room (LiveApp's LiveGame) on the real store. It writes an open rebus entry
// (design/solve/REBUS.md R12), and with none open it is the call key, held (FLARE.md F6). One press is
// never both.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board, ClientMessage } from "@crossy/protocol";
import { LiveGame } from "../LiveApp";
import { dismissToasts } from "../components/ui/sonner";
import { fixturePuzzle } from "../flare/fixture";
import { FLARE_HOLD_MS } from "../flare/hold";
import { createMockIdentity } from "../identity";
import type { WsTransport } from "../net/wsTransport";
import { GameStore } from "../store/gameStore";
import { NavPrefsProvider } from "../ui/useNavPrefs";
import { ThemeProvider } from "../ui/useTheme";

let host: HTMLElement;
let root: Root;
let frames: ClientMessage[];

const wait = (ms = 50) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(async () => {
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
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 404 })),
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1400);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(830);
  frames = [];
  const store = new GameStore({ transport: { send: (m) => frames.push(m) } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "me", role: "host" },
    board: {
      seq: 1,
      status: "ongoing",
      firstFillAt: null,
      completedAt: null,
      abandonedAt: null,
      cells: Array.from({ length: 20 }, () => ({ v: null, by: null })),
      checkedWrongCells: [],
      checkCount: 0,
      participants: [
        {
          userId: "me",
          displayName: "Me",
          avatarUrl: null,
          color: "#6F66D4",
          role: "host",
          connected: true,
        },
      ],
      cursors: [],
      recentCommandIds: [],
      stats: null,
    } as Board,
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <ThemeProvider>
        <NavPrefsProvider>
          <LiveGame
            ready={{
              connection: {
                store,
                transport: {} as WsTransport,
                close: () => {},
              },
              puzzle: fixturePuzzle(),
              role: "host",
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
        </NavPrefsProvider>
      </ThemeProvider>,
    ),
  );
  await wait(200);
  frames.length = 0;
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

const grid = () => document.querySelector<HTMLElement>("[data-testid=grid]")!;
const entry = () => document.querySelector(".rebus-lens");
const send = (type: "keydown" | "keyup", key: string, repeat = false) =>
  act(async () => {
    grid().dispatchEvent(
      new KeyboardEvent(type, { key, repeat, bubbles: true, cancelable: true }),
    );
  });
async function press(...keys: string[]) {
  for (const key of keys) {
    await send("keydown", key);
    await send("keyup", key);
  }
}
/** Repeats of a held key, for longer than a call takes to send. */
async function keepHolding(key: string) {
  for (let ms = 0; ms < FLARE_HOLD_MS * 2; ms += 50) {
    await send("keydown", key, true);
    await wait(50);
  }
}
const sent = (type: ClientMessage["type"]) =>
  frames.filter((f) => f.type === type);

describe("Enter with a rebus entry open", () => {
  it("writes the letters, closes the entry and moves the cursor on (R12)", async () => {
    await press("Insert", "a", "b");
    expect(entry()).not.toBeNull();
    await press("Enter");
    expect(entry()).toBeNull();
    await wait(200);
    expect(sent("placeLetter")).toMatchObject([{ cell: 0, value: "AB" }]);
    expect(sent("moveCursor").at(-1)).toMatchObject({
      cell: 1,
      direction: "across",
    });
  });

  it("held, writes once and never calls the room, after the entry has closed too (R12, F6)", async () => {
    await press("Insert", "a", "b");
    await send("keydown", "Enter");
    expect(entry()).toBeNull();
    await keepHolding("Enter");
    await send("keyup", "Enter");
    await wait(FLARE_HOLD_MS * 2);
    expect(sent("placeLetter")).toHaveLength(1);
    expect(sent("moveCursor").at(-1)).toMatchObject({ cell: 1 });
    expect(sent("flare")).toEqual([]);
  });

  it("takes only a fresh press: one held since before the entry opened leaves it open", async () => {
    await press("Insert", "a");
    await keepHolding("Enter");
    expect(entry()).not.toBeNull();
    expect(sent("placeLetter")).toEqual([]);
    expect(sent("flare")).toEqual([]);
  });
});

describe("Enter with no entry open", () => {
  it("held, calls the room to the cursor's word (F6)", async () => {
    await send("keydown", "Enter");
    await keepHolding("Enter");
    await send("keyup", "Enter");
    expect(sent("flare")).toMatchObject([{ cell: 0, direction: "across" }]);
    expect(sent("placeLetter")).toEqual([]);
  });

  it("calls again for a new hold after an entry was written", async () => {
    await press("Insert", "a", "b", "Enter");
    await send("keydown", "Enter");
    await keepHolding("Enter");
    await send("keyup", "Enter");
    expect(sent("flare")).toMatchObject([{ cell: 1, direction: "across" }]);
  });
});
