// @vitest-environment happy-dom
// The whole app, from New crew to the first thing worth keeping, and from Leave crew to the last moment
// it can be undone: what the server is asked, and when.
import { act } from "react";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Crew } from "@crossy/protocol";
import { dismissToasts } from "@/components/ui/sonner";
import { App } from "../App";
import { dropDraft } from "../slop/draft";
import { signedInAs, TOKEN, waiting } from "../slop/slop.test-util";
import { crew, person, show, stubApi } from "./crews.test-util";
import type { Answers, Screen } from "./crews.test-util";
import { leavings } from "./leaving";
import { forgetNewCrew } from "./newCrew";

const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
  turnstileSiteKey: "k",
};
const LINK = "https://crossy.party/crew/Zk3_9-abcdefghijklmnop";
const pageOf = (it: Crew) => ({
  json: { crew: it, link: LINK, games: [], nextBefore: null },
});
const PUZZLE = {
  puzzleId: "p1",
  title: "Second Breakfast",
  author: null,
  rows: 1,
  cols: 3,
  mask: ["..#"],
  createdAt: "2026-12-20T10:00:00.000Z",
};

let page: Screen | null = null;
const copied = vi.fn<(text: string) => Promise<void>>();
let visible: DocumentVisibilityState;
beforeEach(() => {
  localStorage.clear();
  dropDraft();
  visible = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visible,
  );
  vi.stubGlobal("ClipboardItem", undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: copied },
    configurable: true,
  });
});
afterEach(async () => {
  await act(async () => {
    leavings.forgetAll();
    dismissToasts();
  });
  forgetNewCrew();
  await page?.close();
  page = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  copied.mockClear();
});
// Sonner takes a toast away 200 ms after it is dismissed, page or no page, and would look for a window that
// is gone.
afterAll(() => new Promise<void>((done) => setTimeout(done, 250)));

