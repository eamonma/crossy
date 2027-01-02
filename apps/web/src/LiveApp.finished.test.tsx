// @vitest-environment happy-dom
// A finished game opens finished: what the first answer says of its end is drawn at once, the finished
// page's reads go out beside the socket, and the letters wait for their colours. The welcome wins wherever
// it disagrees. A finish is played once, for whoever saw it happen (INV-3), and never for this early word.
import { act } from "react";
import type { ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { ThemeProvider } from "./ui/useTheme";
import { createMockIdentity } from "./identity";
import { forgetEndings, noteEnding, noteOngoing } from "./domain/ending";
import { UNKNOWN_COLOR } from "./endgame/people";
import { keepFinishSound } from "./finishSound/choice";
import { LiveApp } from "./LiveApp";

const speaker = vi.hoisted(() => ({
  playPiece: vi.fn(() => Promise.resolve(null)),
  readySpeaker: vi.fn(() => Promise.resolve(true)),
  restSpeaker: vi.fn(),
  wakeSpeaker: vi.fn(),
}));
vi.mock("./finishSound/speaker", () => speaker);

const API = "https://api.test";
const AT = "2026-12-20T20:21:40.000Z";
const START = "2026-12-20T20:00:00.000Z";
const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: API,
  guestsEnabled: true,
};
const TOKEN = ["{}", JSON.stringify({ sub: "u1" }), ""].map(btoa).join(".");
const PARAMS = new URLSearchParams({ token: TOKEN });

class Socket {
  static readonly OPEN = 1;
  static last: Socket | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: object) => void) | null = null;
  readyState = 0;
  constructor() {
    Socket.last = this;
  }
  send(): void {}
  close(): void {
    this.readyState = 3;
  }
}

const VIEW = {
  puzzle: {
    puzzleId: "p1",
    rows: 1,
    cols: 2,
    blocks: [],
    circles: [],
    shadedCircles: [],
    clues: {
      across: [{ number: 1, text: "Greeting", cellIndices: [0, 1] }],
      down: [],
    },
  },
  name: "Rainy Sunday",
  session: { ws: "wss://session.test/games/g1/ws" },
  members: [
    { userId: "u1", role: "host", joinedAt: START },
    { userId: "u2", role: "solver", joinedAt: START },
  ],
};
const LOG = {
  durationSeconds: 9,
  events: [
    {
      cell: 0,
      userId: "u1",
      value: "H",
      atSeconds: 0,
      correct: true,
      first: true,
    },
    {
      cell: 1,
      userId: "u2",
      value: "I",
      atSeconds: 9,
      correct: true,
      first: true,
    },
  ],
  rows: [],
};
const PICKS = { pickerVersion: 3, picks: [] };

let root: Root;
let host: HTMLElement;
/** Every address asked for, in order. */
let asked: string[];
/** The answers that have been held back, by address. */
let held: Map<string, (response: Response) => void>;
/** What is held back besides the page's own reads. */
let holds: string[];

const answer = (leaf: string, body: object, status = 200) =>
  act(async () => {
    await waitFor(() => expect(held.has(leaf)).toBe(true));
    held.get(leaf)!(Response.json(body, { status }));
    held.delete(leaf);
    await new Promise((done) => setTimeout(done, 0));
  });

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  forgetEndings();
  Socket.last = null;
  asked = [];
  held = new Map();
  holds = [];
  vi.stubGlobal("WebSocket", Socket);
  // happy-dom has no layout, and no offsetParent at all.
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get: () => null,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const leaf = url.replace(`${API}/games/g1`, "");
      asked.push(leaf);
      return ["", "/keystrokes", "/picks", ...holds].includes(leaf)
        ? new Promise<Response>((done) => held.set(leaf, done))
        : Promise.resolve(Response.json({}, { status: 404 }));
    }),
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

/** Until the player has drawn its frames and stands. */
const still = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 120));
  });
