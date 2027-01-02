// @vitest-environment happy-dom
// A room, from its socket and its requests to what the page says. Nothing that fails here may fail in
// silence: a page left up over a room its host has closed to somebody would take letters nobody receives.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { Copy } from "@crossy/copy/web";
import { createMockIdentity } from "./identity";
import { LiveApp } from "./LiveApp";
import { identityColor } from "./ui/identityRoster";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

class Socket {
  static readonly OPEN = 1;
  static all: Socket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: object) => void) | null = null;
  readyState = 0;
  constructor() {
    Socket.all.push(this);
  }
  sent: Record<string, unknown>[] = [];
  send(frame: string): void {
    this.sent.push(JSON.parse(frame) as Record<string, unknown>);
  }
  close(): void {
    this.readyState = 3;
  }
  say(frame: object): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  shut(code: number): void {
    this.readyState = 3;
    this.onclose?.({ code, reason: "", wasClean: true });
  }
}

const VIEW = {
  puzzle: {
    puzzleId: "p1",
    title: null,
    author: null,
    rows: 1,
    cols: 2,
    blocks: [],
    circles: [],
    shadedCircles: [],
    clues: {
      across: [{ number: 1, text: "A", cellIndices: [0, 1] }],
      down: [],
    },
  },
  session: { ws: "wss://session.test/games/g1/ws" },
};
const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
};
const PARAMS = new URLSearchParams();
/** The page seats her by the id in her token. */
const seated = () =>
  new URLSearchParams({
    token: ["{}", JSON.stringify({ sub: "u1" }), ""].map(btoa).join("."),
  });

let root: Root;
let host: HTMLElement;
/** What the server says to POST /games/g1/role. */
let seat: () => Promise<Response>;

