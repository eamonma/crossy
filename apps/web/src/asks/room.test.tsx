// @vitest-environment happy-dom
// Asking one person about a clue, in the production room (LiveApp's LiveGame) on the real store: the menu
// of a held clue, what goes out and what the reader is told, the marks, and the line when somebody asks.
// Test names cite design/solve/ASKING.md.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Board,
  ClientMessage,
  ClueAsk,
  Participant,
} from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { LiveGame } from "../LiveApp";
import { Toaster, dismissToasts } from "../components/ui/sonner";
import { ThemeProvider } from "../ui/useTheme";
import { NavPrefsProvider } from "../ui/useNavPrefs";
import { GameStore } from "../store/gameStore";
import { createMockIdentity } from "../identity";
import type { WsTransport } from "../net/wsTransport";
import { CrewsDeskProvider } from "../crews/desk";
import { fixturePuzzle } from "../flare/fixture";
import { ASK_KEY } from "./askKey";
import { dismissals } from "./dismissals";
import { askBy, crewOf, seat } from "./fixture";

const puzzle = fixturePuzzle();
const API = "https://api.test";

let host: HTMLElement;
let root: Root;
let store: GameStore;
let frames: ClientMessage[];
let asked: { userId: string; clue: object }[];
let visited: { clue: object; askedAt: string }[];
let dismissed: { clue: object; askedAt: string }[];
/** What the server says to a visit. */
let visitAnswer: () => Response;
/** What the server says to an ask. */
let answer: () => Response;
let waiting: { muted: boolean; asks: ClueAsk[] };
let reads: number;
let desk: boolean;

const participant = (
  userId: string,
  connected: boolean,
  over: Partial<Participant> = {},
): Participant => ({
  userId,
  displayName: userId[0]!.toUpperCase() + userId.slice(1),
  avatarUrl: null,
  color: "#6F66D4",
  role: "solver",
  connected,
  ...over,
});

const board = (letters: Record<number, string>, people: Participant[]): Board =>
  ({
    seq: 1,
    status: "ongoing",
    firstFillAt: null,
    completedAt: null,
    abandonedAt: null,
    cells: Array.from({ length: 20 }, (_, cell) => ({
      v: letters[cell] ?? null,
      by: letters[cell] === undefined ? null : "mara",
    })),
    checkedWrongCells: [],
    checkCount: 0,
    participants: people,
    cursors: [],
    recentCommandIds: [],
    stats: null,
  }) as Board;

const PEOPLE = [
  participant("me", true, { role: "host" }),
  participant("mara", true),
  participant("leon", false),
  participant("ana", false),
];

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  vi.useFakeTimers();
  frames = [];
  asked = [];
  visited = [];
  dismissed = [];
  visitAnswer = () => new Response(null, { status: 204 });
  reads = 0;
  desk = true;
  waiting = { muted: false, asks: [] };
  answer = () => new Response(null, { status: 204 });
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: query.includes("48rem") ? desk : false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1400);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(830);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const body =
        typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      if (url === `${API}/crews`)
        return Response.json({
          crews: [crewOf("c1", [seat("me"), seat("theo"), seat("leon")])],
        });
      if (url === `${API}/games/g1/asks`) {
        if (init?.method === "POST") {
          asked.push(body);
          return answer();
        }
        if (init?.method === "PATCH")
          return new Response(null, { status: 204 });
        reads += 1;
        return Response.json(waiting);
      }
      if (url === `${API}/games/g1/asks/visited`) {
        visited.push(body);
        return visitAnswer();
      }
      if (url === `${API}/games/g1/asks/dismissed`) {
        dismissed.push(body);
        return new Response(null, { status: 204 });
      }
      return new Response("{}", { status: 404 });
    }),
  );
  store = new GameStore({ transport: { send: (m) => frames.push(m) } });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  dismissals.belongTo("nobody");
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

/** In steps, so a timer that one render sets is there for the next. */
async function wait(ms = 0) {
  for (let left = ms; left >= 0; left -= 50)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(Math.min(50, left));
    });
}
const welcome = (
  letters: Record<number, string> = {},
  people: Participant[] = PEOPLE,
) =>
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "me", role: "host" },
    board: board(letters, people),
  });