const open = (headed?: ComponentProps<typeof LiveApp>["headed"]) =>
  act(async () =>
    root.render(
      <ThemeProvider>
        <LiveApp
          gameId="g1"
          params={PARAMS}
          config={CONFIG}
          identity={createMockIdentity({
            initialSession: {
              userId: "u1",
              displayName: "Ada",
              isAnonymous: false,
              avatarUrl: null,
            },
          })}
          navigate={() => {}}
          headed={headed}
        />
      </ThemeProvider>,
    ),
  );

const say = (frame: object) =>
  act(async () => Socket.last!.onmessage?.({ data: JSON.stringify(frame) }));
const welcome = (
  status: "ongoing" | "completed" | "abandoned",
  letters: readonly (string | null)[] = ["H", "I"],
) =>
  say({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "u1", role: "host" },
    board: {
      seq: 2,
      status,
      firstFillAt: START,
      completedAt: status === "completed" ? AT : null,
      abandonedAt: status === "abandoned" ? AT : null,
      cells: letters.map((v, i) => ({
        v,
        by: v === null ? null : i === 0 ? "u1" : "u2",
      })),
      checkedWrongCells: [],
      checkCount: 0,
      participants: [
        ["u1", "Ada", "#3e63dd", "host"],
        ["u2", "Grace", "#e5484d", "solver"],
      ].map(([userId, displayName, color, role]) => ({
        userId,
        displayName,
        color,
        role,
        avatarUrl: null,
        connected: true,
      })),
      cursors: [],
      recentCommandIds: [],
      stats:
        status === "completed"
          ? {
              solveTimeSeconds: 1300,
              totalEvents: 2,
              participantCount: 2,
              checkCount: 0,
            }
          : null,
    },
  });
const finish = async () => {
  await say({
    type: "cellSet",
    seq: 3,
    cell: 1,
    value: "I",
    by: "u2",
    commandId: "c1",
    at: AT,
  });
  await say({
    type: "gameCompleted",
    seq: 4,
    at: AT,
    stats: {
      solveTimeSeconds: 1300,
      totalEvents: 3,
      participantCount: 2,
      checkCount: 0,
    },
  });
};

const DONE = { ...VIEW, completedAt: AT, abandonedAt: null };
/** The same from a server that says who is who. */
const NAMED = {
  ...DONE,
  members: [
    { ...VIEW.members[0], displayName: "Ada", color: "#3e63dd" },
    { ...VIEW.members[1], displayName: "Grace", color: "#e5484d" },
  ].map((m) => ({ ...m, avatarUrl: null })),
};
const ENDED = { ...VIEW, completedAt: null, abandonedAt: AT };
const ONGOING = { ...VIEW, completedAt: null, abandonedAt: null };

const endgame = () => host.querySelector<HTMLElement>("[data-testid=endgame]");
const letters = () =>
  [...host.querySelectorAll("[data-letter]")].map((el) => el.textContent);
const coloured = () =>
  [...host.querySelectorAll<SVGElement>("[data-wash]")].map(
    (el) => el.style.opacity !== "0",
  );
const clock = () => host.querySelector("[data-part=time]")?.textContent ?? null;
/** What only a room being solved has, where a person could see it. */
const solveChrome = () =>
  [
    ...host.querySelectorAll(
      ".keys, [data-part=clue-band], [data-place=across], [data-place=down]",
    ),
  ].filter(
    (el) =>
      el.closest("[data-bare], [data-waiting]") === null &&
      // The keys stand under the frame (solveLayout/frame.css).
      !el.matches("[data-bare] ~ .keys"),
  );
/** The finish being played: the solve handing over, or the board's bloom. */
const ceremony = () =>
  endgame() !== null &&
  (endgame()!.dataset["handover"] !== "done" ||
    endgame()!.dataset["bloom"] !== "gone");

