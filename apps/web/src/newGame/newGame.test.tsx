// @vitest-environment happy-dom
// New game, against canned answers: what is chosen before anybody chooses, every way in, everything a
// person can change, the ways to add a puzzle, and what each refusal says while the page stays as it was.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "@/components/ui/sonner";
import { CrewsDeskProvider } from "../crews/desk";
import { crew, person, show, stubApi } from "../crews/crews.test-util";
import type { Answers, Screen } from "../crews/crews.test-util";
import { createMockIdentity } from "../identity";
import type { Identity } from "../identity";
import { draftOf, dropDraft } from "../slop/draft";
import { CreateGame } from "../ui/CreateGame";
import type { GameSummary, PuzzleSummary } from "../ui/homeData";

vi.mock("@/components/ui/sonner", async (real) => ({
  ...(await real<object>()),
  toast: vi.fn(),
}));

const puzzle = (
  n: number,
  title: string | null,
  over: Partial<PuzzleSummary> = {},
): PuzzleSummary => ({
  puzzleId: `p${n}`,
  createdAt: new Date(Date.UTC(2026, 11, 20) - n * 60_000).toISOString(),
  rows: 1,
  cols: 3,
  features: null,
  title,
  author: null,
  mask: ["..#"],
  ...over,
});
const LIBRARY = [
  puzzle(1, "Second Breakfast"),
  puzzle(2, "Slow Burn", { author: "Nell Okafor" }),
  puzzle(3, "Low Tide", { rows: 21, cols: 21 }),
];
const roomOn = (
  puzzleId: string,
  over: Partial<GameSummary> = {},
): GameSummary =>
  ({
    gameId: `g-${puzzleId}`,
    createdAt: "2026-12-20T12:00:00.000Z",
    completedAt: null,
    abandonedAt: null,
    puzzle: { puzzleId },
    ...over,
  }) as unknown as GameSummary;
/** A finished room with Maya, who is reading, Theo, and a guest who watched. */
const AFTER = roomOn("theirs", {
  gameId: "g0",
  completedAt: "2026-12-20T12:30:00.000Z",
  members: [
    { userId: "maya", name: "Maya", avatarUrl: null, role: "host" },
    { userId: "theo", name: "Theo", avatarUrl: null, role: "solver" },
    { userId: "guest", name: "Guest", avatarUrl: null, role: "spectator" },
  ],
});
/** The API's list, a page at a time. */
const pages =
  (all: readonly PuzzleSummary[]): Answers[string] =>
  (_, asked) => {
    const before = asked.get("before");
    return {
      json: {
        puzzles: all
          .filter((one) => before === null || one.createdAt < before)
          .slice(0, Number(asked.get("limit") ?? 50)),
      },
    };
  };

const mayaWith = (features: readonly ("crews" | "slop")[]): Identity =>
  createMockIdentity({
    features,
    initialSession: {
      userId: "maya",
      displayName: "Maya",
      isAnonymous: false,
      avatarUrl: null,
      ...(features.length > 0 && { features }),
    },
  });