async function open(
  opts: {
    letters?: Record<number, string>;
    people?: Participant[];
    role?: "host" | "solver" | "spectator";
    headed?: {
      number: number;
      direction: "across" | "down";
      wasFilled: boolean;
    };
  } = {},
) {
  welcome(opts.letters, opts.people);
  const identity = createMockIdentity({
    features: ["crews"],
    initialSession: {
      userId: "me",
      displayName: "Me",
      isAnonymous: false,
      avatarUrl: null,
      features: ["crews"],
    },
  });
  const bearer = {
    getToken: () => Promise.resolve("t"),
    refresh: () => Promise.resolve(null),
  };
  const params = new URLSearchParams("token=t");
  await act(async () =>
    root.render(
      <ThemeProvider>
        <NavPrefsProvider>
          <CrewsDeskProvider
            identity={identity}
            apiBase={API}
            bearer={bearer}
            epoch="room"
          >
            <LiveGame
              ready={{
                connection: {
                  store,
                  transport: {} as WsTransport,
                  close: () => {},
                },
                puzzle,
                role: opts.role ?? "host",
                gameId: "g1",
                code: null,
                name: "Friday five",
                apiBase: API,
                selfId: "me",
                isAnonymous: false,
                members: [],
                puzzleTitle: null,
                puzzleAuthor: null,
                crew: null,
              }}
              identity={identity}
              navigate={() => {}}
              inShell={false}
              params={params}
              headed={opts.headed}
            />
          </CrewsDeskProvider>
          <Toaster />
        </NavPrefsProvider>
      </ThemeProvider>,
    ),
  );
  if (opts.headed !== undefined) return wait(200);
  await wait(10);
  frames.length = 0;
}

const row = (label: string) =>
  [
    ...document.querySelectorAll<HTMLButtonElement>(".clue-column li button"),
  ].find((b) => b.getAttribute("aria-label")?.startsWith(label))!;
const square = (cell: number) =>
  document.querySelector(`[data-testid=grid] rect[data-square="${cell}"]`)!;
const menu = () => document.querySelector<HTMLElement>("[data-ask-menu]");
const items = () =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].map(
    (i) => i.getAttribute("aria-label") ?? i.textContent,
  );
const item = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((i) =>
    (i.getAttribute("aria-label") ?? i.textContent)?.includes(label),
  )!;
/** A right click. Its answer is whether the browser's own menu was held back. */
async function rightClick(el: Element): Promise<boolean> {
  const event = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
  });
  await act(async () => {
    el.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        button: 2,
        pointerType: "mouse",
      }),
    );
    el.dispatchEvent(event);
  });
  await wait(300);
  return event.defaultPrevented;
}
const click = async (el: Element) => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  });
  await wait(20);
};
const type = (key: string, over: KeyboardEventInit = {}) =>
  act(async () => {
    document.querySelector("[data-testid=grid]")!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...over,
      }),
    );
  });
const says = (text: string) => document.body.textContent?.includes(text);
const cursor = () =>
  frames.filter((f) => f.type === "moveCursor").at(-1) ?? null;
const notice = (
  by: string,
  number: number,
  direction: "across" | "down",
  wasFilled = false,
) =>
  act(async () =>
    store.receive({
      type: "asked",
      by,
      clue: { number, direction },
      askedAt: new Date().toISOString(),
      wasFilled,
    }),
  );
let seq = 1;
const letter = (cell: number, value: string | null) =>
  act(async () =>
    store.receive({
      type: value === null ? "cellSet" : "cellSet",
      seq: ++seq,
      cell,
      value,
      by: "mara",
      commandId: `c${seq}`,
      at: new Date().toISOString(),
    } as never),
  );
beforeEach(() => {
  seq = 1;
});

