// @vitest-environment happy-dom
// A finished room in the production room (LiveApp's LiveGame) on the real store and the routes' own shapes: one
// seen to finish, opened afterwards, come back to, without its play log, solved alone, and watched
// (design/post-game/ENDGAME.md section 3).
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role, ServerMessage } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { LiveGame } from "../LiveApp";
import { endgameFixture } from "../demo/endgameFixtures";
import { fixturePersonalities } from "../demo/personalitiesFixture";
import type { EndgameFixture } from "../demo/endgameFixtures";
import { createMockIdentity } from "../identity";
import type { WsTransport } from "../net/wsTransport";
import { GameStore } from "../store/gameStore";
import { NavPrefsProvider } from "../ui/useNavPrefs";
import { ThemeProvider } from "../ui/useTheme";

const STARTED = "2026-12-01T00:00:00Z";
const FINISHED = "2026-12-01T00:20:00Z";
const P = Copy.endgame.play;

/** Longer than the page goes on asking a server that is down (wire.ts). */
const ASKED_ENOUGH = 5_500;

/** What a route answers: its body, a refusal, or a server that is down. */
type Answer = "ok" | "refused" | "down";

let host: HTMLElement;
let root: Root;
let store: GameStore;
let fixture: EndgameFixture;
let asked: string[];
let answers: { keystrokes: Answer; picks: Answer; analysis: Answer };

const firstRight = () =>
  new Map(
    fixture.keystrokes.events.flatMap((e) =>
      e.first ? [[e.cell, e.userId] as const] : [],
    ),
  );
const last = () => fixture.keystrokes.events.at(-1)!;

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  vi.useFakeTimers({ now: Date.parse(FINISHED) });
  fixture = endgameFixture("four");
  asked = [];
  answers = { keystrokes: "ok", picks: "ok", analysis: "ok" };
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
  const bodies = {
    keystrokes: () => fixture.keystrokes,
    picks: () => ({
      picks: fixture.picks,
      personalities: fixturePersonalities(fixture),
    }),
    analysis: () => ({ owners: Object.fromEntries(firstRight()) }),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const route = String(input).split("/").at(-1)!;
      asked.push(route);
      if (!(route in bodies)) return new Response("{}", { status: 404 });
      const key = route as keyof typeof bodies;
      if (answers[key] === "ok") return Response.json(bodies[key]());
      return new Response("{}", {
        status: answers[key] === "refused" ? 403 : 503,
      });
    }),
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1400);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(830);
  // Only the board has a size here, and Crosstopher stands on it while he looks at the finish.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const side = this.classList.contains("board-fit") ? 525 : 0;
      return new DOMRect(0, 0, side, side);
    },
  );
  // happy-dom lays nothing out and has no offsetParent, which the log's tail walks.
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get: () => null,
  });
  store = new GameStore({ transport: { send: () => {} } });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  Reflect.deleteProperty(HTMLElement.prototype, "offsetParent");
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

/** The room as the server has it: finished, or one letter short. */
function welcome({
  finished = true,
  self = fixture.members[0]!.userId,
  role = "host",
}: {
  finished?: boolean;
  self?: string;
  role?: Role;
} = {}): ServerMessage {
  const by = firstRight();
  return {
    type: "welcome",
    protocolVersion: 1,
    self: { userId: self, role },
    board: {
      seq: finished ? 3 : 1,
      status: finished ? "completed" : "ongoing",
      firstFillAt: STARTED,
      completedAt: finished ? FINISHED : null,
      abandonedAt: null,
      cells: Array.from(
        { length: fixture.puzzle.cols * fixture.puzzle.rows },
        (_, cell) =>
          !finished && cell === last().cell
            ? { v: null, by: null }
            : {
                v: fixture.letters.get(cell) ?? null,
                by: by.get(cell) ?? null,
              },
      ),
      checkedWrongCells: [],
      checkCount: 0,
      participants: [
        ...fixture.members.map((m) => ({
          userId: m.userId,
          displayName: m.name,
          avatarUrl: null,
          color: m.color,
          role: "solver" as const,
          connected: true,
        })),
      ],
      cursors: [],
      recentCommandIds: [],
      stats: null,
    },
  };
}

async function open(as: Parameters<typeof welcome>[0] = {}) {
  const first = welcome(as);
  store.receive(first);
  const self = as.self ?? fixture.members[0]!.userId;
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
              puzzle: fixture.puzzle,
              role: as.role ?? "host",
              gameId: "g1",
              code: null,
              name: "Friday five",
              apiBase: "https://api.test",
              selfId: self,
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
}

/** The last letter lands and the room is solved, as the server says it. */
const finish = () =>
  act(async () => {
    store.receive({
      type: "cellSet",
      seq: 2,
      cell: last().cell,
      value: fixture.letters.get(last().cell)!,
      by: last().userId,
      commandId: "last",
      at: FINISHED,
    });
    store.receive({
      type: "gameCompleted",
      seq: 3,
      at: FINISHED,
      stats: {
        solveTimeSeconds: 1200,
        totalEvents: 40,
        participantCount: fixture.members.length,
        checkCount: 0,
      },
    });
  });

const room = () => document.querySelector<HTMLElement>("[data-testid=endgame]");
const bloom = () => document.querySelector(".er-bloom .board-mosaic");
const solveGrid = () => document.querySelector("[data-testid=grid]");
/** The letters on the finished board. */
const letters = () =>
  [
    ...document.querySelectorAll(
      "[data-testid=endgame] [data-place=board] [data-letter]",
    ),
  ].filter((t) => t.textContent !== "").length;