describe("a room opened finished", () => {
  it("is the finished page from the first answer, with its reads beside the socket", async () => {
    await open();
    await answer("", DONE);
    expect(endgame()?.dataset["form"]).toBe("loading");
    expect(Socket.last).not.toBeNull();
    expect(asked).toEqual(expect.arrayContaining(["/keystrokes", "/picks"]));
    expect(solveChrome()).toEqual([]);
    expect(clock()).toBeNull();
  });

  it("holds the letters until their colours are known, whichever answer is last", async () => {
    await open();
    await answer("", DONE);
    await answer("/keystrokes", LOG);
    await answer("/picks", PICKS);
    expect(letters().join("")).toBe("");
    await welcome("completed");
    expect(letters()).toEqual(["H", "I"]);
    expect(coloured()).toEqual([true, true]);
    expect(clock()).toBe("21:40");
  });

  it("holds them as well where the welcome is first", async () => {
    await open();
    await answer("", DONE);
    await welcome("completed");
    expect(letters().join("")).toBe("");
    await answer("/keystrokes", LOG);
    await answer("/picks", PICKS);
    expect(letters()).toEqual(["H", "I"]);
    expect(coloured()).toEqual([true, true]);
  });

  it("INV-3: never plays its finish, told of it first by the answer and then by the welcome", async () => {
    await open();
    await answer("", DONE);
    expect(ceremony()).toBe(false);
    await answer("/keystrokes", LOG);
    await answer("/picks", PICKS);
    expect(ceremony()).toBe(false);
    await welcome("completed");
    expect(ceremony()).toBe(false);
  });

  it("INV-3: nor does a room that ended between the answer and the welcome", async () => {
    await open();
    await answer("", ONGOING);
    await welcome("completed");
    expect(endgame()).not.toBeNull();
    expect(ceremony()).toBe(false);
    expect(letters().join("")).toBe("");
  });

  it("for somebody who came after the finish, the finished board waits for the welcome's letters", async () => {
    await open();
    await answer("", DONE);
    await answer("/keystrokes", { error: "NOT_PARTICIPANT" }, 403);
    await answer("/picks", PICKS);
    expect(letters().join("")).toBe("");
    await welcome("completed");
    expect(endgame()?.dataset["form"]).toBe("list");
    expect(letters()).toEqual(["H", "I"]);
  });

  it("one a host ended has no keys and no clock, and asks for no play", async () => {
    await open();
    await answer("", ENDED);
    expect(host.querySelector(".keys")).toBeNull();
    expect(clock()).toBeNull();
    expect(asked).not.toContain("/keystrokes");
    await welcome("abandoned");
    expect(clock()).toBe("21:40");
  });
});

describe("a finished room whose first answer says who is who", () => {
  const drawn = async () => {
    await open();
    await answer("", NAMED);
    expect(letters().join("")).toBe("");
    await answer("/keystrokes", LOG);
    await answer("/picks", PICKS);
    await still();
  };
  const fills = () =>
    [...host.querySelectorAll("[data-wash]")].map((el) =>
      el.getAttribute("fill"),
    );

  it("INV-3: is drawn whole before the welcome, and plays nothing", async () => {
    await drawn();
    expect(letters()).toEqual(["H", "I"]);
    expect(coloured()).toEqual([true, true]);
    expect(new Set(fills()).size).toBe(2);
    expect(ceremony()).toBe(false);
    // Its time and who is here now are the welcome's.
    expect(clock()).toBeNull();
    expect(host.querySelector("[data-part=presence]")).toBeNull();
  });

  it("INV-3: does not change in any way when the welcome comes", async () => {
    await drawn();
    const before = endgame()!.innerHTML;
    const board = host.querySelector(".eg-board");
    await welcome("completed");
    await still();
    expect(endgame()!.innerHTML).toBe(before);
    expect(host.querySelector(".eg-board")).toBe(board);
    expect(ceremony()).toBe(false);
    expect(clock()).toBe("21:40");
    expect(host.querySelector("[data-part=presence]")).not.toBeNull();
  });

  it("takes the welcome's word where the two differ", async () => {
    await open();
    const [ada, grace] = NAMED.members;
    await answer("", {
      ...NAMED,
      members: [ada, { ...grace, color: "#3e63dd" }],
    });
    await answer("/keystrokes", LOG);
    await answer("/picks", PICKS);
    await still();
    expect(new Set(fills()).size).toBe(1);
    await welcome("completed");
    await still();
    expect(new Set(fills()).size).toBe(2);
  });

  it("draws somebody it does not name in a neutral, as the welcome leaves them", async () => {
    await open();
    await answer("", NAMED);
    await answer("/keystrokes", {
      ...LOG,
      events: [LOG.events[0], { ...LOG.events[1], userId: "gone" }],
    });
    await answer("/picks", PICKS);
    await still();
    expect(fills()[1]).toBe(UNKNOWN_COLOR);
    const before = endgame()!.innerHTML;
    await welcome("completed");
    await still();
    expect(endgame()!.innerHTML).toBe(before);
  });

  it("for somebody who came after the finish still waits for the welcome, which has the letters", async () => {
    await open();
    await answer("", NAMED);
    await answer("/keystrokes", { error: "NOT_PARTICIPANT" }, 403);
    await answer("/picks", PICKS);
    expect(endgame()?.dataset["form"]).toBe("loading");
    await welcome("completed");
    await still();
    expect(letters()).toEqual(["H", "I"]);
  });

  it("waits for the welcome where anybody is not said", async () => {
    await open();
    const [ada, grace] = NAMED.members;
    await answer("", {
      ...NAMED,
      members: [ada, { ...grace, color: undefined }],
    });
    await answer("/keystrokes", LOG);
    await answer("/picks", PICKS);
    expect(letters().join("")).toBe("");
    await welcome("completed");
    await still();
    expect(coloured()).toEqual([true, true]);
  });
});