describe("A1, A2, A5 the menu of a square", () => {
  it("A1: a right click opens the menu of the clue in the cursor's direction, and the cursor moves there", async () => {
    await open();
    expect(await rightClick(square(8))).toBe(true);
    expect(menu()!.textContent).toContain("4 Across");
    expect(menu()!.textContent).toContain("Harbor sight at dawn");
    expect(cursor()).toMatchObject({ cell: 8, direction: "across" });
    expect(asked).toEqual([]);
  });

  it("A1: a square with no word that way is about the only one it has", async () => {
    await open();
    await rightClick(square(5));
    expect(menu()!.textContent).toContain("1 Down");
    expect(cursor()).toMatchObject({ cell: 5, direction: "down" });
  });

  it("A1: a filled-in clue has the menu as any other", async () => {
    await open({ letters: { 7: "A", 8: "B", 9: "C" } });
    await rightClick(square(8));
    expect(menu()!.textContent).toContain("4 Across");
  });

  it("A1, A2: a clue in the list opens nothing of ours, and a tap on one still goes there", async () => {
    await open();
    expect(await rightClick(row("4 Across"))).toBe(false);
    expect(menu()).toBeNull();
    await click(row("4 Across"));
    await wait(150);
    expect(cursor()).toMatchObject({ cell: 7, direction: "across" });
  });

  it("A5: a right click on another square opens that one's in its place", async () => {
    await open();
    await rightClick(square(8));
    await rightClick(square(16));
    expect(document.querySelectorAll("[data-ask-menu]")).toHaveLength(1);
    expect(menu()!.textContent).toContain("7 Across");
  });

  it("A5: the key opens the current clue's and moves nothing", async () => {
    await open();
    await type(ASK_KEY, { shiftKey: true });
    await wait(100);
    expect(menu()!.textContent).toContain("1 Across");
    expect(cursor()).toBeNull();
  });

  it("A5: each clue has a named action, which opens the same menu and moves nothing", async () => {
    await open();
    const action = [
      ...document.querySelectorAll<HTMLElement>(".clue-column button"),
    ].find((b) => b.textContent === "Ask about 4 Across")!;
    await click(action);
    expect(menu()!.textContent).toContain("4 Across");
    expect(cursor()).toBeNull();
  });
});

describe("A3 what is in the menu", () => {
  it("A3: the call, everybody else with those away first, then the crews", async () => {
    await open();
    await rightClick(square(8));
    expect(items()).toEqual([
      expect.stringContaining("Show everyone here"),
      "Ask Leon about 4 Across",
      "Ask Ana about 4 Across",
      "Ask Mara about 4 Across",
      "Ask someone from your crews",
    ]);
    expect(says("Ask one person")).toBe(true);
    await click(item("Ask someone from your crews"));
    await wait(100);
    expect(items()).toContain("Ask Theo about 4 Across");
    expect(items().filter((i) => i?.includes("Leon"))).toHaveLength(1);
    expect(says("Anyone you ask can join the room.")).toBe(true);
  });

  it("A3, A7: with nobody connected there is no call, and nobody in the room leaves out its heading", async () => {
    await open({ people: [PEOPLE[0]!, participant("leon", false)] });
    await rightClick(square(8));
    expect(items().join()).not.toContain("Show everyone here");
    await act(async () => root.render(null));
  });

  it("A3: alone but for the crews, only they are there", async () => {
    await open({ people: [PEOPLE[0]!] });
    await rightClick(square(8));
    expect(items()).toEqual(["Ask someone from your crews"]);
    expect(says("Ask one person")).toBe(false);
  });
});

describe("A4 who has it", () => {
  it("A4: not a spectator, whose right click is the browser's", async () => {
    await open({ role: "spectator" });
    expect(await rightClick(square(8))).toBe(false);
    expect(menu()).toBeNull();
  });

  it("A4: the game ending closes it", async () => {
    await open();
    await rightClick(square(8));
    await act(async () =>
      store.receive({
        type: "gameAbandoned",
        by: "me",
        seq: ++seq,
        at: new Date().toISOString(),
      }),
    );
    await wait(300);
    expect(menu()).toBeNull();
  });
});

