// @vitest-environment happy-dom
// Every way to New game, through the app itself: where each button goes and what the page opens on. No
// button on the way starts anything.
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { crew, maya, show, stubApi } from "../crews/crews.test-util";
import type { Answers, Screen } from "../crews/crews.test-util";

const puzzle = (puzzleId: string, title: string, minute: number) => ({
  puzzleId,
  createdAt: `2026-12-20T10:${minute}:00.000Z`,
  rows: 1,
  cols: 3,
  features: null,
  title,
  author: null,
  mask: ["..#"],
});
const puzzles = [
  puzzle("p1", "Second Breakfast", 50),
  puzzle("p2", "Slow Burn", 40),
  puzzle("p3", "Low Tide", 30),
  puzzle("p4", "Odd Socks", 20),
  puzzle("p5", "Elbow Room", 10),
];

let page: Screen | null = null;
afterEach(async () => {
  await page?.close();
  page = null;
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

async function open(path: string, answers: Answers = {}) {
  const { calls } = stubApi({
    "GET /games": { json: { games: [], nextBefore: null } },
    "GET /crews": { json: { crews: [crew()] } },
    "GET /crews/c1": {
      json: { crew: crew(), link: null, games: [], nextBefore: null },
    },
    "GET /invitations": {
      json: { waiting: [], passed: [], ended: [], notices: [] },
    },
    "GET /puzzles": { json: { puzzles } },
    ...answers,
  });
  window.history.replaceState({}, "", path);
  page = await show(
    <App
      config={{
        supabaseUrl: "",
        supabasePublishableKey: "",
        apiBase: "https://api.test",
        guestsEnabled: false,
      }}
      identity={maya()}
    />,
  );
  return { page, calls };
}
const heading = () => document.querySelector("form h1")?.textContent;
const here = () => window.location.pathname + window.location.search;

describe("the ways to New game", () => {
  it("the sidebar's button opens on the newest puzzle", async () => {
    const { page, calls } = await open("/");
    await page.press("New game");
    expect(here()).toBe("/new");
    expect(heading()).toBe("Second Breakfast");
    expect(calls).not.toContain("POST /games");
  });

  it("a cover's button, and a row's under the covers, open with the puzzle chosen", async () => {
    for (const [at, id, title] of [
      [1, "p2", "Slow Burn"],
      [4, "p5", "Elbow Room"],
    ] as const) {
      const { page: shown, calls } = await open("/puzzles");
      const buttons = [
        ...document.querySelectorAll<HTMLElement>("main button, div button"),
      ].filter(
        (one) => one.textContent === "New game" && one.dataset["size"] === "sm",
      );
      await shown.press(buttons[at]!);
      expect(here()).toBe(`/new?puzzle=${id}`);
      expect(heading()).toBe(title);
      expect(calls).not.toContain("POST /games");
      await shown.close();
      page = null;
    }
  });

  it("a puzzle the browser extension added opens with the puzzle chosen", async () => {
    const { page } = await open("/puzzles?play=p3");
    const [lead] = [
      ...document.querySelectorAll<HTMLElement>("section button"),
    ].filter((one) => one.textContent === "New game");
    await page.press(lead!);
    expect(here()).toBe("/new?puzzle=p3");
    expect(heading()).toBe("Low Tide");
  });
});