describe("a finish seen live", () => {
  it("INV-3: has its whole ceremony, in a room whose first answer said it was being solved", async () => {
    await open();
    await answer("", ONGOING);
    await welcome("ongoing", ["H", null]);
    await finish();
    expect(ceremony()).toBe(true);
    // The solve's own letters stand while the endgame's answers are on their way.
    expect(host.querySelector(".er-handover-grid")?.textContent).toContain("H");
  });

  it("INV-3: has it where the welcome corrects an answer that said the game was over", async () => {
    await open();
    await answer("", DONE);
    await welcome("ongoing", ["H", null]);
    expect(endgame()).toBeNull();
    expect(host.querySelector(".keys")).not.toBeNull();
    expect(solveChrome()).not.toEqual([]);
    await finish();
    expect(ceremony()).toBe(true);
  });
});

describe("a room nobody has spoken for", () => {
  it("before any answer is the board alone", async () => {
    await open();
    expect(solveChrome()).toEqual([]);
  });

  it("stays the board alone where the server does not say, until the welcome", async () => {
    await open();
    await answer("", VIEW);
    expect(host.querySelector("[data-testid=grid]")).not.toBeNull();
    expect(solveChrome()).toEqual([]);
    expect(clock()).toBeNull();
    await welcome("ongoing", ["H", null]);
    expect(solveChrome()).not.toEqual([]);
    expect(clock()).not.toBeNull();
  });
});

describe("a room a list has spoken for", () => {
  it("one being solved has its clues' places from the first frame, and all of them with the answer", async () => {
    noteOngoing("g1");
    await open();
    expect(solveChrome()).not.toEqual([]);
    await answer("", ONGOING);
    expect(host.querySelector(".keys")).not.toBeNull();
    expect(host.textContent).toContain("Greeting");
    expect(clock()).toBe("0:00");
  });

  it("a finished one has the finished page's frame from the first", async () => {
    noteEnding("g1", { completedAt: AT, abandonedAt: null });
    await open();
    expect(solveChrome()).toEqual([]);
    expect(host.querySelector("[data-place=story]")).not.toBeNull();
  });
});