describe("A6, A9, A10, A22 asking", () => {
  it("A6, A9: one press is one request and one line, and nothing more", async () => {
    await open();
    await rightClick(square(8));
    await click(item("Ask Leon"));
    expect(asked).toEqual([
      {
        userId: "leon",
        clue: { number: 4, direction: "across" },
        filled: false,
      },
    ]);
    await wait(300);
    expect(menu()).toBeNull();
    expect(says("Asked Leon about 4 Across")).toBe(true);
    expect(document.querySelector("[data-ask-mark]")).toBeNull();
    await wait(4000);
    expect(says("Asked Leon about 4 Across")).toBe(false);
    expect(asked).toHaveLength(1);
  });

  it("A6: the request says that the clue is filled in on the asker's own board", async () => {
    await open({ letters: { 7: "A", 8: "B", 9: "C" } });
    await rightClick(square(8));
    await click(item("Ask Leon"));
    expect(asked).toMatchObject([{ userId: "leon", filled: true }]);
  });

  it("A22: whoever is asked, connected or away, the asker's screen says the same", async () => {
    await open();
    const seen: string[] = [];
    for (const who of ["Leon", "Mara"]) {
      await rightClick(square(8));
      await click(item(`Ask ${who}`));
      await wait(300);
      seen.push(
        document.querySelector(".toast-card")!.outerHTML.replaceAll(who, "X"),
      );
      await wait(5000);
      await rightClick(square(8));
      // A10: nobody is greyed out for having been asked.
      expect(item(`Ask ${who}`).getAttribute("aria-disabled")).toBeNull();
      await type("Escape");
      await act(async () =>
        document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        ),
      );
      await wait(300);
    }
    expect(seen[0]!.replace(/id="[^"]*"/g, "")).toBe(
      seen[1]!.replace(/id="[^"]*"/g, ""),
    );
  });

  it.each([
    ["CANNOT_ASK", 422, Copy.asking.failed.person({ name: "Leon" })],
    ["RATE_LIMITED", 429, "Give everyone a minute."],
  ])(
    "A10: %s is one line, and nothing is sent again",
    async (error, status, line) => {
      answer = () => Response.json({ error, message: "" }, { status });
      await open();
      await rightClick(square(8));
      await click(item("Ask Leon"));
      expect(says(line)).toBe(true);
      await wait(4000);
      expect(asked).toHaveLength(1);
    },
  );

  it("A10: the same person within a minute is asking.failed.soon", async () => {
    await open();
    await rightClick(square(8));
    await click(item("Ask Leon"));
    await wait(5000);
    answer = () =>
      Response.json({ error: "RATE_LIMITED", message: "" }, { status: 429 });
    await rightClick(square(11));
    await click(item("Ask Leon"));
    expect(says("You just asked Leon. Give Leon a minute.")).toBe(true);
  });
});