const navigate = vi.fn();
let screen: Screen | null = null;
let width = 1100;
beforeEach(() => {
  width = 1100;
  navigate.mockClear();
  // The page lays itself out by its own width, which nothing here has.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
    () => width,
  );
});
afterEach(async () => {
  await screen?.close();
  screen = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface Way {
  crewId?: string;
  afterGameId?: string;
  puzzleId?: string;
}
async function open(
  way: Way = {},
  answers: Answers = {},
  {
    identity = mayaWith(["crews"]),
    games = [],
    apart = false,
  }: { identity?: Identity; games?: GameSummary[]; apart?: boolean } = {},
): Promise<{ page: Screen; calls: readonly string[]; sent: unknown[] }> {
  const sent: unknown[] = [];
  const { calls } = stubApi({
    "GET /crews": { json: { crews: [crew()] } },
    "GET /puzzles": pages(LIBRARY),
    "POST /games": (body) => {
      sent.push(body);
      return { status: 201, json: { gameId: "g9", inviteCode: "ABCD2345" } };
    },
    ...answers,
  });
  screen = await show(
    <SidebarProvider>
      <TooltipProvider>
        <CrewsDeskProvider
          identity={identity}
          apiBase="https://api.test"
          bearer={{
            getToken: () => Promise.resolve("t"),
            refresh: () => Promise.resolve(null),
          }}
          epoch="1"
        >
          <CreateGame
            config={{
              supabaseUrl: "",
              supabasePublishableKey: "",
              apiBase: "https://api.test",
              guestsEnabled: false,
            }}
            identity={identity}
            navigate={navigate}
            params={new URLSearchParams()}
            inShell={!apart}
            games={{ phase: "ready", data: games }}
            {...way}
          />
        </CrewsDeskProvider>
      </TooltipProvider>
    </SidebarProvider>,
  );
  return { page: screen, calls, sent };
}

const heading = (): string => document.querySelector("h1")?.textContent ?? "";
const checked = (name: "every-puzzle" | "with"): string => {
  const one = document.querySelector<HTMLInputElement>(
    `input[name="${name}"]:checked`,
  );
  return (
    one?.getAttribute("aria-label") ?? one?.closest("label")?.textContent ?? ""
  );
};
const radio = (name: "with" | "every-puzzle", says: string) =>
  [
    ...document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`),
  ].find((one) =>
    (
      one.getAttribute("aria-label") ??
      one.closest("label")?.textContent ??
      ""
    ).startsWith(says),
  )!;
/** What a hand does: a press on the puzzle in the list, and not a step onto it with the arrows. */
const pick = async (says: string): Promise<void> => {
  if (document.querySelector('input[name="every-puzzle"]') === null)
    await screen!.press("Change puzzle");
  await act(async () =>
    radio("every-puzzle", says).dispatchEvent(
      new MouseEvent("click", { bubbles: true, detail: 1 }),
    ),
  );
  await screen!.settle();
};
/** Opens New puzzle, and answers what it offers. */
const newPuzzle = async (): Promise<string[]> => {
  await act(async () => {
    screen!
      .find("New puzzle")!
      .dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
      );
  });
  await screen!.settle();
  return [...document.querySelectorAll("[role=menuitem]")].map(
    (one) => one.textContent ?? "",
  );
};
const fromMenu = async (says: string): Promise<void> => {
  await newPuzzle();
  await screen!.press(
    [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
      (one) => one.textContent === says,
    )!,
  );
};
/** The pattern on the board, as many shapes as it has. */
const onTheBoard = (): string =>
  document.querySelector(".ng-board-puzzle")?.outerHTML ?? "";
const alert = (): string =>
  document.querySelector("[role=alert]")?.textContent ?? "";
const type = async (
  field: HTMLInputElement | HTMLTextAreaElement,
  words: string,
): Promise<void> => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(field) as object,
      "value",
    )!.set!.call(field, words);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const press = async (on: Element, key: string): Promise<boolean> => {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  await act(async () => on.dispatchEvent(event));
  await screen!.settle();
  return event.defaultPrevented;
};
const field = (label: string): HTMLInputElement =>
  (document.querySelector(`[aria-label="${label}"]`) ??
    document.getElementById(
      [...document.querySelectorAll("label")].find((one) =>
        one.textContent?.startsWith(label),
      )!.htmlFor,
    )) as HTMLInputElement;
const file = (text: string, name = "monday.json"): File =>
  new File([text], name, { type: "application/json" });
/** The file picker's answer. */
const chooseFile = async (...some: File[]): Promise<void> => {
  const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
  Object.defineProperty(input, "files", { value: some, configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await screen!.settle();
};
const drag = async (
  kind: "dragover" | "drop",
  files: readonly unknown[],
  types = ["Files"],
): Promise<boolean> => {
  const event = new Event(kind, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { types, files } });
  await act(async () => document.body.dispatchEvent(event));
  await screen!.settle();
  return event.defaultPrevented;
};
/** A library a posted puzzle joins, and the answer to the post. */
const adds = (
  title: string,
  before: readonly PuzzleSummary[] = [],
): Answers => {
  let all = before;
  return {
    "GET /puzzles": () => ({ json: { puzzles: all } }),
    "POST /puzzles": () => {
      all = [puzzle(0, title), ...before];
      return { status: 201, json: { puzzleId: "p0", puzzle: {} } };
    },
  };
};

describe("before anybody chooses", () => {
  it("the newest puzzle nobody has started is chosen, for anyone with the link, and one press starts", async () => {
    const { page, sent } = await open({}, {}, { games: [roomOn("p1")] });
    expect(heading()).toBe("Slow Burn");
    expect(page.text()).toContain("3 × 1 · Nell Okafor");
    expect(checked("with")).toContain("Anyone with the link");
    await page.press("Start game");
    expect(sent).toEqual([{ puzzleId: "p2" }]);
    expect(navigate).toHaveBeenCalledWith("/game/g9?code=ABCD2345");
  });

  it("a puzzle started already says so, and can be started again", async () => {
    const { page } = await open(
      {},
      {},
      { games: LIBRARY.map((one) => roomOn(one.puzzleId)) },
    );
    expect(heading()).toBe("Second Breakfast");
    expect(page.text()).toContain("3 × 1 · In progress");
  });

  it("says once that the puzzles are on their way, and nothing can be started yet", async () => {
    const opening = open();
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    const { page } = await opening;
    const busy = document.querySelectorAll("[aria-busy=true]");
    expect([...busy].map((one) => one.getAttribute("aria-label"))).toEqual([
      Copy.puzzles.loading,
    ]);
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect((page.find("Start game") as HTMLButtonElement).disabled).toBe(true);
  });

  it("puzzles that do not come can be asked for again", async () => {
    let up = false;
    const { page } = await open(
      {},
      {
        "GET /puzzles": () =>
          up ? { json: { puzzles: LIBRARY } } : { status: 500, json: {} },
      },
    );
    expect(page.text()).toContain(Copy.puzzles.loadFailed);
    up = true;
    await page.press(Copy.puzzles.retry);
    expect(heading()).toBe("Second Breakfast");
  });
});

describe("the ways in", () => {
  it("a crew: the crew is chosen, with a place at the board for each person", async () => {
    const { page, sent } = await open({ crewId: "c1" });
    expect(checked("with")).toContain("Sunday crew");
    const seats = [...document.querySelectorAll(".ng-seat")];
    expect(seats.map((seat) => seat.textContent)).toEqual([
      "MYou",
      "TTheo",
      "PPriya",
    ]);
    await page.press("Start game");
    expect(sent).toEqual([{ puzzleId: "p1", crewId: "c1" }]);
  });

  it("a crew further down the list than is shown is listed all the same", async () => {
    const crews = Array.from({ length: 12 }, (_, i) =>
      crew({ crewId: `c${i}`, name: `Crew ${i}` }),
    );
    const { page } = await open(
      { crewId: "c9" },
      { "GET /crews": { json: { crews } } },
    );
    expect(checked("with")).toContain("Crew 9");
    expect(page.text()).not.toContain("Crew 7");
    await page.press("Show all 12 crews");
    expect(page.text()).toContain("Crew 7");
    expect(page.find("Show all 12 crews")).toBeUndefined();
  });

  it("a finish: everyone from the last puzzle is chosen, and one press makes the crew and starts", async () => {
    const made: unknown[] = [];
    const { page, sent } = await open(
      { afterGameId: "g0" },
      {
        "GET /crews": { json: { crews: [] } },
        "POST /crews": (body) => {
          made.push(body);
          const it = crew({ crewId: "made" });
          return {
            status: 201,
            json: { crew: it, puzzleIn: { ...it, canRemovePuzzle: true } },
          };
        },
      },
      { games: [AFTER] },
    );
    expect(checked("with")).toContain("Everyone from the last puzzle");
    // Whoever watched is not asked.
    expect(document.querySelectorAll(".ng-seat")).toHaveLength(2);
    await page.press("Start game");
    expect(made).toEqual([{ fromGameId: "g0", people: ["theo"] }]);
    expect(sent).toEqual([{ puzzleId: "p1", crewId: "made" }]);
    // The puzzle they solved is the new crew's, and that is said.
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("is in Sunday crew.") as string,
      }),
    );
  });

  it("a finish with nearly a crew: the crew is chosen, over everyone from the last puzzle", async () => {
    const duo = crew({ people: [person("maya"), person("theo")] });
    for (const [near, everyone] of [
      [crew(), true],
      // Exactly these people: everyone from the last puzzle would be the same choice twice.
      [duo, false],
    ] as const) {
      const { page } = await open(
        { afterGameId: "g0" },
        { "GET /crews": { json: { crews: [near] } } },
        { games: [AFTER] },
      );
      expect(checked("with")).toContain("Sunday crew");
      expect(page.text().includes("Everyone from the last puzzle")).toBe(
        everyone,
      );
      await page.close();
      screen = null;
    }
  });

  it("a cover: the puzzle is chosen, however far down a long library", async () => {
    const all = Array.from({ length: 240 }, (_, n) => puzzle(n, `No. ${n}`));
    const { page, sent, calls } = await open(
      { puzzleId: "p217" },
      { "GET /puzzles": pages(all) },
    );
    expect(heading()).toBe("No. 217");
    expect(calls.filter((call) => call === "GET /puzzles")).toHaveLength(3);
    await page.press("Start game");
    expect(sent).toEqual([{ puzzleId: "p217" }]);
  });

  it("a puzzle that is not theirs: says so, and offers their own", async () => {
    const { page } = await open({ puzzleId: "somebody-elses" });
    expect(page.text()).toContain(Copy.create.missing);
    expect(heading()).toBe("Second Breakfast");
    await pick("Slow Burn");
    expect(page.text()).not.toContain(Copy.create.missing);
  });

  it("a crew they are not in: says so, and starts for nobody they did not choose", async () => {
    const { page, sent } = await open({ crewId: "gone" });
    expect(page.text()).toContain(Copy.crews.newGame.missing);
    expect(checked("with")).toContain("Anyone with the link");
    await page.press("Start game");
    expect(sent).toEqual([{ puzzleId: "p1" }]);
  });

  it("a guest, and someone signed out, see the way to an account and no puzzles", async () => {
    const guest = createMockIdentity({
      initialSession: {
        userId: "g",
        displayName: "Guest",
        isAnonymous: true,
        avatarUrl: null,
      },
    });
    for (const [identity, says] of [
      [guest, Copy.create.gate.guest],
      [
        createMockIdentity({ initialSession: null }),
        Copy.create.gate.signedOut,
      ],
    ] as const) {
      const { page, calls } = await open({}, {}, { identity, apart: true });
      expect(page.text()).toContain(says);
      expect(page.find("Start game")).toBeUndefined();
      expect(calls).not.toContain("GET /puzzles");
      await page.close();
      screen = null;
    }
  });
});

describe("changing your mind", () => {
  it("another puzzle, another crew and a name for the room, and return starts", async () => {
    const { page, sent } = await open({}, {});
    await pick("Low Tide");
    expect(heading()).toBe("Low Tide");
    await page.press(radio("with", "Sunday crew"));
    const name = field("Room name");
    expect(name.placeholder).toBe("Low Tide");
    expect(name.maxLength).toBe(80);
    await type(name, "  Quarter final ");
    const form = document.querySelector("form")!;
    expect(name.form).toBe(form);
    await act(async () => form.requestSubmit());
    await page.settle();
    expect(sent).toEqual([
      { puzzleId: "p3", crewId: "c1", name: "Quarter final" },
    ]);
  });

  it("pressed twice, starts once", async () => {
    const { sent } = await open();
    const start = screen!.find("Start game")!;
    await act(async () => {
      start.click();
      start.click();
    });
    await screen!.settle();
    expect(sent).toHaveLength(1);
  });

  it("each refusal is said over the button, with every choice kept, and can be tried again", async () => {
    const said: [number, object, string][] = [
      [429, { error: "RATE_LIMITED" }, Copy.crews.newGame.tooMany],
      [404, { error: "CREW_NOT_FOUND" }, Copy.crews.page.missing.title],
      [404, { error: "PUZZLE_NOT_FOUND" }, Copy.create.error.puzzleNotFound],
      [401, { error: "UNAUTHORIZED" }, Copy.create.error.unauthorized],
      [400, { error: "VALIDATION" }, Copy.create.error.unknown],
      [500, { error: "INTERNAL" }, Copy.common.errors.network],
    ];
    // A 401 is asked again once with a fresh token, so the answer changes with the press.
    let answer: (typeof said)[number] | undefined;
    const { page } = await open(
      { crewId: "c1" },
      {
        "POST /games": () => {
          return answer === undefined
            ? { status: 201, json: { gameId: "g9", inviteCode: "ABCD2345" } }
            : { status: answer[0], json: answer[1] };
        },
      },
    );
    await pick("Slow Burn");
    for (answer of said) {
      const [, , sentence] = answer;
      await page.press("Start game");
      expect(alert()).toBe(sentence);
      expect(heading()).toBe("Slow Burn");
      expect(checked("with")).toContain("Sunday crew");
    }
    expect(navigate).not.toHaveBeenCalled();
    answer = undefined;
    await page.press("Start game");
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("a crew made for a game that then did not start is who the next press is for", async () => {
    let up = false;
    const made = vi.fn();
    const { page, sent } = await open(
      { afterGameId: "g0" },
      {
        // Read again, the list does not have the crew yet.
        "GET /crews": { json: { crews: [] } },
        "POST /crews": () => {
          made();
          return {
            status: 201,
            json: { crew: crew({ crewId: "made", name: null }) },
          };
        },
        "POST /games": (body) => {
          sent.push(body);
          return up
            ? { status: 201, json: { gameId: "g9", inviteCode: "ABCD2345" } }
            : { status: 500, json: {} };
        },
      },
      { games: [AFTER] },
    );
    await page.press("Start game");
    expect(alert()).toBe(Copy.common.errors.network);
    expect(checked("with")).toContain("Theo and Priya");
    up = true;
    await page.press("Start game");
    expect(made).toHaveBeenCalledOnce();
    expect(sent).toEqual([
      { puzzleId: "p1", crewId: "made" },
      { puzzleId: "p1", crewId: "made" },
    ]);
  });

  it("somebody made a crew of the same people first: says to answer the invitation", async () => {
    const { page, sent } = await open(
      { afterGameId: "g0" },
      {
        "GET /crews": { json: { crews: [] } },
        "POST /crews": {
          status: 409,
          json: { error: "CREW_KEPT", message: "", crewId: "c1" },
        },
      },
      { games: [AFTER] },
    );
    await page.press("Start game");
    expect(alert()).toBe(Copy.crews.newGame.keptFirst);
    expect(sent).toEqual([]);
  });
});

describe("Change puzzle", () => {
  it("lists every puzzle in groups, and a press on one chooses the puzzle and closes", async () => {
    const { page } = await open(
      {},
      {},
      {
        games: [
          roomOn("p2"),
          roomOn("p3", { completedAt: "2026-12-20T12:30:00.000Z" }),
        ],
      },
    );
    await page.press("Change puzzle");
    const groups = [...document.querySelectorAll(".ng-list h3")].map(
      (one) => one.textContent,
    );
    expect(groups).toEqual(["Not started 1", "In progress 1", "Solved 1"]);
    expect(checked("every-puzzle")).toContain("Second Breakfast");
    // The board stays beside the list, and the game can be started from there.
    expect(document.querySelector(".ng-board")).not.toBeNull();
    expect(page.find("Start game")).toBeDefined();
    await pick("Low Tide");
    expect(heading()).toBe("Low Tide");
    expect(page.find("Close puzzles")).toBeUndefined();
    expect(document.activeElement?.textContent).toBe("Change puzzle");
  });

  it("the board shows the puzzle under the pointer, and the chosen one again when the pointer leaves", async () => {
    const { page, sent } = await open(
      {},
      {
        "GET /puzzles": pages([
          puzzle(1, "Second Breakfast"),
          puzzle(2, "Slow Burn", { mask: ["#.#"] }),
        ]),
      },
    );
    await page.press("Change puzzle");
    const chosen = onTheBoard();
    const over = async (kind: string, on: Element): Promise<void> => {
      await act(async () =>
        on.dispatchEvent(
          new PointerEvent(kind, { bubbles: true, pointerType: "mouse" }),
        ),
      );
    };
    const line = radio("every-puzzle", "Slow Burn").closest("label")!;
    await over("pointerover", line);
    expect(onTheBoard()).not.toBe(chosen);
    await over("pointerout", line);
    expect(onTheBoard()).toBe(chosen);
    await page.press("Start game");
    expect(sent).toEqual([{ puzzleId: "p1" }]);
  });

  it("the arrows look without closing, and return takes the puzzle and starts nothing", async () => {
    const { page, sent } = await open();
    await page.press("Change puzzle");
    await page.press(radio("every-puzzle", "Slow Burn"));
    expect(page.find("Close puzzles")).toBeDefined();
    expect(await press(radio("every-puzzle", "Slow Burn"), "Enter")).toBe(true);
    expect(page.find("Close puzzles")).toBeUndefined();
    expect(heading()).toBe("Slow Burn");
    expect(sent).toEqual([]);
  });

  it("Escape after looking puts back the puzzle that was chosen", async () => {
    const { page } = await open();
    await page.press("Change puzzle");
    await page.press(radio("every-puzzle", "Low Tide"));
    await press(radio("every-puzzle", "Low Tide"), "Escape");
    expect(page.find("Close puzzles")).toBeUndefined();
    expect(heading()).toBe("Second Breakfast");
  });

  it("search finds a puzzle past the first hundred, and return takes the first one found", async () => {
    const all = Array.from({ length: 240 }, (_, n) => puzzle(n, `No. ${n}`));
    const { page, sent } = await open({}, { "GET /puzzles": pages(all) });
    await page.press("Change puzzle");
    // Drawn a screenful at a time, however many there are, and counted whole.
    expect(
      document.querySelectorAll('input[name="every-puzzle"]').length,
    ).toBeLessThan(100);
    expect(document.querySelector(".ng-list h3")?.textContent).toBe(
      "Not started 240",
    );
    const search = field("Search puzzles");
    await type(search, "no. 231");
    expect(
      document.querySelectorAll('input[name="every-puzzle"]'),
    ).toHaveLength(1);
    expect(await press(search, "Enter")).toBe(true);
    expect(heading()).toBe("No. 231");
    expect(page.find("Close puzzles")).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it("nothing found: says what was looked for, and clears; Escape clears first and then closes", async () => {
    const { page } = await open();
    await page.press("Change puzzle");
    const search = field("Search puzzles");
    await type(search, "zzz");
    expect(page.text()).toContain("No puzzle matches “zzz”.");
    expect(page.text()).not.toContain("Make a puzzle");
    await page.press("Clear search");
    expect(page.text()).not.toContain("No puzzle matches");
    await type(search, "slow");
    await press(search, "Escape");
    expect(search.value).toBe("");
    expect(page.find("Close puzzles")).toBeDefined();
    await press(search, "Escape");
    expect(page.find("Close puzzles")).toBeUndefined();
    expect(heading()).toBe("Second Breakfast");
  });

  it("nothing found, with Slop: the words looked for are what a new puzzle is about", async () => {
    dropDraft();
    const { page } = await open(
      { crewId: "c1" },
      {},
      { identity: mayaWith(["crews", "slop"]) },
    );
    await page.press("Change puzzle");
    await type(field("Search puzzles"), " volcano ");
    await page.press("Make a puzzle about “volcano”");
    expect(navigate).toHaveBeenCalledWith("/slop?crew=c1");
    // INV-S11: the words go in this page's memory, and never in an address.
    expect(draftOf("maya").words).toBe("volcano");
    dropDraft();
  });

  it("somebody with one puzzle has nothing to change to", async () => {
    const { page } = await open({}, { "GET /puzzles": pages([LIBRARY[0]!]) });
    expect(heading()).toBe("Second Breakfast");
    expect(page.find("Change puzzle")).toBeUndefined();
    expect(page.find("New puzzle")).toBeDefined();
  });

  it("a library that stops part of the way says so, and goes on when asked", async () => {
    const all = Array.from({ length: 140 }, (_, n) => puzzle(n, `No. ${n}`));
    const read = pages(all) as Extract<
      Answers[string],
      (...a: never) => unknown
    >;
    let up = false;
    const { page } = await open(
      {},
      {
        "GET /puzzles": (body, asked) =>
          asked.has("before") && !up
            ? { status: 500, json: {} }
            : read(body, asked),
      },
    );
    expect(heading()).toBe("No. 0");
    await page.press("Change puzzle");
    await type(field("Search puzzles"), "no. 120");
    // Not found yet is not the same as not there.
    expect(page.text()).not.toContain("No puzzle matches");
    expect(page.text()).toContain(Copy.create.restFailed);
    up = true;
    await page.press(Copy.puzzles.retry);
    expect(radio("every-puzzle", "No. 120")).toBeDefined();
  });
});

describe("adding a puzzle", () => {
  it("is the page for someone who has none, and the puzzle added is ready to start", async () => {
    const { page, sent } = await open({}, adds("Field Work"));
    expect(heading()).toBe("Add your first puzzle");
    expect(page.find("Start game")).toBeUndefined();
    expect(page.find("Change puzzle")).toBeUndefined();
    expect(page.find("New puzzle")).toBeUndefined();
    await chooseFile(file("{}"));
    expect(heading()).toBe("Field Work");
    expect(document.activeElement?.textContent).toBe("Start game");
    await page.press("Start game");
    expect(sent).toEqual([{ puzzleId: "p0" }]);
  });

  it("a file dropped anywhere is added and chosen, and nothing else on the page changes", async () => {
    const { page } = await open({ crewId: "c1" }, adds("Field Work", LIBRARY));
    await type(field("Room name"), "Quarter final");
    expect(await drag("dragover", [])).toBe(true);
    expect(page.text()).toContain(Copy.create.add.dropping);
    expect(await drag("drop", [file("{}")])).toBe(true);
    expect(page.text()).not.toContain(Copy.create.add.dropping);
    expect(heading()).toBe("Field Work");
    expect(checked("with")).toContain("Sunday crew");
    expect(field("Room name").value).toBe("Quarter final");
    // Words dragged across the page are not a puzzle.
    expect(await drag("dragover", [], ["text/plain"])).toBe(false);
  });

  it("a puzzle they have already is chosen, wherever it is in the library", async () => {
    await open(
      {},
      {
        "POST /puzzles": {
          status: 200,
          json: { puzzleId: "p3", puzzle: {}, duplicate: true },
        },
      },
    );
    await drag("drop", [file("{}")]);
    expect(heading()).toBe("Low Tide");
  });

  it("says each refusal the API can give, with the file's name, and keeps the page as it was", async () => {
    const { error, file: of } = Copy.create;
    const said: [number, string, string, object?][] = [
      [400, "VALIDATION", of.notAPuzzle],
      [413, "FILE_TOO_BIG", of.tooBig],
      [400, "FILE_DAMAGED", of.damaged],
      [400, "FILE_DAMAGED", of.damaged, { clues: 0 }],
      [400, "FILE_DAMAGED", of.cutShort({ count: 31 }), { clues: 31 }],
      [422, "PUZZLE_LOCKED", of.locked],
      [422, "BARRED_GRID", of.barred],
      [422, "CLUES_MISMATCH", of.clues],
      [
        422,
        "NOT_A_CROSSWORD",
        "The file is a sudoku. Crossy plays crosswords.",
        { kind: "sudoku" },
      ],
      [
        422,
        "NOT_A_CROSSWORD",
        of.otherKind({ kind: "other" }),
        { kind: "a kind from a newer server" },
      ],
      [422, "UNSOLVABLE_CELL", error.unsolvableSquare],
      [422, "REBUS_TOO_LONG", error.rebusTooLong({ max: 10 })],
      [422, "OVERSIZE_GRID", error.oversizeGrid({ size: 25 })],
      [422, "AMBIGUOUS_SOLUTION", error.ambiguousSolution],
      [422, "DEGENERATE_GRID", error.degenerateGrid],
      [422, "DIAGRAMLESS", error.diagramless],
      [422, "SOLUTION_MISSING", of.noAnswers],
      [400, "UNKNOWN_FORMAT", of.notAPuzzle],
      [403, "FULL_ACCOUNT_REQUIRED", error.fullAccountRequired],
      [401, "UNAUTHORIZED", Copy.common.errors.unauthorized],
      [500, "INTERNAL", error.notAdded],
      [418, "SOMETHING_NEW", error.notAdded],
    ];
    let answer = said[0]!;
    const { page } = await open(
      {},
      {
        "POST /puzzles": () => {
          const [status, code, , facts] = answer;
          return {
            status,
            json: { error: code, message: "secret", ...facts },
          };
        },
      },
    );
    await pick("Slow Burn");
    for (answer of said) {
      const [, , why] = answer;
      await drag("drop", [file("{}")]);
      expect(alert()).toBe(`monday.json${why}`);
      expect(heading()).toBe("Slow Burn");
    }
    expect(page.text()).not.toContain("secret");
    // Choosing something else moves on.
    await pick("Low Tide");
    expect(alert()).toBe("");
  });

  it("a file that cannot be read, and no network, are said the same way", async () => {
    const { page } = await open();
    await drag("drop", [
      {
        name: "folder",
        size: 96,
        arrayBuffer: () => Promise.reject(new Error("a folder")),
      },
    ]);
    expect(alert()).toContain(Copy.create.error.fileRead);
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    await drag("drop", [file("{}")]);
    expect(alert()).toContain(Copy.common.errors.network);
    expect(page.find("Start game")).toBeDefined();
  });

  it("several files at once: a bad one stops none of the others, and each line names its file and what is wrong", async () => {
    let all: PuzzleSummary[] = [...LIBRARY];
    const { page } = await open(
      {},
      {
        "GET /puzzles": () => ({ json: { puzzles: all } }),
        "POST /puzzles": (body) => {
          const { format, document } = body as {
            format: string;
            document: string;
          };
          const text = format === "puz" ? atob(document) : document;
          if (text.includes("locked"))
            return { status: 422, json: { error: "PUZZLE_LOCKED" } };
          const title = text.includes("first") ? "First In" : "Four Seasons";
          const one = puzzle(title === "First In" ? 0 : -1, title);
          all = [one, ...all];
          return {
            status: 201,
            json: {
              puzzleId: one.puzzleId,
              puzzle: {},
              ...(title === "Four Seasons" && {
                leftOut: ["shades", "from a newer server"],
              }),
            },
          };
        },
      },
    );
    const puz = (text: string, name: string) =>
      new File([`..ACROSS&DOWN\u0000${text}`], name);
    await drag("drop", [
      puz("locked", "saturday.puz"),
      puz("first", "first.puz"),
      new File(["%PDF-1.7"], "Scan.PDF"),
      new File(['{"version":"http://ipuz.org/v2"}'], "seasons.ipuz"),
      new File([new Uint8Array(1_100_000)], "holiday.puz"),
    ]);
    // The first that was added is on the board, and both are in the library.
    expect(heading()).toBe("First In");
    const { file: of, left, add } = Copy.create;
    const lines = [...document.querySelectorAll(".ng-news li")].map((one) =>
      [...one.querySelectorAll("p")].map((p) => p.textContent),
    );
    expect(lines).toEqual([
      ["saturday.puz", of.locked],
      ["Scan.PDF", of.otherFormat({ kind: ".pdf" })],
      ["holiday.puz", of.tooBig],
      [
        "seasons.ipuz",
        add.without({ things: `${left.shades} and ${left.other}` }),
      ],
    ]);
    expect(alert()).toContain("2 puzzles added · 3 files not added");
    await page.press(add.closeFiles);
    expect(alert()).toBe("");
    await pick("Four Seasons");
    expect(heading()).toBe("Four Seasons");
  });

  it("says which of several files is being added", async () => {
    const { page } = await open();
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    await chooseFile(file("{}"), file("{}", "tuesday.json"));
    expect(page.text()).toContain("Adding puzzle 1 of 2…");
  });

  it("the picker takes both kinds of puzzle file and JSON, and several files", async () => {
    await open();
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    expect(input.multiple).toBe(true);
    expect(input.accept).toContain(".puz,.ipuz,.json");
  });

  it("pasted: a refusal keeps the text, and typing again takes the refusal away", async () => {
    const { page } = await open(
      {},
      {
        ...adds("Field Work", LIBRARY),
      },
    );
    await fromMenu("Paste puzzle JSON");
    const text = field("Paste a puzzle") as unknown as HTMLTextAreaElement;
    const add = () => page.find("Add pasted puzzle") as HTMLButtonElement;
    expect(add().disabled).toBe(true);
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json({ error: "VALIDATION" }, { status: 400 })),
    );
    await type(text, "not a puzzle");
    await page.press("Add pasted puzzle");
    expect(alert()).toBe(Copy.create.error.invalidPuzzle);
    expect(text.value).toBe("not a puzzle");
    await type(text, "{}");
    expect(alert()).toBe("");
    stubApi(adds("Field Work", LIBRARY));
    await page.press("Add pasted puzzle");
    expect(heading()).toBe("Field Work");
    expect(page.find("Add pasted puzzle")).toBeUndefined();
    expect(document.activeElement?.textContent).toBe("Start game");
  });

  it("closing the paste keeps the puzzle and forgets the refusal", async () => {
    const { page } = await open(
      {},
      {
        "POST /puzzles": { status: 400, json: { error: "VALIDATION" } },
      },
    );
    await fromMenu("Paste puzzle JSON");
    await type(field("Paste a puzzle"), "not a puzzle");
    await page.press("Add pasted puzzle");
    expect(document.querySelectorAll("[role=alert]")).toHaveLength(1);
    await page.press("Close Paste a puzzle");
    expect(alert()).toBe("");
    expect(heading()).toBe("Second Breakfast");
    expect(document.activeElement?.textContent).toBe("New puzzle");
  });

  it("a file chosen from New puzzle is added and chosen", async () => {
    const { page } = await open({}, adds("Field Work", LIBRARY));
    expect(await newPuzzle()).toEqual([
      "Choose puzzle files",
      "Paste puzzle JSON",
    ]);
    await chooseFile(file("{}"));
    expect(heading()).toBe("Field Work");
    expect(page.find("Start game")).toBeDefined();
  });

  it("with no puzzles a refused file is said once, and so is refused text, each where it was given", async () => {
    const { page } = await open(
      {},
      {
        "GET /puzzles": pages([]),
        "POST /puzzles": { status: 400, json: { error: "VALIDATION" } },
      },
    );
    await chooseFile(file("{}"));
    expect(document.querySelectorAll("[role=alert]")).toHaveLength(1);
    expect(document.querySelector(".ng-left [role=alert]")).not.toBeNull();
    await type(field("Paste a puzzle"), "not a puzzle");
    expect(alert()).toBe("");
    await page.press("Add pasted puzzle");
    expect(document.querySelectorAll("[role=alert]")).toHaveLength(1);
    expect(document.querySelector(".ng-side [role=alert]")).not.toBeNull();
    expect(heading()).toBe("Add your first puzzle");
  });

  it("the browser extension is named where a browser can have it, and never on a phone or a tablet", async () => {
    const says = Copy.create.add.site.body;
    for (const [agent, touches, has] of [
      ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0, true],
      ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 0, true],
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)", 5, false],
      ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5, false],
      ["Mozilla/5.0 (Linux; Android 16; Pixel 10)", 5, false],
    ] as const) {
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
      vi.spyOn(navigator, "maxTouchPoints", "get").mockReturnValue(touches);
      const { page } = await open({}, { "GET /puzzles": pages([]) });
      expect(page.text().includes(says)).toBe(has);
      await page.close();
      const { page: some } = await open();
      await newPuzzle();
      expect(document.body.textContent?.includes(says)).toBe(has);
      await some.close();
    }
    screen = null;
  });
});

describe("who has what", () => {
  it("without crews nothing is said of who to play with, and one press still starts", async () => {
    const { page, sent, calls } = await open(
      {},
      {},
      { identity: mayaWith([]) },
    );
    expect(page.text()).not.toMatch(/crew|play with|anyone with/i);
    expect(document.querySelectorAll(".ng-seat")).toHaveLength(0);
    expect(calls).not.toContain("GET /crews");
    await type(field("Room name"), "Quarter final");
    await page.press("Start game");
    expect(sent).toEqual([{ puzzleId: "p1", name: "Quarter final" }]);
  });

  it("someone with crews on and none yet has nobody to choose between", async () => {
    const { page } = await open({}, { "GET /crews": { json: { crews: [] } } });
    expect(page.text()).not.toMatch(/play with/i);
  });

  it("crews that do not come say so, and anyone with the link still works", async () => {
    let up = false;
    const { page, sent } = await open(
      {},
      {
        "GET /crews": () =>
          up ? { json: { crews: [crew()] } } : { status: 500, json: {} },
      },
    );
    expect(page.text()).toContain(Copy.crews.loadFailed);
    up = true;
    await page.press(Copy.crews.retry);
    expect(page.text()).toContain("Sunday crew");
    await page.press("Start game");
    expect(sent).toEqual([{ puzzleId: "p1" }]);
  });

  it("Slop is one of the ways to a new puzzle for an account that has it, and nothing hints otherwise", async () => {
    const { page } = await open(
      { crewId: "c1" },
      {},
      { identity: mayaWith(["crews", "slop"]) },
    );
    await fromMenu("Make a puzzle with Slop");
    expect(navigate).toHaveBeenCalledWith("/slop?crew=c1");
    await page.close();
    for (const answers of [{}, { "GET /puzzles": pages([]) }]) {
      const { page: without } = await open({}, answers);
      if (without.find("New puzzle") !== undefined) await newPuzzle();
      expect(document.body.textContent).not.toMatch(
        /slop|be about|make a puzzle/i,
      );
      await without.close();
    }
    screen = null;
  });

  it("with no puzzles, a few words are the first way, and go with the reader to Slop", async () => {
    dropDraft();
    const { page } = await open(
      {},
      { "GET /puzzles": pages([]) },
      { identity: mayaWith(["slop"]) },
    );
    const words = field(Copy.slop.ask.words);
    await type(words, "a heist at a bakery");
    await page.press("Make a puzzle");
    expect(navigate).toHaveBeenCalledWith("/slop");
    expect(draftOf("maya").words).toBe("a heist at a bakery");
    dropDraft();
  });
});

describe("on a phone", () => {
  beforeEach(() => {
    width = 358;
  });

  it("who to play with is behind one button by Start game, which says who is chosen", async () => {
    const { page, sent } = await open();
    expect(page.text()).not.toContain("Sunday crew");
    await page.press(
      "Play with Anyone with the link. Change who to play with.",
    );
    await page.press(radio("with", "Sunday crew"));
    await page.press("Back to New game");
    expect(
      page.find("Play with Sunday crew. Change who to play with."),
    ).toBeDefined();
    await type(field("Room name"), "Quarter final");
    await page.press("Start game");
    expect(sent).toEqual([
      { puzzleId: "p1", crewId: "c1", name: "Quarter final" },
    ]);
  });

  it("starting sends invitations to a new crew, and that is said before the press", async () => {
    const { page } = await open(
      { afterGameId: "g0" },
      { "GET /crews": { json: { crews: [] } } },
      { games: [AFTER] },
    );
    expect(page.text()).toContain(Copy.crews.newGame.sameLine);
  });

  it("the puzzles come over the page, and a press on one puts the page back", async () => {
    const { page } = await open();
    await page.press("Change puzzle");
    expect(document.querySelector("[role=dialog] .ng-list")).not.toBeNull();
    await pick("Low Tide");
    expect(heading()).toBe("Low Tide");
    expect(document.querySelector('input[name="every-puzzle"]')).toBeNull();
  });

  it("without crews there is Start game alone", async () => {
    const { page } = await open({}, {}, { identity: mayaWith([]) });
    expect(page.text()).not.toMatch(/play with/i);
    expect(page.find("Start game")).toBeDefined();
    expect(field("Room name")).toBeDefined();
  });
});