/** Ada opens the room she is in as this. */
async function open(
  role: "solver" | "spectator",
  isAnonymous = false,
  params = PARAMS,
) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      if (url === "https://api.test/games/g1/role") return seat();
      if (url !== "https://api.test/games/g1")
        return Promise.resolve(new Response("{}", { status: 404 }));
      return Promise.resolve(
        Response.json({
          ...VIEW,
          members: [{ userId: "u1", role, joinedAt: "2026-01-01T00:00:00Z" }],
        }),
      );
    }),
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(
      <LiveApp
        gameId="g1"
        params={params}
        config={CONFIG}
        identity={createMockIdentity({
          initialSession: {
            userId: "u1",
            displayName: "Ada",
            isAnonymous,
            avatarUrl: null,
          },
        })}
        navigate={() => {}}
      />,
    );
  });
  await waitFor(() => expect(Socket.all).toHaveLength(1));
}
beforeEach(() => {
  Socket.all = [];
  vi.stubGlobal("WebSocket", Socket);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const refuse = (code: string) => ({
  type: "error",
  code,
  message: "",
  fatal: true,
});

describe("a room that lets somebody go", () => {
  it.each([
    [
      "removed while they were there",
      { type: "kicked", reason: "removed" },
      Copy.common.removedByHost,
    ],
    [
      "removed while they were away",
      refuse("DENIED"),
      Copy.common.removedByHost,
    ],
    [
      "not in the room",
      refuse("NOT_PARTICIPANT"),
      Copy.join.error.inviteRequired,
    ],
    ["the room is gone", refuse("GAME_NOT_FOUND"), Copy.join.error.notFound],
  ])("%s: the page says so, and the board goes", async (_, frame, said) => {
    await open("solver");
    expect(host.querySelector("svg.board")).not.toBeNull();
    await act(async () => {
      Socket.all[0]!.say(frame);
      Socket.all[0]!.shut(1008);
    });
    expect(host.textContent).toContain(Copy.join.failed.title);
    expect(host.textContent).toContain(said);
    expect(host.querySelector("svg.board")).toBeNull();
    expect(Socket.all).toHaveLength(1);
  });
});

describe("Join in", () => {
  const joinIn = () =>
    [...host.querySelectorAll("button")].find((button) =>
      button.textContent!.includes(Copy.room.spectator.joinIn),
    );
  const press = () => act(async () => joinIn()!.click());

  it.each([
    [
      "nobody hears",
      () => Promise.reject(new TypeError("offline")),
      Copy.common.errors.network,
    ],
    [
      "the server refuses",
      () => Promise.resolve(new Response("{}", { status: 500 })),
      Copy.common.errors.unknown,
    ],
  ])("says so when %s, and can be pressed again", async (_, answer, said) => {
    await open("spectator");
    seat = answer;
    await press();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(said);
    expect(host.textContent).not.toContain(Copy.room.spectator.status);
    seat = () => Promise.resolve(new Response("{}"));
    await press();
    expect(joinIn()).toBeUndefined();
    expect(host.textContent).not.toContain(said);
  });
});

describe("a guest watching", () => {
  it("is offered every way to sign in, the email code among them", async () => {
    await open("spectator", true);
    const another = [...host.querySelectorAll("button")].find(
      (button) => button.textContent === Copy.arrival.welcome.anotherWay,
    );
    await act(async () => another!.click());
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      Copy.arrival.welcome.continueWith({ provider: "email" }),
    );
  });
});

const WELCOME = {
  type: "welcome",
  protocolVersion: 1,
  self: { userId: "u1", role: "solver" },
  board: {
    seq: 0,
    status: "ongoing",
    firstFillAt: null,
    completedAt: null,
    abandonedAt: null,
    cells: [
      { v: null, by: null },
      { v: null, by: null },
    ],
    checkedWrongCells: [],
    checkCount: 0,
    participants: [
      {
        userId: "u1",
        displayName: "Ada",
        color: "#3e63dd",
        role: "solver",
        avatarUrl: null,
        connected: true,
      },
    ],
    cursors: [],
    recentCommandIds: [],
    stats: null,
  },
};

/** Her room, solved in by her, once its socket has said what is on the board and who is here. */
async function openWelcomed(board: object = {}) {
  await open("solver", false, seated());
  await act(async () => {
    Socket.all[0]!.readyState = Socket.OPEN;
    Socket.all[0]!.onopen?.();
  });
  await act(async () =>
    Socket.all[0]!.say({ ...WELCOME, board: { ...WELCOME.board, ...board } }),
  );
}

/** Real key events, from the board up through everything in the room that listens. */
const type = async (...keys: string[]) => {
  const board = host.querySelector("svg.board")!;
  for (const key of keys)
    await act(async () => {
      board.dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
};
const placed = () =>
  Socket.all[0]!.sent.filter((frame) => frame.type === "placeLetter").map(
    ({ cell, value }) => ({ cell, value }),
  );

describe("a rebus entry from the room's keyboard", () => {
  it("REBUS R12: Escape opens an entry, then writes it and steps on", async () => {
    await openWelcomed();
    await type("Escape", "h", "i");
    expect(placed()).toEqual([]);
    await type("Escape");
    expect(placed()).toEqual([{ cell: 0, value: "HI" }]);
    await type("a");
    expect(placed()).toEqual([
      { cell: 0, value: "HI" },
      { cell: 1, value: "A" },
    ]);
  });
});

const BO = {
  ...WELCOME.board.participants[0]!,
  userId: "u2",
  displayName: "Bo",
  color: "#d6409f",
};
/** The room with Bo in it, on the second square. */
const WITH_BO = {
  participants: [...WELCOME.board.participants, BO],
  cursors: [{ userId: BO.userId, cell: 1, direction: "across" }],
};

describe("going to a friend", () => {
  it("REBUS R13: writes an entry that is open first", async () => {
    await openWelcomed(WITH_BO);
    await type("Escape", "h", "i");
    await act(async () =>
      host.querySelector<HTMLElement>('[data-part="presence"]')!.click(),
    );
    const goTo = [...document.querySelectorAll("button")].find((button) =>
      button.textContent!.includes(Copy.room.roster.goTo),
    );
    await act(async () => goTo!.click());
    expect(placed()).toEqual([{ cell: 0, value: "HI" }]);
  });
});

describe("a friend changes your letter (PROTOCOL.md section 8, D02)", () => {
  const flashes = () => [...host.querySelectorAll(".conflict-flash")];
  const write = (seq: number, by: string, value: string) =>
    act(async () =>
      Socket.all[0]!.say({
        type: "cellSet",
        seq,
        cell: 0,
        value,
        by,
        commandId: `c${seq}`,
        at: "2026-01-01T00:00:00Z",
      }),
    );

  it("the square flashes in the friend's colour, and only for the friend", async () => {
    await openWelcomed(WITH_BO);
    await write(1, "u1", "A");
    expect(flashes()).toEqual([]);
    await write(2, BO.userId, "B");
    expect(flashes()).toHaveLength(1);
    expect(flashes()[0]!.getAttribute("fill")).toBe(
      identityColor(BO.color, false),
    );
  });
});

describe("the keys on a wide screen (design/solve/FRAME.md W8)", () => {
  const wide = () => host.querySelector(".keys[data-wide]");
  const button = () =>
    host.querySelector<HTMLElement>("header [data-part=keys]");
  const touchFirst = (coarse: boolean) => {
    const ask = window.matchMedia.bind(window);
    vi.stubGlobal("matchMedia", (query: string) =>
      query === "(pointer: coarse)"
        ? ({ matches: coarse } as MediaQueryList)
        : ask(query),
    );
  };
  const press = (pointerType: string) =>
    act(async () => {
      host
        .querySelector("svg.board")!
        .dispatchEvent(
          new PointerEvent("pointerdown", { bubbles: true, pointerType }),
        );
    });

  it("a touch on the board of a desk brings the button, and the button the keys", async () => {
    touchFirst(false);
    await open("solver", false, seated());
    expect(wide()).toBeNull();
    await press("mouse");
    expect(button()).toBeNull();
    await press("touch");
    expect(wide()).toBeNull();
    expect(button()?.getAttribute("aria-label")).toBe(Copy.solve.keys.show);
    await act(async () => button()!.click());
    expect(wide()).not.toBeNull();
    expect(button()?.getAttribute("aria-label")).toBe(Copy.solve.keys.hide);
  });

  it("a tablet has both from the first, in every room it opens", async () => {
    touchFirst(true);
    await open("solver", false, seated());
    expect(wide()).not.toBeNull();
    await act(async () => button()!.click());
    expect(wide()).toBeNull();
    await act(async () => root.unmount());
    host.remove();
    Socket.all = [];
    await open("solver", false, seated());
    expect(wide()).not.toBeNull();
  });

  it("a spectator has neither, whatever they touch with", async () => {
    touchFirst(true);
    await open("spectator", false, seated());
    await press("touch");
    expect(host.querySelector(".keys")).toBeNull();
    expect(button()).toBeNull();
  });
});