describe("A7, A8 everyone here, and the faces after", () => {
  const flares = () => frames.filter((f) => f.type === "flare");

  it("A7: calls the room to a clue the cursor is not on, at once, moves nobody's cursor, and rests with the button", async () => {
    await open({ letters: { 7: "A" } });
    await click(
      [...document.querySelectorAll(".clue-column button")].find(
        (b) => b.textContent === "Ask about 4 Across",
      )!,
    );
    await click(item("Show everyone here"));
    expect(flares()).toEqual([{ type: "flare", cell: 8, direction: "across" }]);
    expect(cursor()).toBeNull();
    expect(says("Called the room to 4 Across")).toBe(true);
    await wait(300);
    await rightClick(square(11));
    expect(item("Show everyone here").getAttribute("aria-disabled")).toBe(
      "true",
    );
    await wait(9000);
    expect(item("Show everyone here").getAttribute("aria-disabled")).toBeNull();
  });

  it("A8: with somebody away the line keeps their faces about 6 seconds, and a press asks that person", async () => {
    await open();
    await rightClick(square(8));
    await click(item("Show everyone here"));
    await wait(4000);
    const face = document.querySelector<HTMLElement>(
      '.toast-card [aria-label="Ask Ana about 4 Across"]',
    )!;
    expect(face).not.toBeNull();
    await click(face);
    expect(asked).toEqual([
      {
        userId: "ana",
        clue: { number: 4, direction: "across" },
        filled: false,
      },
    ]);
    expect(says("Asked Ana about 4 Across")).toBe(true);
  });

  it("A8: it leaves after about 6 seconds, but not under a pointer", async () => {
    await open();
    await rightClick(square(8));
    await click(item("Show everyone here"));
    const card = document.querySelector(".toast-card")!;
    await wait(3000);
    await act(async () => {
      card.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    });
    await wait(8000);
    expect(says("Called the room to 4 Across")).toBe(true);
    await act(async () => {
      card.dispatchEvent(
        new PointerEvent("pointerout", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    });
    await wait(3000);
    expect(says("Called the room to 4 Across")).toBe(false);
  });

  it("A8: without anybody away it is F5's line and goes in 2.5 seconds", async () => {
    await open({ people: PEOPLE.slice(0, 2) });
    await rightClick(square(8));
    await click(item("Show everyone here"));
    expect(document.querySelector(".toast-card button")).toBeNull();
    await wait(3000);
    expect(says("Called the room to 4 Across")).toBe(false);
  });
});

describe("A11 to A15 being asked", () => {
  const marked = () =>
    [...document.querySelectorAll(".clue-column [data-ask-mark]")].map((m) =>
      m.closest("button")!.getAttribute("aria-label"),
    );

  it("A11: the clue is marked on its row, which says who asked, and nowhere on the board", async () => {
    waiting.asks = [askBy("mara", 4, "across")];
    await open();
    expect(marked()).toEqual([
      expect.stringContaining("Mara asked you about 4 Across"),
    ]);
    expect(
      document.querySelector("[data-testid=grid] [data-ask-mark]"),
    ).toBeNull();
    await click(row("4 Across"));
    expect(
      document.querySelector("[data-part=clue-band] [data-ask-mark]"),
    ).not.toBeNull();
  });

  it("A13: filled in it goes at once, and a cleared square brings it back", async () => {
    waiting.asks = [askBy("mara", 4, "across")];
    await open({ letters: { 7: "A", 8: "B" } });
    expect(marked()).toHaveLength(1);
    await letter(9, "C");
    expect(marked()).toHaveLength(0);
    await letter(9, null);
    expect(marked()).toHaveLength(1);
  });

  it("A13: asked about while it was filled in, the mark stays until the reader has been on the clue and left it", async () => {
    waiting.asks = [
      askBy("mara", 4, "across", "2026-12-27T20:00:00.000Z", true),
    ];
    await open({ letters: { 7: "A", 8: "B", 9: "C" } });
    expect(marked()).toHaveLength(1);
    // It is asked about, so it does not sit back as the other filled-in clues do.
    expect(row("4 Across").innerHTML).not.toContain("opacity-40");
    // In the word, but the other way: not on the clue.
    await click(row("2 Down"));
    await click(square(8));
    await wait(150);
    expect(cursor()).toMatchObject({ cell: 8, direction: "down" });
    await click(row("4 Across"));
    expect(marked()).toHaveLength(1);
    expect(visited).toEqual([]);
    await click(row("7 Across"));
    expect(marked()).toHaveLength(0);
    expect(visited).toEqual([
      {
        clue: { number: 4, direction: "across" },
        askedAt: "2026-12-27T20:00:00.000Z",
      },
    ]);
    // A read that was on its way does not bring it back.
    await act(async () => welcome({ 7: "A", 8: "B", 9: "C" }));
    await wait(10);
    expect(marked()).toHaveLength(0);
    await notice("mara", 4, "across", true);
    expect(marked()).toHaveLength(1);
  });

  it("A13: leaving the room is leaving the clue, and one that did not arrive goes once more after a welcome", async () => {
    waiting.asks = [
      askBy("mara", 1, "across", "2026-12-27T20:00:00.000Z", true),
    ];
    visitAnswer = () => new Response("{}", { status: 503 });
    await open({ letters: { 0: "A", 1: "B" } });
    await click(row("4 Across"));
    expect(visited).toHaveLength(1);
    await act(async () => welcome());
    await wait(10);
    expect(visited).toHaveLength(2);
    await act(async () => welcome());
    await wait(10);
    expect(visited).toHaveLength(2);

    await notice("mara", 4, "across", true);
    await act(async () => root.render(null));
    expect(visited).toHaveLength(3);
    expect(visited[2]).toMatchObject({
      clue: { number: 4, direction: "across" },
    });
  });

  const line = () => document.querySelector("[data-ask-line]");
  const small = () =>
    document.querySelector<HTMLButtonElement>("[data-ask-small]");

  it("A14, A25, A27: a notice marks the clue and says so, whole until the board is touched; no cursor moves and a key types", async () => {
    await open();
    await notice("mara", 4, "across");
    expect(marked()).toHaveLength(1);
    expect(line()!.textContent).toContain("Mara asked you about 4 Across");
    expect(cursor()).toBeNull();
    await wait(60_000);
    expect(line()).not.toBeNull();
    await type("Shift");
    expect(line()).not.toBeNull();
    await type("q");
    expect(frames).toContainEqual(
      expect.objectContaining({ type: "placeLetter", cell: 0, value: "Q" }),
    );
    expect(line()).toBeNull();
    expect(small()!.textContent).toContain("4A");
    expect(small()!.getAttribute("aria-label")).toBe(
      "Mara asked you about 4 Across",
    );
    expect(marked()).toHaveLength(1);
  });

  it("A25: pressing the small one opens the line and moves no cursor, and a press on the board shrinks it", async () => {
    await open();
    await notice("mara", 4, "across");
    await type("q");
    frames.length = 0;
    await click(small()!);
    expect(line()).not.toBeNull();
    expect(small()).toBeNull();
    expect(cursor()).toBeNull();
    await act(async () => {
      square(16).dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
      );
    });
    expect(line()).toBeNull();
    expect(small()).not.toBeNull();
  });

  it("A25: it goes with the letters, and once the reader has gone to the clue", async () => {
    await open({ letters: { 7: "A", 8: "B" } });
    await notice("mara", 4, "across");
    await notice("mara", 7, "across");
    await type("q");
    expect(small()!.textContent).toContain("7A+1");
    await click(row("7 Across"));
    await wait(150);
    expect(small()!.textContent).toContain("4A");
    await letter(9, "C");
    expect(small()).toBeNull();
    expect(line()).toBeNull();
    // Cleared, the mark is back and says enough.
    await letter(9, null);
    expect(marked()).toHaveLength(2);
    expect(small()).toBeNull();
  });

  const undo = () =>
    [...document.querySelectorAll<HTMLButtonElement>(".toast-action")].at(-1)!;

  it("A26: the line's close dismisses the clue, Undo brings its mark back, and the server hears after 8 seconds", async () => {
    await open();
    await notice("mara", 4, "across");
    await click(document.querySelector('[aria-label="Dismiss 4 Across"]')!);
    expect(line()).toBeNull();
    expect(marked()).toHaveLength(0);
    expect(says("Dismissed 4 Across")).toBe(true);
    // The keyboard is still the board's.
    expect(document.activeElement).toBe(
      document.querySelector("[data-testid=grid]"),
    );
    await click(undo());
    expect(marked()).toHaveLength(1);
    await wait(9000);
    expect(dismissed).toEqual([]);

    await click(
      document.querySelector('li > [aria-label="Dismiss 4 Across"]')!,
    );
    expect(marked()).toHaveLength(0);
    await wait(8100);
    expect(dismissed).toEqual([
      {
        clue: { number: 4, direction: "across" },
        askedAt: expect.any(String) as string,
      },
    ]);
    // A cleared square brings nothing back, and asking again is a new ask.
    await letter(9, "C");
    await letter(9, null);
    expect(marked()).toHaveLength(0);
    await notice("mara", 4, "across");
    expect(marked()).toHaveLength(1);
    expect(line()).not.toBeNull();
  });

  it("A26: leaving the room says so at once", async () => {
    waiting.asks = [askBy("mara", 4, "across", new Date().toISOString())];
    await open();
    await click(
      document.querySelector('li > [aria-label="Dismiss 4 Across"]')!,
    );
    expect(dismissed).toEqual([]);
    await act(async () => root.render(null));
    expect(dismissed).toHaveLength(1);
  });

  it("A14: pressing the line goes to the word's first empty square, and offers the way back", async () => {
    await open({ letters: { 7: "A" } });
    await notice("mara", 4, "across");
    await click(document.querySelector('[aria-label="Go to 4 Across"]')!);
    await wait(150);
    expect(cursor()).toMatchObject({ cell: 8, direction: "across" });
    const back = [...document.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Back to 1 Across"),
    )!;
    await click(back);
    await wait(150);
    expect(cursor()).toMatchObject({ cell: 0, direction: "across" });
  });

  it("A14: a call and an ask at one moment take turns, the call first", async () => {
    await open();
    await act(async () =>
      store.receive({
        type: "flare",
        userId: "mara",
        cell: 15,
        direction: "across",
      }),
    );
    await notice("mara", 4, "across");
    expect(document.querySelector("[data-flare-line]")).not.toBeNull();
    expect(document.querySelector("[data-ask-line]")).toBeNull();
    await wait(5500);
    expect(document.querySelector("[data-flare-line]")).toBeNull();
    expect(document.querySelector("[data-ask-line]")).not.toBeNull();
  });

  it("A15: the room is read again after every welcome, and the answer replaces what was held", async () => {
    waiting.asks = [askBy("mara", 4, "across")];
    await open();
    expect(reads).toBe(1);
    waiting.asks = [askBy("mara", 2, "down")];
    await act(async () => welcome());
    await wait(10);
    expect(reads).toBe(2);
    expect(marked()).toEqual([
      expect.stringContaining("Mara asked you about 2 Down"),
    ]);
  });
});

describe("A27 the clue comes first", () => {
  it("A27: a lost connection is said at the reactions, and not over the clue", async () => {
    await open();
    await act(async () => store.connectionLost());
    await wait(5000);
    const said = document.querySelector("[data-part=connection]")!;
    expect(said.textContent).toBe(Copy.room.connection.reconnecting);
    expect(said.closest("[data-place=tray]")).not.toBeNull();
    await act(async () => root.render(null));
  });

  it("A27: a vote to check stands over the reactions, and the clue stays in its place", async () => {
    await open();
    const band = () => document.querySelector("[data-place=band]")!.textContent;
    const tray = () => document.querySelector("[data-place=tray]")!;
    const clue = band();
    await act(async () =>
      store.receive({
        type: "checkVoteOpened",
        seq: ++seq,
        by: "mara",
        electorate: ["mara", "me"],
        needed: 2,
        commandId: "vote",
        at: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 30_000).toISOString(),
      }),
    );
    expect(tray().textContent).toContain(Copy.check.vote.checkIt);
    expect(tray().querySelector(".flare-tray")!.hasAttribute("inert")).toBe(
      true,
    );
    // The phone's own strip is in the page too, out of sight.
    expect(band()).toContain(clue);
    expect(
      document.querySelector("[data-place=band] [data-part=clue-band]")!
        .className,
    ).toContain("md:flex");
    // A call is gone soonest and goes first, and an ask waits for its turn.
    await notice("mara", 4, "across");
    expect(document.querySelector("[data-ask-line]")).toBeNull();
    await act(async () =>
      store.receive({
        type: "flare",
        userId: "mara",
        cell: 15,
        direction: "across",
      }),
    );
    expect(tray().textContent).not.toContain(Copy.check.vote.checkIt);
    expect(document.querySelector("[data-flare-line]")).not.toBeNull();
  });
});

