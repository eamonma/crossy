// @vitest-environment happy-dom
// The plan through the app (PROTOCOL.md section 12f): the section of Settings, the account menu, the card for a
// new plan, and an account with nothing that is counted, which asks for nothing and is shown nothing.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Usage } from "@crossy/protocol";
import { App } from "../App";
import { show, stubApi } from "../crews/crews.test-util";
import type { Answers, Screen } from "../crews/crews.test-util";
import type { Identity } from "../identity";
import { MASK, signedInAs } from "../slop/slop.test-util";
import { CLOSE, deluxe, free, USAGE } from "./plan.test-util";

const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
  turnstileSiteKey: "k",
};
const NOW = new Date(2027, 0, 15, 12, 0);
const GAME = "0b8e2f52-6a51-4c80-9c9c-0d6b0f4c1a11";
const made = (title: string | null, gameId = GAME) => ({
  gameId,
  title,
  mask: MASK,
});

let page: Screen | null = null;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  localStorage.clear();
});
afterEach(async () => {
  await page?.close();
  page = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open(
  path: string,
  usage: Usage | (() => object),
  { identity = signedInAs("mara"), answers = {} as Answers } = {},
): Promise<{ page: Screen; calls: string[] }> {
  const { calls } = stubApi({
    "GET /games": { json: { games: [] } },
    [USAGE]: typeof usage === "function" ? usage : { json: usage },
    [CLOSE]: { status: 204 },
    ...answers,
  });
  window.history.replaceState({}, "", path);
  page = await show(<App config={CONFIG} identity={identity as Identity} />);
  await page.settle();
  return { page, calls };
}
const section = () => document.getElementById("plan");
const card = () => document.querySelector("[data-testid=plan-card]");
const squares = () => [
  ...document.querySelectorAll<HTMLElement>(".plan-places > li"),
];
async function look(): Promise<void> {
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page!.settle();
}

describe("Your plan in Settings", () => {
  it("after Profile: the plan, what is left, when the count resets, and a square for each", async () => {
    const { page } = await open(
      "/settings",
      free({
        left: 1,
        resetsAt: new Date(2027, 1, 12, 10, 10).toISOString(),
        lastUsedAt: new Date(2027, 0, 13, 10, 10).toISOString(),
        puzzles: [made("Coo d'État")],
      }),
    );
    const sections = [...document.querySelectorAll("[id]")].map(
      (one) => one.id,
    );
    expect(sections.indexOf("profile")).toBeLessThan(sections.indexOf("plan"));
    expect(sections.indexOf("plan")).toBeLessThan(
      sections.indexOf("reactions"),
    );
    const text = section()!.textContent!;
    for (const words of [
      "Regular",
      "Slop puzzles",
      "1 left",
      "2 a month. Resets February 12",
    ])
      expect(text).toContain(words);
    expect(squares()).toHaveLength(2);
    // The open one is Regular's: a square and no ring. Nobody is read a square with nothing in it.
    expect(document.querySelector(".plan-ring")).toBeNull();
    expect(squares()[1]!.getAttribute("aria-hidden")).toBe("true");
    expect(
      [...document.querySelectorAll("nav[aria-label='On this page'] a")]
        .slice(0, 3)
        .map((link) => link.textContent),
    ).toEqual(["Profile", "Plan", "Reactions"]);

    await page.press("Open Coo d'État");
    expect(window.location.pathname).toBe(`/game/${GAME}`);
  });

  it("Deluxe: its own letters, spoken as its name, a ring for each open square and a black one for a puzzle that never was", async () => {
    await open(
      "/settings",
      deluxe({
        left: 2,
        resetsAt: new Date(2027, 0, 16, 10, 10).toISOString(),
        puzzles: [made("Coo d'État"), made(null, "g2")],
      }),
    );
    expect(section()!.textContent).toMatch(
      /^Your planDeluxeSlop puzzles2 left/,
    );
    expect(section()!.textContent).toContain("5 a day. Resets tomorrow at ");
    expect(squares()).toHaveLength(5);
    expect(document.querySelectorAll(".plan-places [data-used]")).toHaveLength(
      1,
    );
    expect(document.querySelectorAll(".plan-places .plan-ring")).toHaveLength(
      2,
    );
    expect(page!.find("Open Untitled")).toBeDefined();
    // A title says what its owner typed, and analytics reads none.
    expect(document.querySelector(".plan-places")!.className).toContain(
      "ph-no-capture",
    );
  });

  it("a bar past ten in a window, and for a thing that makes no puzzles", async () => {
    for (const limit of [{ count: 30, left: 12 }, { puzzles: null }]) {
      await open("/settings", deluxe(limit));
      expect(document.querySelector(".plan-bar")).not.toBeNull();
      expect(squares()).toEqual([]);
      await page!.close();
    }
  });

  it("could not be loaded: says so, and loads again when pressed", async () => {
    let up = false;
    const { page } = await open("/settings", () =>
      up ? { json: free() } : { status: 500, json: {} },
    );
    expect(section()!.textContent).toContain("Couldn’t load your plan.");
    up = true;
    await page.press("Try again");
    expect(section()!.textContent).toContain("2 left");
  });

  it("the count comes back while the page is open, once anyone looks", async () => {
    const resetsAt = new Date(2027, 0, 15, 12, 5).toISOString();
    await open("/settings", () => ({
      json:
        Date.now() < Date.parse(resetsAt)
          ? deluxe({ left: 0, resetsAt })
          : deluxe(),
    }));
    expect(section()!.textContent).toContain("None left");
    vi.setSystemTime(Date.parse(resetsAt));
    await look();
    expect(section()!.textContent).toContain("5 left");
  });
});

describe("with nothing that is counted", () => {
  it("an account without Slop, and a guest, ask for no plan and are shown none", async () => {
    for (const identity of [
      signedInAs("mara", { features: [] }),
      signedInAs("mara", { guest: true }),
    ]) {
      const { calls } = await open("/settings", deluxe({}, { card: true }), {
        identity,
      });
      expect(calls).not.toContain(USAGE);
      expect(section()).toBeNull();
      expect(card()).toBeNull();
      await page!.close();
    }
  });

  it("no limit is no plan on any screen", async () => {
    await open("/settings", { plan: "deluxe", limits: [], card: false });
    expect(section()).toBeNull();
    expect(
      document.querySelector("nav[aria-label='On this page']")!.textContent,
    ).not.toContain("Plan");
  });
});

describe("the account menu", () => {
  const menu = async (): Promise<string> => {
    const trigger = document.querySelector<HTMLElement>(
      "[data-slot=dropdown-menu-trigger]",
    )!;
    await act(async () => {
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    await page!.settle();
    return document.querySelector("[role=menu]")!.textContent!;
  };

  it("says Deluxe beside Settings, and nothing of Regular", async () => {
    await open("/", deluxe());
    expect(await menu()).toContain("SettingsDeluxe");
    await page!.close();
    await open("/", free());
    expect(await menu()).toMatch(/Settings(?!Regular)/);
    expect(document.body.textContent).not.toContain("Regular");
  });

  it("says nothing of a plan in a room", async () => {
    await open(`/game/${GAME}`, deluxe({}, { card: true }));
    await page!.settle();
    expect(document.body.textContent).not.toContain("Deluxe");
    expect(card()).toBeNull();
  });
});

describe("the card for a new plan", () => {
  it("stands on the page until it is closed, for every device", async () => {
    const { page, calls } = await open("/", deluxe({}, { card: true }));
    expect(card()!.textContent).toBe(
      "Your plan is now Deluxe5 Slop puzzles a day",
    );
    expect(card()!.closest("[role=status]")).not.toBeNull();
    await page.press("Puzzles");
    expect(card()).not.toBeNull();
    expect(calls).not.toContain(CLOSE);
    // The API still says so to whatever was asked before the press.
    await page.press("Close");
    expect(card()).toBeNull();
    expect(calls.filter((call) => call === CLOSE)).toHaveLength(1);
    await page.press("Crossy home");
    expect(card()).toBeNull();
  });

  it("goes when another device has closed it, on coming back to the page", async () => {
    let there = true;
    await open("/", () => ({ json: deluxe({}, { card: there }) }));
    expect(card()).not.toBeNull();
    there = false;
    vi.setSystemTime(NOW.getTime() + 61_000);
    await look();
    expect(card()).toBeNull();
  });

  it("Settings says the same, so opening Settings closes it", async () => {
    const { calls } = await open("/settings", deluxe({}, { card: true }));
    expect(card()).toBeNull();
    expect(calls.filter((call) => call === CLOSE)).toHaveLength(1);
  });

  it("is there for nobody else", async () => {
    await open("/", deluxe());
    expect(card()).toBeNull();
  });
});
