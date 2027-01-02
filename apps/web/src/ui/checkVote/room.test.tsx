// @vitest-environment happy-dom
// The check vote in the production room (LiveApp's LiveGame) on the real store: asking, answering, every way
// it closes, and what the board, the clue band, the clock's door and a screen reader have of it meanwhile
// (PROTOCOL.md sections 4, 6 and 10; D32).
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Board,
  CheckVoteClosedEvent,
  CheckVoteView,
  ClientMessage,
  Participant,
  ServerMessage,
} from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { LiveGame } from "../../LiveApp";
import { fixturePuzzle } from "../../flare/fixture";
import { createMockIdentity } from "../../identity";
import type { WsTransport } from "../../net/wsTransport";
import { GameStore } from "../../store/gameStore";
import { NavPrefsProvider } from "../useNavPrefs";
import { ThemeProvider } from "../useTheme";

const V = Copy.check.vote;
const START = Date.parse("2026-12-30T20:00:00Z");
const puzzle = fixturePuzzle();
const CELLS = puzzle.cols * puzzle.rows;

/** What the room last said about stepping back from the board, and how often it was drawn. happy-dom lays nothing
 * out, so nobody can step back in it. */
const stepBack = vi.hoisted(() => ({ clear: false, drawn: 0 }));
vi.mock("../../around/useStepBack", async (original) => {
  const real = await original<typeof import("../../around/useStepBack")>();
  return {
    ...real,
    useStepBack: (input: Parameters<typeof real.useStepBack>[0]) => {
      stepBack.clear = input.clear;
      stepBack.drawn += 1;
      return real.useStepBack(input);
    },
  };
});

let host: HTMLElement;
let root: Root;
let store: GameStore;
let frames: ClientMessage[];
let seq: number;
let lessMotion: boolean;
let desk: boolean;

const person = (
  userId: string,
  over: Partial<Participant> = {},
): Participant => ({
  userId,
  displayName: userId[0]!.toUpperCase() + userId.slice(1),
  avatarUrl: null,
  color: "#6F66D4",
  role: "solver",
  connected: true,
  ...over,
});
const TRIO = [person("leon"), person("mara"), person("me", { role: "host" })];
const ALONE = [person("me", { role: "host" })];

const standing = (over: Partial<CheckVoteView> = {}): CheckVoteView => ({
  openedSeq: 7,
  by: "mara",
  electorate: ["leon", "mara", "me"],
  approvals: ["mara"],
  rejections: [],
  needed: 2,
  expiresAt: new Date(START + 30_000).toISOString(),
  ...over,
});

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  vi.useFakeTimers({ now: START });
  frames = [];
  seq = 10;
  lessMotion = false;
  desk = true;
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: query.includes("prefers-reduced-motion")
          ? lessMotion
          : desk && query.includes("min-width"),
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
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** In steps, so a timer that one render sets is there for the next. */
async function wait(ms = 0) {
  for (let left = ms; left >= 0; left -= 20)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(Math.min(20, left));
    });
}

/** Full but for `empty`, as the server last had it. */
const welcome = ({
  people = TRIO,
  empty = [],
  vote = null,
  wrong = [],
  role = "host",
}: {
  people?: Participant[];
  empty?: number[];
  vote?: CheckVoteView | null;
  wrong?: number[];
  role?: Participant["role"];
} = {}): ServerMessage => ({
  type: "welcome",
  protocolVersion: 1,
  self: { userId: "me", role },
  board: {
    seq,
    status: "ongoing",
    firstFillAt: new Date(START - 60_000).toISOString(),
    completedAt: null,
    abandonedAt: null,
    cells: Array.from({ length: CELLS }, (_, cell) =>
      puzzle.blocks.has(cell) || empty.includes(cell)
        ? { v: null, by: null }
        : { v: "A", by: "mara" },
    ),
    checkedWrongCells: wrong,
    checkCount: 0,
    checkVote: vote,
    participants: people,
    cursors: [],
    recentCommandIds: [],
    stats: null,
  } satisfies Board,
});