describe("A18, A19 arriving by an ask", () => {
  it("A18: the room opens on the clue's first empty square, in its direction, and says so to the room", async () => {
    await open({
      letters: { 7: "A" },
      headed: { number: 4, direction: "across", wasFilled: false },
    });
    expect(cursor()).toMatchObject({ cell: 8, direction: "across" });
    expect(document.querySelector(".toast-card")).toBeNull();
  });

  it("A19: filled in meanwhile, it opens on the first square and says so once", async () => {
    await open({
      letters: { 7: "A", 8: "B", 9: "C" },
      headed: { number: 4, direction: "across", wasFilled: false },
    });
    expect(cursor()).toMatchObject({ cell: 7, direction: "across" });
    expect(says("4 Across is filled in now.")).toBe(true);
    expect(document.querySelector("[data-ask-mark]")).toBeNull();
  });
});

describe("A19 arriving on a clue that was filled in when it was asked about", () => {
  it("A19: it opens there, marked, and says nothing more", async () => {
    waiting.asks = [
      askBy("mara", 4, "across", "2026-12-27T20:00:00.000Z", true),
    ];
    await open({
      letters: { 7: "A", 8: "B", 9: "C" },
      headed: { number: 4, direction: "across", wasFilled: true },
    });
    expect(cursor()).toMatchObject({ cell: 7, direction: "across" });
    expect(document.querySelector(".toast-card")).toBeNull();
    expect(
      document.querySelectorAll(".clue-column [data-ask-mark]"),
    ).toHaveLength(1);
  });
});

describe("A21 the room's own menu", () => {
  it("A21: the room's door mutes it, and only the row changes", async () => {
    waiting.asks = [askBy("mara", 4, "across")];
    await open();
    await click(document.querySelector("[data-part=room-name]")!);
    const mute = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === Copy.asking.mute.mute,
    )!;
    await click(mute);
    expect(says(Copy.asking.mute.muted)).toBe(true);
    expect(document.querySelector("[data-ask-mark]")).not.toBeNull();
    await click(document.querySelector("[data-part=room-name]")!);
    expect(says(Copy.asking.mute.unmute)).toBe(true);
  });
});
