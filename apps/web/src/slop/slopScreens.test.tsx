// @vitest-environment happy-dom
// Slop through the app (PROTOCOL.md section 12e): asking and every way the API says no, the waiting room
// and what each person reads in it, the page behind the link, and an account without Slop, which is shown
// nothing and asks the server nothing.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SlopLinkView, SlopWait } from "@crossy/protocol";
import { App } from "../App";
import { beingMade, crew, show, stubApi } from "../crews/crews.test-util";
import type { Answers, Screen } from "../crews/crews.test-util";
import { createMockIdentity } from "../identity";
import type { Identity } from "../identity";
import { CLOSE, deluxe, free, USAGE } from "../plan/plan.test-util";
import { dropDraft } from "./draft";
import { latelyIn, remember } from "./lately";
import { dealOf } from "./looks/pick";
import { headlineOf } from "./looks/kit/news/dealing";
import {
  MASK,
  person,
  ROOM,
  signedInAs,
  TOKEN,
  waiting,
} from "./slop.test-util";

const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
  turnstileSiteKey: "k",
};
const READ = `GET /slop/rooms/${ROOM}`;
const LINK = `GET /slop/link/${TOKEN}`;
const JOIN = `POST /slop/link/${TOKEN}/join`;
const ASKING = "GET /slop/asking";
const canAsk = (left: number | null) => ({
  json: { can: true, why: null, nextAt: null, left },
});
const WORDS = "What should the puzzle be about?";
const refused = (status: number, error: string, more: object = {}) => ({
  status,
  json: { error, message: "", ...more },
});

/** The page's code is transformed the first time it is opened, which on a busy machine takes seconds. */
const LOADS = { timeout: 20_000 };