describe("a room opened on a clue somebody asked about (ASKING A18)", () => {
  const HEADED = { number: 1, direction: "across", wasFilled: false } as const;

  it("A18: counts as being solved from the first frame, and where the server does not say", async () => {
    await open(HEADED);
    expect(solveChrome()).not.toEqual([]);
    await answer("", VIEW);
    expect(host.querySelector(".keys")).not.toBeNull();
    expect(solveChrome()).not.toEqual([]);
  });

  it("A18: but one that is known to be over opens finished", async () => {
    noteEnding("g1", { completedAt: AT, abandonedAt: null });
    await open(HEADED);
    expect(solveChrome()).toEqual([]);
  });
});

describe("a finish seen live, in a room whose puzzle may end with something (PROTOCOL.md section 12)", () => {
  const land = async () => {
    holds = ["/ending"];
    await open();
    await answer("", ONGOING);
    await welcome("ongoing", ["H", null]);
    // Nobody asks before the last letter: there is nothing to be told (INV-6).
    expect(asked).not.toContain("/ending");
    await finish();
    await answer("/keystrokes", LOG);
    await answer("/picks", PICKS);
    await still();
  };

  it("waits to be told, with the solve as it stood, and goes on when there is none", async () => {
    await land();
    expect(asked.filter((leaf) => leaf === "/ending")).toHaveLength(1);
    expect(endgame()?.dataset["handover"]).toBe("solve");
    await answer("/ending", { error: "ENDING_NOT_FOUND" }, 404);
    await still();
    expect(endgame()?.dataset["handover"]).not.toBe("solve");
    expect(host.querySelector(".ending")).toBeNull();
  });

  it("waits a second and a half at most", async () => {
    await land();
    await act(() => new Promise<void>((done) => setTimeout(done, 1600)));
    expect(endgame()?.dataset["handover"]).not.toBe("solve");
  });

  it("a room opened afterwards asks as well, and does not wait", async () => {
    holds = ["/ending"];
    await open();
    await answer("", DONE);
    await answer("/keystrokes", LOG);
    await answer("/picks", PICKS);
    await welcome("completed");
    expect(asked).toContain("/ending");
    expect(letters()).toEqual(["H", "I"]);
    expect(ceremony()).toBe(false);
  });
});

describe("the sound of a finish", () => {
  beforeEach(() => {
    speaker.playPiece.mockClear();
    act(() => keepFinishSound(true));
  });
  afterEach(() => act(() => keepFinishSound(false)));
  const solve = async () => {
    await open();
    await answer("", ONGOING);
    await welcome("ongoing", ["H", null]);
  };
  const told = async () => {
    await answer("/keystrokes", LOG);
    await answer("/picks", PICKS);
    await still();
  };

  it("waits for the finish to draw, and is heard once", async () => {
    await solve();
    await finish();
    await still();
    expect(endgame()?.dataset["handover"]).toBe("solve");
    expect(speaker.playPiece).not.toHaveBeenCalled();
    await told();
    expect(endgame()?.dataset["handover"]).not.toBe("solve");
    expect(speaker.playPiece).toHaveBeenCalledTimes(1);
    // The socket drops and comes back to the same finished room.
    await welcome("completed");
    await still();
    expect(speaker.playPiece).toHaveBeenCalledTimes(1);
  });

  it("is not for a room opened finished, nor for one that a reconnect finds finished", async () => {
    await open();
    await answer("", DONE);
    await welcome("completed");
    await told();
    expect(endgame()).not.toBeNull();
    expect(speaker.playPiece).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    root = createRoot(host);
    forgetEndings();
    await solve();
    await welcome("completed");
    await told();
    expect(endgame()).not.toBeNull();
    expect(speaker.playPiece).not.toHaveBeenCalled();
  });

  it("is not for a puzzle that is given up", async () => {
    await solve();
    await say({ type: "gameAbandoned", seq: 3, at: AT, by: "u1" });
    await still();
    expect(speaker.playPiece).not.toHaveBeenCalled();
  });

  it("is the TV's where one shows the room (PROTOCOL.md section 1, board.screens)", async () => {
    await solve();
    await say({ type: "screens", count: 1 });
    await finish();
    await told();
    expect(endgame()?.dataset["handover"]).not.toBe("solve");
    expect(speaker.playPiece).not.toHaveBeenCalled();
  });
});