async function open(as: Parameters<typeof welcome>[0] = {}) {
  store.receive(welcome(as));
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
              puzzle,
              role: as.role ?? "host",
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
  await wait();
  frames.length = 0;
}

// --- What the server says ---

const at = () => new Date(Date.now()).toISOString();
const hear = (...messages: ServerMessage[]) =>
  act(async () => messages.forEach((m) => store.receive(m)));
const opened = (by: string, electorate = ["leon", "mara", "me"]) =>
  ({
    type: "checkVoteOpened",
    seq: ++seq,
    by,
    electorate,
    needed: Math.floor(electorate.length / 2) + 1,
    expiresAt: new Date(Date.now() + 30_000).toISOString(),
    commandId: "theirs",
    at: at(),
  }) satisfies ServerMessage;
const cast = (by: string, approve: boolean) =>
  ({
    type: "checkVoteCast",
    seq: ++seq,
    voteSeq: store.checkVote!.openedSeq,
    by,
    approve,
    commandId: "theirs",
    at: at(),
  }) satisfies ServerMessage;
const closed = (
  outcome: CheckVoteClosedEvent["outcome"],
  reason?: CheckVoteClosedEvent["reason"],
) =>
  ({
    type: "checkVoteClosed",
    seq: ++seq,
    voteSeq: 1,
    outcome,
    ...(reason === undefined ? {} : { reason }),
    at: at(),
  }) satisfies ServerMessage;
const checked = (wrongCells: number[]) =>
  ({
    type: "puzzleChecked",
    seq: ++seq,
    wrongCells,
    checkCount: 1,
    commandId: "theirs",
    at: at(),
  }) satisfies ServerMessage;

// --- What is on the page ---

const byText = (text: string, within: ParentNode = document) =>
  [...within.querySelectorAll<HTMLButtonElement>("button")].filter(
    (b) => (b.getAttribute("aria-label") ?? b.textContent) === text,
  );
/** The vote's bars: a phone's strip over its clue, and a desk's over the reactions, which say the same. */
const bars = () => [
  ...document.querySelectorAll<HTMLElement>(".vote-surface-enter"),
];
const said = () =>
  bars()[0] === undefined
    ? null
    : [...bars()[0]!.querySelectorAll("span")]
        .filter((s) => s.children.length === 0)
        .map((s) => s.textContent);
const verbs = () =>
  [V.checkIt, V.keepSolving].map((word) => byText(word, bars()[0])[0]);
/** What a screen reader is told of the vote. */
const heard = () =>
  document.querySelector("[data-place=band] [role=status][aria-live=polite]")!
    .textContent;
/** The vote lies over the reactions of a desk, and the clue keeps its band. */
const overReactions = () =>
  document.querySelector("[data-place=tray] .vote-surface-enter") !== null;
const grid = () => document.querySelector<HTMLElement>("[data-testid=grid]")!;
const marked = () =>
  [...grid().querySelectorAll('[fill="var(--cell-wrong)"]')]
    .map((square) => Number(square.getAttribute("data-square")))
    .sort((a, b) => a - b);
const washed = () => grid().querySelectorAll(".check-wash-cell").length;
const sent = <T extends ClientMessage["type"]>(kind: T) =>
  frames.filter((f) => f.type === kind);