let page: Screen | null = null;
let seen: DocumentVisibilityState;
beforeEach(() => {
  dropDraft();
  seen = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => seen);
  localStorage.clear();
  document.title = "Crossy";
});
afterEach(async () => {
  await page?.close();
  page = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open(
  path: string,
  identity: Identity,
  answers: Answers,
): Promise<{ page: Screen; calls: string[] }> {
  const { calls } = stubApi({
    "GET /games": { json: { games: [] } },
    ...answers,
  });
  window.history.replaceState({}, "", path);
  page = await show(<App config={CONFIG} identity={identity} />);
  // The page's code comes when it is opened.
  await vi.waitFor(async () => {
    await page!.settle();
    if (page!.host.querySelector("[aria-busy]") !== null)
      throw new Error("still loading");
  }, LOADS);
  return { page, calls };
}
const slopCalls = (calls: readonly string[]) =>
  calls.filter((call) => call.includes("/slop"));
/** Into a waiting room this browser has been in. */
const enter = (
  you: string,
  wait: SlopWait | (() => SlopWait),
  answers: Answers = {},
  identity = signedInAs(you),
) => {
  remember(you, { roomId: ROOM, token: TOKEN, mine: you === "mara" });
  return open(`/slop/${TOKEN}`, identity, {
    [READ]: () => ({ json: typeof wait === "function" ? wait() : wait }),
    ...answers,
  });
};
async function type(words: string): Promise<void> {
  const field = document.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(field, words);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const timeOf = (at: Date): string =>
  new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
    .format(at)
    .replace(/\s/g, "\u00a0");
/** Why nobody can ask, and how many are left. */
const notice = () => document.querySelector("[role=alert]")?.textContent;
const foot = () => document.querySelector("p[role=status]")!.textContent;
async function look(): Promise<void> {
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page!.settle();
}

describe("asking", () => {
  it("says once that AI writes the puzzle and nobody sees the answers, and starts on Medium", async () => {
    const { page } = await open("/slop", signedInAs("mara"), {});
    expect(document.querySelector("textarea")!.getAttribute("aria-label")).toBe(
      WORDS,
    );
    expect(
      page.text().match(/AI writes the puzzle[^.]*\. Nobody sees the answers/g),
    ).toHaveLength(1);
    await type("shrimp law");
    await page.press("Next");
    for (const chosen of ["Size: 15 × 15", "Difficulty: Medium"])
      expect(page.find(chosen)).toBeDefined();
  });

  it("goes to the waiting room, in the place of the page it was asked on", async () => {
    let asked: unknown;
    const wait = waiting({ words: "shrimp law" });
    const { page } = await open("/slop", signedInAs("mara"), {
      "POST /slop/rooms": (body) => {
        asked = body;
        return { status: 201, json: wait };
      },
      [READ]: { json: wait },
    });
    const pages = window.history.length;
    await type("  shrimp   law ");
    await page.press("Next");
    await page.press("Make the puzzle");
    await page.settle();
    // A switch nobody touched is no choice, and is not sent.
    expect(asked).toEqual({ words: "shrimp law", size: 15, level: "medium" });
    expect(window.location.pathname).toBe(`/slop/${TOKEN}`);
    expect(window.history.length).toBe(pages);
    // It waits a moment for the look the ask has.
    await vi.waitFor(() =>
      expect(
        page.host.querySelector("[data-testid=waiting-room]"),
      ).not.toBeNull(),
    );
    expect(document.title).toBe("Making a puzzle · Crossy");
  });

  it("says what is wrong with the words before it asks anybody", async () => {
    const { page, calls } = await open("/slop", signedInAs("mara"), {});
    await type("a");
    await page.press("Next");
    expect(page.text()).toContain("Type at least 3 characters.");
    await type("x".repeat(141));
    expect(page.text()).toContain("141 of 140 characters");
    await page.press("Next");
    expect(page.find("Make the puzzle")).toBeUndefined();
    expect(page.text()).toContain("Use 140 characters or fewer.");
    expect(slopCalls(calls)).toEqual([ASKING]);
  });

  it("says how many are left at two or fewer, and when the count resets once one is used", async () => {
    for (const [usage, line] of [
      [deluxe({ left: 3 }), null],
      [deluxe({ left: 2 }), "2 Slop puzzles left."],
      [free(), "2 Slop puzzles left."],
      [
        free({ left: 1, resetsAt: new Date(2027, 1, 12, 9).toISOString() }),
        "1 Slop puzzle left. Resets February 12.",
      ],
      // Nobody counts for this account.
      [{ plan: "free", limits: [], card: false }, null],
    ] as const) {
      await open("/slop", signedInAs("mara"), { [USAGE]: { json: usage } });
      expect(foot()).toBe(line ?? "");
      expect(notice()).toBeUndefined();
      await page!.close();
    }
  });

  it("with none left says when the count resets, by the person's own clock, and takes no press", async () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 15, 12, 0), toFake: ["Date"] });
    try {
      // A little after a minute, so it says the minute at which it is true.
      const at = (day: number) =>
        new Date(2027, 0, day, 16, 9, 1).toISOString();
      const time = timeOf(new Date(2027, 0, 15, 16, 10));
      for (const [resetsAt, says] of [
        [at(15), `Resets at ${time}`],
        [at(16), `Resets tomorrow at ${time}`],
        [at(28), "Resets January 28"],
      ] as const) {
        const { calls } = await open("/slop", signedInAs("mara"), {
          [USAGE]: { json: free({ left: 0, resetsAt, lastUsedAt: at(14) }) },
          [ASKING]: {
            json: { can: false, why: "dayFull", nextAt: resetsAt, left: 0 },
          },
        });
        expect(notice()).toContain(`No Slop puzzles left. ${says}`);
        const field = document.querySelector("textarea")!;
        expect(field.readOnly).toBe(true);
        expect((page!.find("Next") as HTMLButtonElement).disabled).toBe(true);
        await act(async () => {
          field.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
          );
        });
        expect(calls).not.toContain("POST /slop/rooms");
        expect(foot()).toBe("");
        await page!.close();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("a press that finds none, used on another device since: when that was, with the words still there", async () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 15, 14, 0), toFake: ["Date"] });
    try {
      const resetsAt = new Date(2027, 0, 16, 10, 10).toISOString();
      for (const [lastUsedAt, says] of [
        [
          new Date(2027, 0, 15, 13, 2),
          `You asked for your last Slop puzzle at ${timeOf(new Date(2027, 0, 15, 13, 2))}`,
        ],
        [
          new Date(2027, 0, 14, 13, 2),
          "You asked for your last Slop puzzle on January 14.",
        ],
      ] as const) {
        let left = 1;
        const { page } = await open("/slop", signedInAs("mara"), {
          [USAGE]: () => ({
            json: deluxe({
              left,
              resetsAt,
              lastUsedAt: lastUsedAt.toISOString(),
            }),
          }),
          "POST /slop/rooms": () => {
            left = 0;
            return refused(429, "SLOP_DAY_FULL", { nextAt: resetsAt });
          },
        });
        expect(foot()).toContain("1 Slop puzzle left. Resets tomorrow at ");
        await type("shrimp law");
        await page.press("Next");
        await page.press("Make the puzzle");
        await page.settle();
        expect(notice()).toContain(says);
        expect(notice()).toContain("Resets tomorrow at ");
        expect(document.querySelector("textarea")!.value).toBe("shrimp law");
        expect(foot()).toBe("");
        await page.close();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("the count resets while the page is open: says how many there are, and takes a press again", async () => {
    const resetsAt = new Date(2027, 0, 15, 12, 5).toISOString();
    vi.useFakeTimers({ now: new Date(2027, 0, 15, 12, 0), toFake: ["Date"] });
    try {
      const has = () => Date.now() >= Date.parse(resetsAt);
      const wait = waiting({ words: "shrimp law" });
      const { page } = await open("/slop", signedInAs("mara"), {
        [USAGE]: () => ({
          json: has() ? deluxe() : deluxe({ left: 0, resetsAt }),
        }),
        [ASKING]: () =>
          has()
            ? canAsk(5)
            : {
                json: { can: false, why: "dayFull", nextAt: resetsAt, left: 0 },
              },
        "POST /slop/rooms": { status: 201, json: wait },
        [READ]: { json: wait },
      });
      expect(notice()).toContain("No Slop puzzles left.");
      vi.setSystemTime(Date.parse(resetsAt));
      await look();
      expect(notice()).toBeUndefined();
      expect(foot()).toBe("5 Slop puzzles left.");
      await type("shrimp law");
      await page.press("Next");
      await page.press("Make the puzzle");
      expect(window.location.pathname).toBe(`/slop/${TOKEN}`);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ten asks that came to little: when to ask again, and nothing false about how many are left", async () => {
    const nextAt = new Date(Date.now() + 60 * 60_000).toISOString();
    for (const usage of [{ json: deluxe({ left: 4 }) }, { status: 500 }]) {
      await open("/slop", signedInAs("mara"), {
        [USAGE]: usage,
        [ASKING]: { json: { can: false, why: "dayFull", nextAt, left: 0 } },
      });
      expect(notice()).toMatch(/^You can ask for another puzzle /);
      expect(page!.text()).not.toContain("left");
      await page!.close();
    }
  });

  it("asks for the plan's card nowhere, and shows none over the wall", async () => {
    const { page, calls } = await open("/slop", signedInAs("mara"), {
      [USAGE]: { json: deluxe({}, { card: true }) },
    });
    expect(page.text()).not.toContain("Your plan is now");
    expect(calls).not.toContain(CLOSE);
  });

  it("says nothing of a limit it could not ask about", async () => {
    const { page } = await open("/slop", signedInAs("mara"), {
      [ASKING]: refused(500, "INTERNAL"),
    });
    expect(page.text()).not.toMatch(/ left|another puzzle/);
    expect(notice()).toBeUndefined();
  });

  it.each([
    [refused(503, "SLOP_BUSY"), "Slop has too many puzzles to make."],
    [refused(503, "SLOP_CLOSED"), "Slop is closed for now."],
    [refused(429, "RATE_LIMITED"), "You’ve asked for a lot of puzzles."],
    [
      refused(422, "SLOP_WORDS", { no: "characters" }),
      "The words have a character",
    ],
    [
      refused(422, "SLOP_WORDS", { no: "long" }),
      "Use 140 characters or fewer.",
    ],
    [refused(404, "NOT_FOUND"), "Your account can’t ask Slop for puzzles yet."],
    [
      refused(403, "FULL_ACCOUNT_REQUIRED"),
      "Sign in to ask Slop for a puzzle.",
    ],
    [refused(401, "UNAUTHORIZED"), "Your sign-in expired."],
    [refused(500, "INTERNAL"), "Couldn’t reach Crossy."],
    [refused(400, "VALIDATION"), "Something went wrong."],
  ])("says no in place, and keeps the words: %j", async (answer, says) => {
    const { page } = await open("/slop", signedInAs("mara"), {
      "POST /slop/rooms": answer,
    });
    await type("shrimp law");
    await page.press("Next");
    await page.press("Make the puzzle");
    expect(page.text()).toContain(says);
    expect(document.querySelector("textarea")!.value).toBe("shrimp law");
    expect(window.location.pathname).toBe("/slop");
  });

  it("takes someone with a puzzle being made to it: at once where this browser knows, and else on asking", async () => {
    const wait = waiting({ words: "shrimp law" });
    remember("mara", { roomId: ROOM, token: TOKEN, mine: true });
    await open("/slop", signedInAs("mara"), { [READ]: { json: wait } });
    await page!.settle();
    expect(window.location.pathname).toBe(`/slop/${TOKEN}`);
    await page!.close();

    localStorage.clear();
    const { page: again } = await open("/slop", signedInAs("mara"), {
      "POST /slop/rooms": refused(409, "SLOP_RUNNING", { waitingRoomId: ROOM }),
      [READ]: { json: wait },
    });
    await type("something else");
    await again.press("Next");
    await again.press("Make the puzzle");
    await again.settle();
    expect(window.location.pathname).toBe(`/slop/${TOKEN}`);
  });
});

describe("the waiting room", () => {
  it("other words for the last puzzle of the day: said before it is stopped, which it is not", async () => {
    const nextAt = new Date(Date.now() + 3 * 60 * 60_000).toISOString();
    const { page, calls } = await enter(
      "mara",
      waiting({ state: "words", words: "shrimp law" }),
      {
        [USAGE]: { json: deluxe({ left: 0, resetsAt: nextAt }) },
        [ASKING]: { json: { can: false, why: "running", nextAt, left: 0 } },
      },
    );
    await page.press("Change the words");
    await page.settle();
    expect(notice()).toContain("No Slop puzzles left. Resets ");
    await type("ham law");
    await page.press("Make the puzzle");
    await page.settle();
    expect(calls.filter((call) => !call.startsWith("GET"))).toEqual([]);
  });

  it("a failure, three friends watching: who can ask again, and nothing to press but the way out", async () => {
    const { page } = await enter(
      "mara",
      waiting(
        {
          state: "failed",
          why: "unfinished",
          words: "a pigeon's five year plan",
        },
        {
          host: "ivo",
          people: ["ivo", "mara", "sena", "bea"].map((id) => person(id)),
        },
      ),
    );
    expect(page.text()).toContain("Slop couldn’t finish the puzzle");
    expect(page.text()).toContain("Ivo can ask again.");
    for (const name of ["You", "Ivo", "Sena", "Bea"])
      expect(page.host.querySelector("ul[aria-label]")!.textContent).toContain(
        name,
      );
    expect(page.find("Change the words")).toBeUndefined();
    expect(page.find("Leave the waiting room")).toBeDefined();
  });

  it("the words refused: only the person who asked reads so", async () => {
    const { page } = await enter(
      "mara",
      waiting({ state: "refused", words: "something unkind" }),
    );
    expect(page.text()).toContain("Slop won’t make a puzzle from the words");
    expect(page.text()).toContain("Your friends aren’t told the reason.");
    expect(page.find("Try the same words")).toBeUndefined();
  });

  it("the words turned into something else: what the puzzle is about now", async () => {
    const { page } = await enter(
      "mara",
      waiting({
        state: "clues",
        words: "plane crashes but make it funny",
        title: "Surely You Can't Be Serious",
        idea: "x",
        turned: "The puzzle is about the comedy Airplane! now.",
        mask: MASK,
        entries: 30,
      }),
    );
    expect(page.text()).toContain(
      "Slop changed the subject. The puzzle is about the comedy Airplane! now.",
    );
  });

  it("words kept because they name someone: the person who asked is told, and can let friends read them", async () => {
    let kept = true;
    let sent: unknown;
    const { page } = await enter(
      "mara",
      () =>
        waiting({
          state: "words",
          words: "Priya's 40th",
          wordsPrivate: kept,
          namesSomeone: true,
        }),
      {
        "PATCH /slop/asks/a1": (body) => {
          sent = body;
          kept = false;
          return { status: 204 };
        },
      },
    );
    expect(page.text()).toContain("the words name someone");
    await page.press(page.host.querySelector<HTMLElement>("[role=switch]")!);
    expect(sent).toEqual({ wordsPrivate: false });
    expect(page.text()).not.toContain("the words name someone");
    expect(
      page.host.querySelector("[role=switch]")!.getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("a stop, and the same words again in the same room", async () => {
    let wait = waiting({ state: "words", words: "shrimp law" });
    let asked: unknown;
    const { page } = await enter("mara", () => wait, {
      [`DELETE /slop/rooms/${ROOM}/ask`]: () => ({
        json: (wait = waiting({ state: "stopped", words: "shrimp law" })),
      }),
      [`POST /slop/rooms/${ROOM}/asks`]: (body) => {
        asked = body;
        return {
          json: (wait = waiting({
            askId: "a2",
            state: "queued",
            words: "shrimp law",
          })),
        };
      },
    });
    await page.press("Stop making the puzzle");
    expect(page.text()).toContain("You stopped the puzzle");
    await page.press("Try the same words");
    expect(asked).toEqual({ words: "shrimp law", size: 9, level: "medium" });
    expect(page.text()).toContain("Finding words to fit");
  });

  it("asks nothing from behind another tab, and coming back finds the puzzle ready", async () => {
    let wait = waiting({
      state: "clues",
      mask: MASK,
      entries: 30,
      title: "Field Work",
    });
    const { calls } = await enter("mara", () => wait);
    const reads = () => calls.filter((call) => call === READ).length;
    const before = reads();
    vi.useFakeTimers();
    seen = "hidden";
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    vi.useRealTimers();
    expect(reads()).toBe(before);
    expect(document.title).toBe("Making a puzzle · Crossy");

    wait = waiting(
      { state: "ready", mask: MASK, entries: 30 },
      { gameId: "g1" },
    );
    seen = "visible";
    await look();
    expect(window.location.pathname).toBe("/game/g1");
    expect(document.title).toBe("Puzzle ready · Crossy");
    // The next look is at a room like any other.
    expect(latelyIn("mara")).toEqual([]);
  });

  it("stands as it was until the room has loaded, with nothing left to press", async () => {
    let wait = waiting({ state: "clues", mask: MASK, title: "Field Work" });
    const { page } = await enter("mara", () => wait);
    const answered = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url.endsWith("/games/g1") ? new Promise(() => {}) : answered(url, init),
    );
    wait = waiting(
      { state: "ready", mask: MASK, title: "Field Work", entries: 30 },
      { gameId: "g1" },
    );
    await look();
    expect(window.location.pathname).toBe("/game/g1");
    expect(page.text()).toContain("The puzzle is ready");
    expect(
      page.host.querySelectorAll(".slop-block:not([data-off])"),
    ).toHaveLength(MASK.join("").split("#").length - 1);
    expect(page.find("Leave the waiting room")).toBeUndefined();
  });

  it("a room that is gone leads to what became of its link", async () => {
    const { page } = await enter("mara", waiting(), {
      [READ]: refused(404, "SLOP_NOT_FOUND"),
      [LINK]: {
        json: {
          state: "neverMade",
          host: null,
          people: [],
          title: null,
          words: null,
          wordsPrivate: false,
        } satisfies SlopLinkView,
      },
    });
    await page.settle();
    expect(page.text()).toContain("The puzzle was never made");
    expect(latelyIn("mara")).toEqual([]);
  });
});

describe("the page behind the link", () => {
  const view = (over: Partial<SlopLinkView> = {}) => ({
    json: {
      state: "waiting",
      host: "Mara",
      people: ["Mara", "Ivo"],
      title: null,
      words: "a pigeon's five year plan",
      wordsPrivate: false,
      ...over,
    } satisfies SlopLinkView,
  });
  const signedOut = () => createMockIdentity();
  const guest = () => signedInAs("sena", { guest: true });

  it.each([
    [{}, "A puzzle is being made", "Mara and Ivo are in the waiting room."],
    [
      { title: "Coo d'État" },
      "Coo d’État",
      "about “a pigeon’s five year plan”.",
    ],
    [
      { words: null, wordsPrivate: true },
      "Mara asked Slop for a crossword.",
      "Sign in to wait",
    ],
    [
      { state: "on" },
      "Mara and Ivo are solving.",
      "Sign in to solve the puzzle.",
    ],
    [
      { state: "solved" },
      "Mara and Ivo solved the puzzle.",
      "Sign in to start a room",
    ],
    [
      { state: "closed", people: [] },
      "The room was closed before",
      "Go to Crossy",
    ],
    [
      { state: "neverMade", host: null, people: [], words: null },
      "The puzzle was never made",
      "Go to Crossy",
    ],
  ] as const)("signed out: %j", async (over, ...says) => {
    const { page, calls } = await open(`/slop/${TOKEN}`, signedOut(), {
      [LINK]: view(over as Partial<SlopLinkView>),
    });
    for (const said of says) expect(page.text()).toContain(said);
    // It asks as nobody, and joins nothing by itself.
    expect(slopCalls(calls)).toEqual([LINK]);
    expect(page.text()).not.toContain(TOKEN);
  });

  it("on an iPhone the link can go to the app, and nowhere else is there one to go to", async () => {
    const inApp = `a[href="crossy://slop/${TOKEN}"]`;
    for (const [agent, has] of [
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)", true],
      ["Mozilla/5.0 (X11; Linux x86_64)", false],
    ] as const) {
      vi.stubGlobal("navigator", { ...navigator, userAgent: agent });
      const { page } = await open(`/slop/${TOKEN}`, signedOut(), {
        [LINK]: view(),
      });
      const link = page.host.querySelector(inApp);
      expect(link !== null).toBe(has);
      // The address holds the token, so nothing about the press is recorded (INV-S11).
      if (has) expect(link!.closest(".ph-no-capture")).not.toBeNull();
      await page.close();
    }
  });

  it("an address that is no link is sent nowhere", async () => {
    const { page, calls } = await open("/slop/abc", signedOut(), {});
    expect(page.text()).toContain("The room link doesn’t work");
    expect(slopCalls(calls)).toEqual([]);
  });

  it("a guest, and an account without Slop, press once and are in the room", async () => {
    for (const identity of [guest(), signedInAs("sena", { features: [] })]) {
      const { page } = await open(`/slop/${TOKEN}`, identity, {
        [LINK]: view(),
        [JOIN]: { json: { waitingRoomId: ROOM } },
        [READ]: {
          json: waiting({}, { people: [person("mara"), person("sena")] }),
        },
      });
      await page.press("Join the waiting room");
      await page.settle();
      expect(
        page.host.querySelector("[data-testid=waiting-room]"),
      ).not.toBeNull();
      expect(page.text()).toContain("Mara asked Slop for a puzzle");
      await page.close();
      localStorage.clear();
    }
  });

  it("INV-6: after the solve, one press starts a room of their own and never opens the finished one", async () => {
    let started: unknown;
    const { page } = await open(`/slop/${TOKEN}`, signedInAs("sena"), {
      [LINK]: view({ state: "solved" }),
      [JOIN]: refused(409, "SLOP_OVER", { how: "solved", puzzleId: "p1" }),
      "POST /games": (body) => {
        started = body;
        return { status: 201, json: { gameId: "g2", inviteCode: "ABCD2345" } };
      },
    });
    await page.press("Solve the puzzle");
    await page.settle();
    expect(started).toEqual({ puzzleId: "p1" });
    expect(window.location.pathname).toBe("/game/g2");
  });

  it("a puzzle solved while the page was open: the page says so, and starts nothing nobody pressed for", async () => {
    let state: SlopLinkView["state"] = "on";
    const { page, calls } = await open(`/slop/${TOKEN}`, signedInAs("sena"), {
      [LINK]: () => view({ state }),
      [JOIN]: () => {
        state = "solved";
        return refused(409, "SLOP_OVER", { how: "solved", puzzleId: "p1" });
      },
    });
    await page.press("Join the puzzle");
    await page.settle();
    expect(page.text()).toContain("Mara and Ivo solved the puzzle.");
    expect(calls).not.toContain("POST /games");
  });

  it("someone the host removed is told so", async () => {
    const { page } = await open(`/slop/${TOKEN}`, signedInAs("sena"), {
      [LINK]: view({ state: "on" }),
      [JOIN]: refused(403, "DENIED"),
    });
    await page.press("Join the puzzle");
    expect(page.text()).toContain("You can’t join the room");
  });
});

describe("the ways in", () => {
  const making = waiting({ state: "words", words: "shrimp law" });

  it("a row in the sidebar, a button in New game, and a card on home that leads back", async () => {
    const { page } = await open("/new", signedInAs("mara"), {
      "GET /puzzles": { json: { puzzles: [] } },
    });
    expect(page.find("Slop")).toBeDefined();
    await page.press("Make a puzzle");
    expect(window.location.pathname).toBe("/slop");
    await page.close();

    remember("mara", { roomId: ROOM, token: TOKEN, mine: true });
    const { page: home } = await open("/", signedInAs("mara"), {
      [READ]: { json: making },
    });
    await vi.waitFor(async () => {
      await home.settle();
      expect(home.text()).toContain("Slop is making a puzzle");
    });
    await home.press("Open the waiting room for the new puzzle");
    expect(window.location.pathname).toBe(`/slop/${TOKEN}`);
  });

  it("an account without Slop goes into the crew's puzzle being made, from the crew's page", async () => {
    const it = crew({ making: [beingMade({ waitingRoomId: ROOM })] });
    const { page, calls } = await open(
      "/crews/c1",
      signedInAs("maya", { features: ["crews"] }),
      {
        "GET /crews": { json: { crews: [it] } },
        "GET /crews/c1": {
          json: {
            crew: it,
            link: "https://crossy.party/crew/abcdefghijklmnopqrstuv",
            games: [],
            nextBefore: null,
          },
        },
        [`POST /crews/c1/slop/${ROOM}/join`]: { json: { waitingRoomId: ROOM } },
        [READ]: { json: waiting({ state: "words" }, { host: "theo" }) },
      },
    );
    await vi.waitFor(async () => {
      await page.settle();
      expect(page.text()).toContain("Theo is making a puzzle");
    });
    await page.press("Join puzzle");
    await vi.waitFor(async () => {
      await page.settle();
      expect(window.location.pathname).toBe(`/slop/${TOKEN}`);
    });
    expect(calls).toContain(`POST /crews/c1/slop/${ROOM}/join`);
    expect(latelyIn("maya")).toContainEqual({
      roomId: ROOM,
      token: TOKEN,
      mine: false,
    });
  });

  it("the card has one headline under the line that is true, and a screen reader hears only the line", async () => {
    remember("mara", { roomId: ROOM, token: TOKEN, mine: true });
    let wait = making;
    const { page } = await open("/", signedInAs("mara"), {
      [READ]: () => ({ json: wait }),
    });
    const news = () => page.host.querySelectorAll(".slop-making-news");
    for (const [state, step] of [
      ["words", "finding"],
      ["clues", "writing"],
    ] as const) {
      wait = waiting({ state, mask: state === "clues" ? MASK : null });
      await look();
      await vi.waitFor(async () => {
        await page.settle();
        expect(news()).toHaveLength(1);
        expect(news()[0]!.textContent).toBe(
          `Slop news ${headlineOf(step, dealOf(wait.ask.askId))}`,
        );
      });
      expect(news()[0]!.getAttribute("aria-hidden")).toBe("true");
      expect(news()[0]!.closest("[aria-live]")).toBeNull();
    }
  });

  it("the card is gone once the room itself is there", async () => {
    remember("mara", { roomId: ROOM, token: TOKEN, mine: true });
    let wait = making;
    const { page, calls } = await open("/", signedInAs("mara"), {
      [READ]: () => ({ json: wait }),
    });
    await vi.waitFor(async () => {
      await page.settle();
      expect(page.text()).toContain("Slop is making a puzzle");
    });
    const lists = () => calls.filter((call) => call === "GET /games").length;
    const before = lists();
    wait = waiting({ state: "ready", title: "Field Work" }, { gameId: "g1" });
    await look();
    expect(page.host.querySelector("[data-testid=slop-making]")).toBeNull();
    expect(page.text()).toContain("Field Work is ready");
    // Once for coming back, and once for the room there is now.
    expect(lists()).toBe(before + 2);
  });

  it("an account without Slop is shown nothing of it, and nothing is asked", async () => {
    remember("mara", { roomId: ROOM, token: TOKEN, mine: true });
    for (const path of ["/", "/new", "/slop"]) {
      const { page, calls } = await open(
        path,
        signedInAs("mara", { features: [] }),
        {
          [READ]: { json: making },
          "GET /puzzles": { json: { puzzles: [] } },
        },
      );
      expect(page.text()).not.toMatch(/slop|few words|make a puzzle/i);
      expect(slopCalls(calls)).toEqual([]);
      await page.close();
    }
  });
});