const play = () =>
  document.querySelector(".er-play")?.getAttribute("aria-label");
/** The colours the finish blooms in, square by square. */
const blooms = () =>
  new Set(
    [...document.querySelectorAll(".er-bloom .mosaic-color")].map((r) =>
      r.getAttribute("fill"),
    ),
  );

/** The squares lit as one person's. */
const lit = () =>
  [...document.querySelectorAll("[data-testid=endgame] [data-on] [data-wash]")]
    .map((square) => Number(square.getAttribute("data-wash")))
    .sort((a, b) => a - b);

/** The finished room, at rest, with its whole board and a solve to play. */
function atRest() {
  expect(room()!.dataset).toMatchObject({
    form: "play",
    handover: "done",
    bloom: "gone",
  });
  expect(letters()).toBe(fixture.letters.size);
  expect(play()).toBe(P.start);
  expect(solveGrid()).toBeNull();
}

describe("a room seen to finish", () => {
  it("hands its solve over, blooms once in everyone's colours, and rests", async () => {
    await open({ finished: false });
    expect(solveGrid()).not.toBeNull();
    expect(room()).toBeNull();
    expect(asked).not.toContain("keystrokes");

    await finish();
    expect(room()!.dataset).toMatchObject({ handover: "solve" });
    expect(bloom()).toBeNull();
    await wait(200);
    expect(room()!.dataset).toMatchObject({ bloom: "drawing" });
    expect(bloom()).not.toBeNull();
    expect(blooms().size).toBe(new Set(firstRight().values()).size);
    await wait(5_000);
    atRest();
    await wait(5_000);
    expect(bloom()).toBeNull();
  });

  it("blooms and rests where no answer comes", async () => {
    await open({ finished: false });
    answers = { keystrokes: "down", picks: "down", analysis: "down" };
    await finish();
    await wait(ASKED_ENOUGH);
    expect(bloom()).not.toBeNull();
    await wait(5_000);
    expect(room()!.dataset).toMatchObject({ form: "rest", bloom: "gone" });
    expect(letters()).toBe(fixture.letters.size);
  });

  it("keeps its finish through a lost connection, and blooms no second time", async () => {
    await open({ finished: false });
    await finish();
    await wait(6_000);
    await act(async () => store.connectionLost());
    await act(async () => store.receive(welcome()));
    await wait(500);
    expect(bloom()).toBeNull();
    atRest();
  });
});

describe("a room found finished", () => {
  it("opens at rest, with no bloom and its own time", async () => {
    await open();
    expect(bloom()).toBeNull();
    atRest();
    expect(document.querySelector("[data-part=time]")!.textContent).toBe(
      "20:00",
    );
  });

  it("finished while somebody was away, it blooms as they come back", async () => {
    await open({ finished: false });
    await act(async () => store.connectionLost());
    await wait(500);
    await act(async () => store.receive(welcome()));
    await wait(200);
    expect(bloom()).not.toBeNull();
    await wait(5_000);
    atRest();
  });

  it("is the whole board and no more where neither answer comes", async () => {
    answers = { keystrokes: "down", picks: "down", analysis: "down" };
    await open();
    await wait(ASKED_ENOUGH);
    expect(room()!.dataset).toMatchObject({ form: "rest" });
    expect(letters()).toBe(fixture.letters.size);
    expect(play()).toBeUndefined();
  });

  it("is a list of its moments for somebody the play log is not for, with each person's squares to light", async () => {
    answers.keystrokes = "refused";
    await open();
    expect(room()!.dataset).toMatchObject({ form: "list" });
    expect(letters()).toBe(fixture.letters.size);
    expect(play()).toBeUndefined();
    const mine = fixture.members[0]!.userId;
    await act(async () =>
      document.querySelector<HTMLElement>(`[data-who="${mine}"]`)!.click(),
    );
    const squares = [...firstRight()].filter(([, by]) => by === mine);
    expect(squares.length).toBeGreaterThan(0);
    expect(lit()).toEqual(squares.map(([cell]) => cell).sort((a, b) => a - b));
  });

  it("lights nobody's squares where whose they are is not known", async () => {
    answers = { keystrokes: "refused", picks: "ok", analysis: "down" };
    await open();
    await wait(ASKED_ENOUGH);
    const mine = fixture.members[0]!.userId;
    await act(async () =>
      document.querySelector<HTMLElement>(`[data-who="${mine}"]`)!.click(),
    );
    expect(lit()).toEqual([]);
  });

  it("asks nothing of the older route where the play log has it all", async () => {
    await open();
    await wait(3_000);
    expect(asked).not.toContain("analysis");
  });

  it("keeps a phone's clue bar, whose label opens the list of clues and says so", async () => {
    await open();
    const bar = document.querySelector(
      '[data-testid=endgame] [data-place=band] [data-part=clue-band][class~="md:hidden"]',
    )!;
    expect(
      [...bar.querySelectorAll("button")].map((b) =>
        b.getAttribute("aria-label"),
      ),
    ).toEqual([
      Copy.solve.previousClue,
      Copy.solve.clueList.show,
      Copy.solve.nextClue,
    ]);
  });

  it("solved by one person, it plays like any other", async () => {
    fixture = endgameFixture("solo");
    await open();
    atRest();
  });

  it("watched by somebody who never solved, it plays too", async () => {
    await open({ self: "watcher", role: "spectator" });
    atRest();
  });
});