const press = (button: HTMLElement) => act(async () => button.click());
const type = (key: string) =>
  act(async () => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
const pointer = (on: Element, kind: string) =>
  act(async () => {
    on.dispatchEvent(
      new PointerEvent(kind, {
        bubbles: true,
        button: 0,
        pointerType: "mouse",
      }),
    );
  });
/** The clock's door, where Check puzzle is. */
const door = () =>
  document.querySelector<HTMLElement>("[data-slot=popover-content]")!;
async function openDoor() {
  await press(document.querySelector<HTMLElement>("[data-part=clock]")!);
  await wait();
}

/** How often the whole room is drawn in two seconds in which nothing happens but its clock, which ticks twice in
 * them, or a third time at their edge. */
async function drawnAtRest() {
  const before = stepBack.drawn;
  await wait(2_000);
  return stepBack.drawn - before;
}

/** The board and the reactions as they are with no vote about. */
function nothingOfAVote() {
  expect(bars()).toHaveLength(0);
  expect(heard()).toBe("");
  expect(overReactions()).toBe(false);
  expect(washed()).toBe(0);
  expect(stepBack.clear).toBe(true);
}

describe("asking for a check", () => {
  it("a hold asks the room, once, and the one who asked waits with no answers to give", async () => {
    await open();
    nothingOfAVote();
    await openDoor();
    const [control] = byText(Copy.check.action, door());
    await pointer(control!, "pointerdown");
    await wait(300);
    expect(sent("checkPuzzle")).toEqual([]);
    await wait(400);
    expect(sent("checkPuzzle")).toHaveLength(1);

    await hear(opened("me"));
    expect(said()).toContain(V.waiting);
    expect(heard()).toBe(V.waiting);
    expect(verbs()).toEqual([undefined, undefined]);
    expect(overReactions()).toBe(true);
    expect(stepBack.clear).toBe(false);
    expect(byText(Copy.check.action, door())).toEqual([]);
    expect(door().textContent).toContain(Copy.check.voteOpen);
  });

  it("waits for a full board, by what the server has and not what was just typed", async () => {
    await open({ empty: [0] });
    await openDoor();
    const control = () => byText(Copy.check.action, door())[0]!;
    expect(control().disabled).toBe(true);
    expect(door().textContent).toContain(Copy.check.squaresLeft({ count: 1 }));
    await act(async () => store.placeLetter(0, "B"));
    expect(control().disabled).toBe(true);
    await hear({
      type: "cellSet",
      seq: ++seq,
      cell: 0,
      value: "B",
      by: "me",
      commandId: (frames.at(-1) as { commandId: string }).commandId,
      at: at(),
    });
    expect(control().disabled).toBe(false);
  });

  it("is not sent where a square was emptied as the hold ended", async () => {
    await open();
    await openDoor();
    await pointer(byText(Copy.check.action, door())[0]!, "pointerdown");
    await act(async () => {
      store.receive({
        type: "cellSet",
        seq: ++seq,
        cell: 0,
        value: null,
        by: "mara",
        commandId: "theirs",
        at: at(),
      });
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(sent("checkPuzzle")).toEqual([]);
  });

  it("alone, a confirmation asks, and the marks come at once with nothing of a vote", async () => {
    await open({ people: ALONE });
    await openDoor();
    await press(byText(Copy.check.action, door())[0]!);
    await wait();
    const dialog = document.querySelector(
      "[role=dialog]:not([data-slot=popover-content])",
    )!;
    await press(byText(Copy.check.confirm.action, dialog)[0]!);
    expect(sent("checkPuzzle")).toHaveLength(1);
    await hear(opened("me", ["me"]));
    nothingOfAVote();
    await hear(closed("passed"), checked([3, 8]));
    nothingOfAVote();
    expect(marked()).toEqual([3, 8]);
  });
});

describe("answering", () => {
  it.each([
    ["check", 0, true],
    ["keep solving", 1, false],
  ])(
    "%s sends one answer, and both rest where they are",
    async (_, which, approve) => {
      await open();
      await hear(opened("mara"));
      expect(said()).toContain("Mara");
      expect(heard()).toBe(V.proposal({ name: "Mara" }));
      const before = verbs();
      await press(before[which]!);
      expect(sent("castCheckVote")).toMatchObject([
        { voteSeq: store.checkVote!.openedSeq, approve },
      ]);
      expect(verbs()).toEqual(before);
      expect(before.map((b) => b!.disabled)).toEqual([true, true]);
      await press(before[which]!);
      expect(sent("castCheckVote")).toHaveLength(1);

      await hear(cast("me", approve));
      expect(verbs()).toEqual([undefined, undefined]);
      expect(heard()).toBe(V.proposal({ name: "Mara" }));
    },
  );

  it("an answer the server refuses can be given again", async () => {
    await open();
    await hear(opened("mara"));
    await press(verbs()[0]!);
    await hear({
      type: "error",
      code: "NO_VOTE_OPEN",
      message: "",
      fatal: false,
      commandId: (sent("castCheckVote")[0] as { commandId: string }).commandId,
    } as ServerMessage);
    expect(verbs().map((b) => b!.disabled)).toEqual([false, false]);
  });

  it("the keys stay the board's: nothing takes the keyboard, and letters go out", async () => {
    await open();
    await act(async () => grid().focus());
    await hear(opened("mara"));
    expect(document.activeElement).toBe(grid());
    await type("b");
    await type("c");
    expect(sent("placeLetter")).toMatchObject([
      { cell: 0, value: "B" },
      { cell: 1, value: "C" },
    ]);
    await hear(closed("passed"), checked([3]));
    await type("d");
    expect(sent("placeLetter")).toHaveLength(3);
    expect(document.activeElement).toBe(grid());
  });

  it("one that opens under a phone's list of clues is there to answer once the list is put away", async () => {
    desk = false;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(390);
    await open();
    await press(
      document.querySelector<HTMLElement>(
        `[data-place=band] button[aria-label="${Copy.solve.clueList.show}"]`,
      )!,
    );
    await wait(400);
    const list = () =>
      document.querySelector("[role=dialog][data-slot=sheet-content]");
    expect(list()).not.toBeNull();
    expect(stepBack.clear).toBe(false);
    await hear(opened("mara"));
    expect(list()).not.toBeNull();
    await press(
      list()!.querySelector<HTMLElement>(
        `button[aria-label="${Copy.shell.close}"]`,
      )!,
    );
    await wait(400);
    expect(list()).toBeNull();
    expect(stepBack.clear).toBe(false);
    await press(verbs()[0]!);
    expect(sent("castCheckVote")).toHaveLength(1);
  });

  it("a spectator, and whoever came after it opened, see it with no answers to give", async () => {
    await open({
      people: [...TRIO.slice(0, 2), person("me", { role: "spectator" })],
      role: "spectator",
    });
    await hear(opened("mara", ["leon", "mara"]));
    expect(heard()).toBe(V.proposal({ name: "Mara" }));
    expect(verbs()).toEqual([undefined, undefined]);
  });

  it("a vote out of time rests its answers before the server has closed it", async () => {
    await open();
    await hear(opened("mara"));
    await wait(29_000);
    expect(verbs().map((b) => b!.disabled)).toEqual([false, false]);
    await wait(1_200);
    expect(verbs().map((b) => b!.disabled)).toEqual([true, true]);
    await hear(closed("failed", "EXPIRED"));
    expect(said()).toEqual([V.closed({ reason: "expired" })]);
  });
});

describe("how it closes", () => {
  it("passed: a breath with no marks, each mark with its own wash, then the clue again", async () => {
    await open();
    await hear(opened("mara"));
    await hear(closed("passed"), checked([3, 8, 15]));
    expect(said()).toEqual([V.checking]);
    expect(heard()).toBe(V.checking);
    expect(overReactions()).toBe(true);
    expect(washed()).toBe(3);
    await wait(580);
    expect(marked()).toEqual([]);
    await wait(40);
    expect(marked()).toEqual([3]);
    expect(said()).toEqual([V.toFix({ count: 3 })]);
    expect(heard()).toBe(V.toFix({ count: 3 }));
    await wait(60);
    expect(marked()).toEqual([3, 8]);
    await wait(60);
    expect(marked()).toEqual([3, 8, 15]);
    expect(stepBack.clear).toBe(false);
    await wait(900);
    nothingOfAVote();
    expect(marked()).toEqual([3, 8, 15]);
  });

  it("passed: a mark typed over while it waits is not drawn", async () => {
    await open();
    await act(async () => grid().focus());
    await hear(opened("mara"));
    await hear(closed("passed"), checked([0, 8]));
    await type("b");
    await wait(2_000);
    expect(marked()).toEqual([8]);
  });

  it("with less motion the marks are all there at once, with no wash", async () => {
    lessMotion = true;
    await open();
    await hear(opened("mara"));
    await hear(closed("passed"), checked([3, 8]));
    expect(marked()).toEqual([3, 8]);
    expect(washed()).toBe(0);
    expect(heard()).toBe(V.toFix({ count: 2 }));
    await wait(340);
    nothingOfAVote();
  });

  it.each([
    ["REJECTED", "failed", "rejected"],
    ["EXPIRED", "failed", "expired"],
    ["GRID_BROKEN", "cancelled", "gridBroken"],
  ] as const)(
    "%s: one line for everybody, then the clue again",
    async (reason, outcome, words) => {
      await open();
      await hear(opened("mara"));
      await hear(closed(outcome, reason));
      expect(said()).toEqual([V.closed({ reason: words })]);
      expect(heard()).toBe(V.closed({ reason: words }));
      expect(overReactions()).toBe(true);
      expect(stepBack.clear).toBe(false);
      await wait(2_400);
      expect(bars()).toHaveLength(2);
      await wait(140);
      nothingOfAVote();
    },
  );

  it("only the one who asked is told how many said check", async () => {
    await open();
    await hear(opened("me"));
    await hear(cast("leon", false));
    await hear(closed("failed", "REJECTED"));
    expect(said()).toEqual([
      V.closed({ reason: "rejected" }),
      V.tally({ approvals: 1, needed: 2 }),
    ]);
  });

  it("a room that ends under it says nothing of it", async () => {
    await open();
    await hear(opened("mara"));
    await hear(closed("cancelled", "TERMINAL"), {
      type: "gameAbandoned",
      seq: ++seq,
      at: at(),
    } as ServerMessage);
    expect(bars()).toHaveLength(0);
    expect(heard()).toBe("");
    expect(overReactions()).toBe(false);
  });

  it("a puzzle that finishes under it goes to its ending with nothing of it", async () => {
    await open();
    await hear(opened("mara"));
    await hear(closed("cancelled", "TERMINAL"), {
      type: "gameCompleted",
      seq: ++seq,
      at: at(),
      stats: {
        solveTimeSeconds: 60,
        totalEvents: 20,
        participantCount: 3,
        checkCount: 0,
      },
    });
    expect(bars()).toHaveLength(0);
    expect(
      document.querySelector("[data-place=band] [role=status]"),
    ).toBeNull();
    expect(document.body.textContent).not.toContain(
      V.proposal({ name: "Mara" }),
    );
  });

  it("another opened while the last one's line stands takes its place", async () => {
    await open();
    await hear(opened("mara"));
    await hear(closed("failed", "REJECTED"));
    await wait(1_000);
    await hear(opened("leon"));
    expect(heard()).toBe(V.proposal({ name: "Leon" }));
    await wait(3_000);
    expect(heard()).toBe(V.proposal({ name: "Leon" }));
    expect(verbs().map((b) => b!.disabled)).toEqual([false, false]);
  });

  it("Check puzzle rests while a vote is open and is back as soon as it has closed", async () => {
    await open();
    await openDoor();
    await hear(opened("mara"));
    expect(byText(Copy.check.action, door())).toEqual([]);
    await hear(closed("failed", "REJECTED"));
    expect(byText(Copy.check.action, door())).toHaveLength(1);
  });
});

describe("arriving, leaving and coming back", () => {
  it("whoever arrives in the middle of one finds it, and can answer if it is theirs to answer", async () => {
    await open({ vote: standing() });
    expect(heard()).toBe(V.proposal({ name: "Mara" }));
    await press(verbs()[1]!);
    expect(sent("castCheckVote")).toMatchObject([
      { voteSeq: 7, approve: false },
    ]);
  });

  it("whoever had answered finds their answer given", async () => {
    await open({ vote: standing({ rejections: ["me"] }) });
    expect(heard()).toBe(V.proposal({ name: "Mara" }));
    expect(verbs()).toEqual([undefined, undefined]);
  });

  it("the vote stands through a lost connection, and one still open is the same one after", async () => {
    await open();
    await hear(opened("mara"));
    const vote = store.checkVote!;
    await press(verbs()[0]!);
    await act(async () => store.connectionLost());
    expect(heard()).toBe(V.proposal({ name: "Mara" }));
    await hear(welcome({ vote }));
    expect(heard()).toBe(V.proposal({ name: "Mara" }));
    expect(verbs().map((b) => b!.disabled)).toEqual([false, false]);
    await hear(closed("failed", "REJECTED"));
    expect(said()).toEqual([V.closed({ reason: "rejected" })]);
  });

  it("the room is drawn no more often with a vote open, nor after one that closed while away", async () => {
    await open();
    await wait(1_000);
    const atRest = await drawnAtRest();
    await hear(opened("mara"));
    expect(await drawnAtRest()).toBeLessThanOrEqual(atRest + 1);
    await act(async () => store.connectionLost());
    await hear(welcome());
    expect(await drawnAtRest()).toBeLessThanOrEqual(atRest + 1);
  });

  it("one the server takes up again after it closed can be answered", async () => {
    await open();
    await hear(opened("mara"));
    const vote = store.checkVote!;
    await hear(closed("failed", "REJECTED"));
    await hear(welcome({ vote }));
    await wait(3_000);
    expect(heard()).toBe(V.proposal({ name: "Mara" }));
    await press(verbs()[0]!);
    expect(sent("castCheckVote")).toHaveLength(1);
  });

  it("one that closed while away is gone, with no line, and its marks are there", async () => {
    await open();
    await hear(opened("mara"));
    await act(async () => store.connectionLost());
    await hear(welcome({ wrong: [3, 8] }));
    nothingOfAVote();
    expect(marked()).toEqual([3, 8]);
    await openDoor();
    expect(byText(Copy.check.action, door())).toHaveLength(1);
    await hear(opened("leon"));
    expect(heard()).toBe(V.proposal({ name: "Leon" }));
  });
});

describe("a full board that is wrong (design/check-vote/UX.md U12)", () => {
  const F = Copy.check.full;
  const letter = (
    cell: number,
    value: string | null,
    over: object = {},
    by = "mara",
  ): ServerMessage => ({
    type: "cellSet",
    seq: ++seq,
    cell,
    value,
    by,
    commandId: "theirs",
    at: at(),
    ...over,
  });
  const WRONG = { fullButWrong: true } as const;
  const tray = () => document.querySelector("[data-place=tray]")!;
  const line = () => tray().querySelector("[data-part=full-board]");
  const small = () =>
    tray().querySelector<HTMLButtonElement>("[data-full-board-small]");
  const aloud = () =>
    [...document.querySelectorAll("p.sr-only[aria-live=polite]")]
      .map((p) => p.textContent)
      .join("");
  const nothingSaid = () => {
    expect([line(), small(), aloud()]).toEqual([null, null, ""]);
  };
  const button = () => byText(Copy.check.action, line()!)[0]!;

  it("says so over the reactions with the last letter, and aloud once, and Check puzzle asks the room", async () => {
    await open({ empty: [0] });
    nothingSaid();
    await hear(letter(0, "B", WRONG));
    expect(line()!.textContent).toContain(F.notRight);
    expect(aloud()).toBe(F.notRight);
    expect(overReactions()).toBe(false);
    // INV-6: nothing of which squares, or how many.
    expect(tray().textContent).not.toMatch(/\d/);
    expect(marked()).toEqual([]);

    // Held, as in the clock's door: a thumb that is typing asks nobody anything.
    expect(button().textContent).toContain(Copy.check.hold.cue);
    await pointer(button(), "pointerdown");
    await wait(300);
    await pointer(button(), "pointerup");
    await wait(1_000);
    expect(sent("checkPuzzle")).toEqual([]);
    expect(line()).not.toBeNull();
    await pointer(button(), "pointerdown");
    await wait(700);
    expect(sent("checkPuzzle")).toHaveLength(1);
    // Another before the room has answered asks nothing.
    expect(button().disabled).toBe(true);
    await hear(opened("me"));
    nothingSaid();
    expect(overReactions()).toBe(true);
    await hear(closed("failed", "REJECTED"));
    await wait(5_000);
    nothingSaid();
  });

  it("never flashes over a right board, however long the finish takes to come", async () => {
    await open({ empty: [0] });
    await hear(letter(0, "B"));
    await wait(10_000);
    nothingSaid();
  });

  it("waits for what this person typed, and is small once they go on", async () => {
    await open({ empty: [0] });
    await act(async () => store.placeLetter(1, "C"));
    await hear(letter(0, "B", WRONG));
    nothingSaid();
    const mine = (frames.at(-1) as { commandId: string }).commandId;
    await hear(letter(1, "C", { ...WRONG, commandId: mine }, "me"));
    expect(line()).not.toBeNull();

    grid().focus();
    await type("ArrowDown");
    expect(line()).toBeNull();
    expect(small()!.getAttribute("aria-label")).toBe(F.notRight);
    // It is read out as it comes, and not again for being small or whole.
    expect(aloud()).toBe(F.notRight);
    await press(small()!);
    expect(line()).not.toBeNull();
    expect(sent("checkPuzzle")).toEqual([]);
  });

  it("goes as this person clears a square, before the room has said so, and comes again for the next full board", async () => {
    await open({ empty: [0] });
    await hear(letter(0, "B", WRONG));
    await act(async () => store.clearCell(3));
    nothingSaid();
    const mine = (frames.at(-1) as { commandId: string }).commandId;
    await hear(letter(3, null, { commandId: mine }, "me"));
    nothingSaid();
    await hear(letter(3, "D", WRONG));
    expect(line()).not.toBeNull();
  });

  it("goes with the letter that puts the board right, and the finish finds nothing to cover", async () => {
    await open({ empty: [0] });
    await hear(letter(0, "B", WRONG));
    await hear(letter(0, "A"));
    nothingSaid();
  });

  it("gives its place to a lost connection", async () => {
    await open();
    expect(line()).not.toBeNull();
    await act(async () => store.connectionLost());
    await wait(3_000);
    expect(line()).toBeNull();
    expect(tray().querySelector("[data-part=connection]")).not.toBeNull();
  });

  it("is not for somebody who only watches", async () => {
    await open({ role: "spectator" });
    nothingSaid();
  });

  it("asks at once with a screen reader's press, which cannot hold", async () => {
    await open();
    await press(button());
    expect(sent("checkPuzzle")).toHaveLength(1);
  });

  it("asks somebody who is alone before it checks, and their keys go back to the board", async () => {
    await open({ people: ALONE });
    expect(button().textContent).not.toContain(Copy.check.hold.cue);
    button().focus();
    await press(button());
    expect(sent("checkPuzzle")).toEqual([]);
    const dialog = document.querySelector<HTMLElement>("[role=dialog]")!;
    await press(byText(Copy.check.confirm.action, dialog)[0]!);
    expect(sent("checkPuzzle")).toHaveLength(1);
    await hear(opened("me", ["me"]));
    await hear(closed("passed"), checked([3]));
    await wait(500);
    nothingSaid();
    expect(marked()).toEqual([3]);
    expect(document.activeElement).toBe(grid());
  });
});
