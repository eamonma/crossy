// @vitest-environment happy-dom
// New game, against canned answers: what is chosen before anybody chooses, every way in, everything a
// person can change, the ways to add a puzzle, and what each refusal says while the page stays as it was.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CrewsDeskProvider } from "../crews/desk";
import { crew, person, show, stubApi } from "../crews/crews.test-util";
import type { Answers, Screen } from "../crews/crews.test-util";
import { createMockIdentity } from "../identity";
import type { Identity } from "../identity";
import { CreateGame } from "../ui/CreateGame";
import type { GameSummary, PuzzleSummary } from "../ui/homeData";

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
const checked = (name: "puzzle" | "with"): string => {
  const one = document.querySelector<HTMLInputElement>(
    `input[name="${name}"]:checked`,
  );
  return (
    one?.getAttribute("aria-label") ?? one?.closest("label")?.textContent ?? ""
  );
};
const radio = (name: "puzzle" | "with" | "every-puzzle", says: string) =>
  [
    ...document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`),
  ].find((one) =>
    (
      one.getAttribute("aria-label") ??
      one.closest("label")?.textContent ??
      ""
    ).startsWith(says),
  )!;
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
const chooseFile = async (one: File): Promise<void> => {
  const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
  Object.defineProperty(input, "files", { value: [one], configurable: true });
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
    expect(checked("puzzle")).toContain("Slow Burn");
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
    expect(page.text()).toContain("Everyone in the crew can join.");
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
          return { status: 201, json: { crew: crew({ crewId: "new" }) } };
        },
      },
      { games: [AFTER] },
    );
    expect(checked("with")).toContain("Everyone from the last puzzle");
    // Whoever watched is not asked.
    expect(document.querySelectorAll(".ng-seat")).toHaveLength(2);
    await page.press("Start game");
    expect(made).toEqual([{ fromGameId: "g0", people: ["theo"] }]);
    expect(sent).toEqual([{ puzzleId: "p1", crewId: "new" }]);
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
    await page.press(radio("puzzle", "Slow Burn"));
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
    await page.press(radio("puzzle", "Low Tide"));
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
    await page.press(radio("puzzle", "Slow Burn"));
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
            json: { crew: crew({ crewId: "new", name: null }) },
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
      { puzzleId: "p1", crewId: "new" },
      { puzzleId: "p1", crewId: "new" },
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

describe("every puzzle", () => {
  it("shows all of them in groups, and a press on one chooses the puzzle and closes", async () => {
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
    await page.press("Show all puzzles");
    const groups = [...document.querySelectorAll(".ng-group h3")].map(
      (one) => one.textContent,
    );
    expect(groups).toEqual(["Not started", "In progress", "Solved"]);
    await act(async () =>
      radio("every-puzzle", "Low Tide").dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      ),
    );
    await page.settle();
    expect(heading()).toBe("Low Tide");
    expect(page.find("Close puzzles")).toBeUndefined();
    expect(document.activeElement?.textContent).toBe("Show all puzzles");
  });

  it("the arrows look without closing, and return takes the puzzle and starts nothing", async () => {
    const { page, sent } = await open();
    await page.press("Show all puzzles");
    await page.press(radio("every-puzzle", "Slow Burn"));
    expect(heading()).toBe("Slow Burn");
    expect(page.find("Close puzzles")).toBeDefined();
    expect(await press(radio("every-puzzle", "Slow Burn"), "Enter")).toBe(true);
    expect(page.find("Close puzzles")).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it("search finds a puzzle past the first hundred, and return takes the first one found", async () => {
    const all = Array.from({ length: 240 }, (_, n) => puzzle(n, `No. ${n}`));
    const { page, sent } = await open({}, { "GET /puzzles": pages(all) });
    await page.press("Show all puzzles");
    // Drawn a screenful at a time, however many there are.
    expect(
      document.querySelectorAll('input[name="every-puzzle"]').length,
    ).toBeLessThan(100);
    const search = field("Search your puzzles");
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
    await page.press("Show all puzzles");
    const search = field("Search your puzzles");
    await type(search, "zzz");
    expect(page.text()).toContain("No puzzle matches “zzz”.");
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
    await page.press("Show all puzzles");
    await type(field("Search your puzzles"), "no. 120");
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
    expect(page.find("Show all puzzles")).toBeUndefined();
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
    expect(page.text()).toContain("Drop the file to add the puzzle");
    expect(await drag("drop", [file("{}")])).toBe(true);
    expect(page.text()).not.toContain("Drop the file to add the puzzle");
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
    const { error } = Copy.create;
    const said: [number, string, string][] = [
      [400, "VALIDATION", error.invalidPuzzle],
      [422, "UNSOLVABLE_CELL", error.unsolvableSquare],
      [422, "REBUS_TOO_LONG", error.rebusTooLong({ max: 10 })],
      [422, "OVERSIZE_GRID", error.oversizeGrid({ size: 25 })],
      [422, "AMBIGUOUS_SOLUTION", error.ambiguousSolution],
      [422, "DEGENERATE_GRID", error.degenerateGrid],
      [422, "DIAGRAMLESS", error.diagramless],
      [422, "SOLUTION_MISSING", error.solutionMissing],
      [422, "UNKNOWN_FORMAT", error.unknownFormat],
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
          const [status, code] = answer;
          return { status, json: { error: code, message: "secret" } };
        },
      },
    );
    await page.press(radio("puzzle", "Slow Burn"));
    for (answer of said) {
      const [, , why] = answer;
      await drag("drop", [file("{}")]);
      expect(alert()).toBe(error.inFile({ file: "monday.json", why }));
      expect(heading()).toBe("Slow Burn");
    }
    expect(page.text()).not.toContain("secret");
    // Choosing something else moves on.
    await page.press(radio("puzzle", "Low Tide"));
    expect(alert()).toBe("");
  });

  it("a file that cannot be read, and no network, are said the same way", async () => {
    const { page } = await open();
    await drag("drop", [
      { name: "folder", text: () => Promise.reject(new Error("a folder")) },
    ]);
    expect(alert()).toContain(Copy.create.error.fileRead);
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    await drag("drop", [file("{}")]);
    expect(alert()).toContain(Copy.common.errors.network);
    expect(page.find("Start game")).toBeDefined();
  });

  it("pasted: a refusal keeps the text, and typing again takes the refusal away", async () => {
    const { page } = await open(
      {},
      {
        ...adds("Field Work", LIBRARY),
      },
    );
    await page.press("Add a puzzle");
    await page.press("Paste puzzle JSON");
    const text = field("Puzzle JSON") as unknown as HTMLTextAreaElement;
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

  it("Make a puzzle stands beside Add a puzzle for an account with Slop, and nothing hints otherwise", async () => {
    const { page } = await open(
      {},
      {},
      { identity: mayaWith(["crews", "slop"]) },
    );
    await page.press("Make a puzzle");
    expect(navigate).toHaveBeenCalledWith("/slop");
    await page.close();
    for (const answers of [{}, { "GET /puzzles": pages([]) }]) {
      const { page: without } = await open({}, answers);
      expect(without.text()).not.toMatch(/slop|few words|make a puzzle/i);
      await without.close();
    }
    screen = null;
  });

  it("with no puzzles, making one is one of the ways", async () => {
    const { page } = await open(
      {},
      { "GET /puzzles": pages([]) },
      { identity: mayaWith(["slop"]) },
    );
    expect(page.text()).toContain("Slop makes a crossword from your words.");
    await page.press("Make a puzzle");
    expect(navigate).toHaveBeenCalledWith("/slop");
  });
});

describe("on a phone", () => {
  beforeEach(() => {
    width = 358;
  });

  it("who to play with is behind one button by Start game, which says who is chosen", async () => {
    const { page, sent } = await open();
    expect(page.text()).not.toContain("Share the room link yourself");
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

  it("without crews there is Start game alone", async () => {
    const { page } = await open({}, {}, { identity: mayaWith([]) });
    expect(page.text()).not.toMatch(/play with/i);
    expect(page.find("Start game")).toBeDefined();
    expect(field("Room name")).toBeDefined();
  });
});