/** The app over a server that keeps crews. */
async function open(path: string, crews: Crew[], more: Answers = {}) {
  const sent: [string, unknown][] = [];
  const answers: Answers = {
    "GET /games": { json: { games: [], nextBefore: null } },
    "GET /puzzles": { json: { puzzles: [PUZZLE], nextBefore: null } },
    "GET /invitations": {
      json: { waiting: [], passed: [], ended: [], notices: [] },
    },
    "GET /crews": () => ({ json: { crews: [...crews] } }),
    "POST /crews": (body) => {
      sent.push(["make", body]);
      const { name = null } = (body ?? {}) as { name?: string | null };
      const made = crew({ crewId: "made", name, people: [person("maya")] });
      crews.unshift(made);
      return { status: 201, json: { crew: made } };
    },
    "GET /crews/made": () => pageOf(crews[0]!),
    "GET /crews/c1": () => {
      const it = crews.find((one) => one.crewId === "c1");
      return it === undefined
        ? { status: 404, json: { error: "CREW_NOT_FOUND", message: "" } }
        : pageOf(it);
    },
    "DELETE /crews/c1/me": () => {
      sent.push(["leave", "c1"]);
      crews.splice(
        crews.findIndex((one) => one.crewId === "c1"),
        1,
      );
      return { status: 204 };
    },
    "DELETE /crews/c2/me": () => {
      sent.push(["leave", "c2"]);
      return { status: 204 };
    },
    "PATCH /crews/c1/me": (body) => {
      sent.push(["me", body]);
      return { status: 204 };
    },
    ...more,
  };
  const { calls } = stubApi(answers);
  window.history.replaceState({}, "", path);
  const identity = signedInAs("maya", { features: ["crews", "slop"] });
  page = await show(<App config={CONFIG} identity={identity} />);
  await page.settle();
  return { page, calls, sent, identity };
}
const at = () => window.location.pathname + window.location.search;
async function goTo(path: string): Promise<void> {
  await act(async () => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page!.settle();
}
/** Beside the heading: a crew nobody named, with nobody else in it, is called New crew as well. */
const newCrew = () =>
  document.querySelector<HTMLElement>("#home-crews + button")!;
const unsaid = (words: string) =>
  vi.waitFor(async () => {
    await page!.settle();
    expect(page!.text()).not.toContain(words);
  });
const heading = () => page!.host.querySelector("h1")?.textContent;
const cards = () =>
  [...page!.host.querySelectorAll("[data-testid=crew-card]")].map(
    (one) => one.querySelector(".font-semibold")!.textContent,
  );
const hide = () =>
  act(async () => {
    visible = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
  });
async function type(field: HTMLInputElement, text: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("a new crew", () => {
  it("is a page with you at the table, and going back leaves nothing anywhere", async () => {
    const { page, calls } = await open("/", []);
    await page.press("New crew");
    expect(at()).toBe("/crews/new");
    expect(heading()).toBe("New crew");
    expect(page.host.querySelectorAll("[data-chair]")).toHaveLength(1);
    expect(page.text()).toContain("Send the crew link to invite people.");
    expect(page.find("Start the first puzzle")).toBeDefined();
    expect(page.find("Name crew")).toBeDefined();
    // Nobody to invite, no link to replace and nothing to leave.
    expect(page.find("Replace crew link…")).toBeUndefined();
    expect(page.find("Leave crew…")).toBeUndefined();
    expect(page.host.querySelector("[role=switch]")).toBeNull();
    await goTo("/");
    expect(calls.filter((call) => !call.startsWith("GET"))).toEqual([]);
    expect(calls.some((call) => call.includes("/crews/"))).toBe(false);
  });

  it("copying the link makes the crew, once, and the page is that crew's from then on", async () => {
    const { page, sent } = await open("/", []);
    await page.press("New crew");
    const button = page.find("Copy crew link")!;
    await act(async () => {
      button.click();
      button.click();
    });
    await page.settle();
    expect(sent).toEqual([["make", {}]]);
    expect(copied).toHaveBeenCalledWith(LINK);
    expect(at()).toBe("/crews/made");
    // The same page: the button still says how the press went.
    expect(page.find("Copied")).toBe(button);
    expect(page.find("Leave crew…")).toBeDefined();
    // The address it had is that crew's too.
    await goTo("/crews/new");
    expect(at()).toBe("/crews/made");
    expect(sent).toHaveLength(1);
    // And another New crew is another.
    await goTo("/");
    await page.press(newCrew());
    expect(at()).toBe("/crews/new");
    expect(page.find("Leave crew…")).toBeUndefined();
  });

  it("is on screen the whole time, however long the server takes", async () => {
    const { page } = await open("/crews/new", []);
    const quick = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (...asked) => {
      await new Promise((done) => setTimeout(done, 30));
      return quick(...asked);
    });
    const button = page.find("Copy crew link")!;
    await page.press(button);
    await vi.waitFor(async () => {
      await page.settle();
      expect(button.isConnected).toBe(true);
      expect(copied).toHaveBeenCalledWith(LINK);
    });
    expect(page.find("Copied")).toBe(button);
  });

  it("a saved name makes the crew under that name", async () => {
    const { page, sent } = await open("/crews/new", []);
    await page.press("Name crew");
    await type(page.find("Crew name") as HTMLInputElement, "Book club");
    await page.press("Save name");
    expect(sent).toEqual([["make", { name: "Book club" }]]);
    expect(at()).toBe("/crews/made");
    expect(heading()).toBe("Book club");
  });

  it("says why there is no crew, copies nothing, and can be tried again", async () => {
    let full = true;
    const it = crew({ crewId: "made", name: null });
    const { page } = await open("/crews/new", [], {
      "GET /crews/made": pageOf(it),
      "POST /crews": () =>
        full
          ? { status: 422, json: { error: "CREW_LIMIT", message: "" } }
          : { status: 201, json: { crew: it } },
    });
    await page.press("Copy crew link");
    expect(document.querySelector("[role=alert]")?.textContent).toContain(
      "You’re in 20 crews",
    );
    expect(copied).not.toHaveBeenCalled();
    expect(at()).toBe("/crews/new");
    full = false;
    await page.press(/copy/i);
    expect(at()).toBe("/crews/made");
    expect(copied).toHaveBeenCalledWith(LINK);
  });

  it("a game started with it makes it", async () => {
    const { page, sent } = await open("/", [], {
      "POST /games": (body) => {
        sent.push(["start", body]);
        return { status: 201, json: { gameId: "g9", inviteCode: "ABCD2345" } };
      },
    });
    await page.press("New crew");
    await page.press("Start the first puzzle");
    expect(at()).toBe("/new?crew=new");
    expect(
      page.find("Play with New crew. Change who to play with."),
    ).toBeDefined();
    expect(sent).toEqual([]);
    await page.press("Start game");
    expect(sent).toEqual([
      ["make", {}],
      ["start", { puzzleId: "p1", crewId: "made" }],
    ]);
  });

  it("a Slop puzzle started with it makes it, and a second try is for the same crew", async () => {
    let up = false;
    const { page, sent } = await open("/slop?crew=new", [], {
      "POST /slop/rooms": (body) => {
        sent.push(["ask", body]);
        return up
          ? { status: 201, json: waiting() }
          : {
              status: 503,
              json: { error: "SLOP_BUSY", message: "" },
            };
      },
    });
    await vi.waitFor(
      async () => {
        await page.settle();
        if (document.querySelector("textarea") === null)
          throw new Error("still loading");
      },
      { timeout: 20_000 },
    );
    await act(async () => {
      const field = document.querySelector("textarea")!;
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!.call(field, "shrimp law");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.press("Next");
    expect(page.find("Who the puzzle is for: New crew")).toBeDefined();
    expect(sent).toEqual([]);
    await page.press("Make the puzzle");
    up = true;
    await page.press("Make the puzzle");
    const ask = { words: "shrimp law", size: 15, level: "medium" };
    expect(sent).toEqual([
      ["make", {}],
      ["ask", { ...ask, crewId: "made" }],
      ["ask", { ...ask, crewId: "made" }],
    ]);
    expect(at()).toBe(`/slop/${TOKEN}`);
  });
});

describe("leaving a crew", () => {
  const other = crew({ crewId: "c2", name: "Book club" });
  async function leave(crews = [crew(), other], more: Answers = {}) {
    const it = await open("/crews/c1", crews, more);
    await it.page.press("Leave crew…");
    await it.page.press("Leave crew");
    await it.page.settle();
    return it;
  }

  it("the crew is gone from every list, the server knows nothing, and Undo brings it back", async () => {
    const { page, sent } = await leave();
    expect(at()).toBe("/");
    expect(cards()).toEqual(["Book club"]);
    // The sidebar lists crews too.
    expect(
      page.host.querySelector("[data-sidebar=sidebar]")!.textContent,
    ).toMatch(/Book club(?!.*Sunday crew)/);
    expect(page.text()).toContain("You left Sunday crew.");
    // What was pressed has gone, so the keyboard and a screen reader are on Undo.
    expect(document.activeElement?.textContent).toBe("Undo");
    expect(
      document.activeElement?.closest("[aria-live=polite]")?.textContent,
    ).toContain("You left Sunday crew.");
    await page.press("Undo");
    expect(cards()).toEqual(["Sunday crew", "Book club"]);
    expect(page.text()).toContain("You’re still in Sunday crew.");
    await hide();
    expect(sent).toEqual([]);
  });

  it("is sent when the page is hidden, by a request that outlives the page, and stays gone", async () => {
    const { sent } = await leave();
    await hide();
    expect(sent).toEqual([["leave", "c1"]]);
    const [, init] = vi
      .mocked(fetch)
      .mock.calls.find(([url]) => String(url).endsWith("/crews/c1/me"))!;
    expect(init).toMatchObject({ method: "DELETE", keepalive: true });
    await page!.settle();
    expect(cards()).toEqual(["Book club"]);
    await unsaid("You left Sunday crew.");
  });

  it("is sent on signing out, as the person who left", async () => {
    const { sent, identity } = await leave();
    const token = await identity.getAccessToken();
    await act(() => identity.signOut());
    await page!.settle();
    expect(sent).toEqual([["leave", "c1"]]);
    const [, init] = vi
      .mocked(fetch)
      .mock.calls.find(([url]) => String(url).endsWith("/crews/c1/me"))!;
    expect(init?.headers).toMatchObject({ authorization: `Bearer ${token}` });
  });

  it("is sent before another crew is joined or made", async () => {
    const { sent, page } = await leave();
    await page.press("New crew");
    expect(sent).toEqual([]);
    await page.press("Copy crew link");
    expect(sent).toEqual([
      ["leave", "c1"],
      ["make", {}],
    ]);
  });

  it("a crew of one, made a moment ago, can be left and brought back too", async () => {
    const { page, sent } = await open("/crews/new", [other]);
    await page.press("Copy crew link");
    await page.press("Leave crew…");
    expect(page.text()).toContain("the crew ends when you leave");
    await page.press("Leave crew");
    expect(at()).toBe("/");
    expect(cards()).toEqual(["Book club"]);
    await page.press("Undo");
    expect(cards()).toEqual(["New crew", "Book club"]);
    expect(sent).toEqual([["make", {}]]);
  });

  it("opening the crew's page again is Undo", async () => {
    const { sent } = await leave();
    await goTo("/crews/c1");
    expect(heading()).toBe("Sunday crew");
    await unsaid("You left Sunday crew.");
    await hide();
    expect(sent).toEqual([]);
  });

  it("is sent before an invitation to another crew is answered, whose own invitations are gone", async () => {
    const asks = (invitationId: string, crewId: string, name: string) => ({
      invitationId,
      kind: "crew",
      askedAt: "2026-12-22T20:00:00.000Z",
      toast: true,
      fromGameId: null,
      askedBy: { userId: "theo", name: "Theo", inCrew: true },
      crew: { crewId, name, people: [person("theo")] },
      game: null,
      wait: null,
    });
    const { sent, page } = await leave([crew(), other], {
      "GET /invitations": {
        json: {
          waiting: [
            asks("q1", "c9", "Night owls"),
            asks("q2", "c1", "Sunday crew"),
          ],
          passed: [],
          ended: [],
          notices: [],
        },
      },
      "POST /invitations/q1/join": () => {
        sent.push(["join", "c9"]);
        return { json: { crewId: "c9" } };
      },
    });
    expect(page.text()).toContain("Theo invited you to Night owls");
    expect(page.text()).not.toContain("Theo invited you to Sunday crew");
    await page.press("Join crew");
    expect(sent).toEqual([
      ["leave", "c1"],
      ["join", "c9"],
    ]);
  });

  it("opening the crew's link is Undo", async () => {
    const { sent } = await leave([crew(), other], {
      "GET /crews/link/Zk3_9-abcdefghijklmnop": {
        json: { name: "Sunday crew", people: [], full: false },
      },
    });
    await goTo("/crew/Zk3_9-abcdefghijklmnop");
    await unsaid("You left Sunday crew.");
    await hide();
    expect(sent).toEqual([]);
  });

  it("a refusal brings the crew back, and says so", async () => {
    const { page } = await leave([crew(), other], {
      "DELETE /crews/c1/me": { status: 500, json: {} },
    });
    await hide();
    await page.settle();
    expect(cards()).toEqual(["Sunday crew", "Book club"]);
    expect(page.text()).toContain(
      "Couldn’t leave Sunday crew. Try again from the crew’s page.",
    );
  });

  it("offers to turn off invitations instead, which leaves the reader in", async () => {
    const { page, sent } = await open("/crews/c1", [crew()]);
    await page.press("Leave crew…");
    await page.press("Turn off invitations");
    expect(sent).toEqual([["me", { invitations: "muted" }]]);
    expect(at()).toBe("/crews/c1");
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
  });

  it.each(["muted", "quiet"] as const)(
    "does not offer that when invitations are %s",
    async (invitations) => {
      const { page } = await open("/crews/c1", [
        crew({ you: { invitations, asked: [] } }),
      ]);
      await page.press("Leave crew…");
      expect(page.find("Leave crew")).toBeDefined();
      expect(page.find("Turn off invitations")).toBeUndefined();
    },
  );
});
