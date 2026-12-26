// @vitest-environment happy-dom
// The news: what is said, how it is dealt, and how it stands along the foot of every look.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { show, stubApi } from "../../../../crews/crews.test-util";
import { STEPS, SUITS } from "../../look";
import { LOOK_NAMES, loadLook } from "../..";
import { BLANK, CASES, draw, faultsIn } from "../../looks.test-util";
import { headlineOf, newsOf, storyOf } from "./dealing";
import { NEWS, STORIES } from "./lines";
import type { Story } from "./lines";
import { NewsStrip, STANDS_MS } from "./NewsStrip";

const DEALS = Array.from({ length: 60 }, (_, i) => i * 7_368_787);
const NAMES = Object.keys(STORIES) as Story[];
/** A headline that stands for a second can be read in it. */
const READY_MOST = 31;

let narrow = false;
beforeEach(() => {
  stubApi({});
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      decode = () => Promise.resolve();
    },
  );
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { load: () => Promise.resolve([]) },
  });
  const real = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    query === "(max-width: 47.99rem)"
      ? ({
          matches: narrow,
          addEventListener: () => {},
          removeEventListener: () => {},
        } as unknown as MediaQueryList)
      : real(query),
  );
});
afterEach(() => {
  narrow = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the lines", () => {
  it("keep the rules every joke keeps, and none is there twice", () => {
    const all = [
      ...SUITS.flatMap((suit) => NEWS[suit]),
      ...NAMES.flatMap((name) => Object.values(STORIES[name])),
    ];
    expect(all.flatMap(faultsIn)).toEqual([]);
    expect(new Set(all).size).toBe(all.length);
    // The longest there is room for on the narrowest phone.
    expect(all.filter((line) => line.length > 55)).toEqual([]);
  });
  it("every story ends in something that can be read in the second it stands", () => {
    for (const name of NAMES)
      expect(STORIES[name].ready.length, name).toBeLessThanOrEqual(READY_MOST);
  });
});

describe("the dealing", () => {
  it("opens every step with the next chapter of the wait's one story", () => {
    for (const deal of DEALS)
      for (const step of STEPS) {
        expect(newsOf(step, deal)[0]).toBe(STORIES[storyOf(deal)][step]);
        expect(headlineOf(step, deal)).toBe(newsOf(step, deal)[0]);
      }
    expect(new Set(DEALS.map(storyOf))).toEqual(new Set(NAMES));
  });
  it("says every line of a step once before any again, and none of another story", () => {
    for (const deal of DEALS)
      for (const step of STEPS) {
        const lines = newsOf(step, deal);
        expect(new Set(lines).size).toBe(lines.length);
        expect(NEWS[step].filter((line) => !lines.includes(line))).toEqual([]);
        for (const name of NAMES)
          if (name !== storyOf(deal))
            expect(lines).not.toContain(STORIES[name][step]);
      }
  });
  it("has quiet news only for a step that goes on, never twice in one wait, and none at the end", () => {
    const quiet = (line: string) => NEWS.quiet.includes(line);
    for (const deal of DEALS) {
      const all = STEPS.map((step) => newsOf(step, deal).filter(quiet));
      expect(all.flat().sort()).toEqual([...NEWS.quiet].sort());
      expect(all[STEPS.indexOf("ready")]).toEqual([]);
      expect(all[STEPS.indexOf("over")]).toEqual([]);
      for (const step of STEPS)
        expect(newsOf(step, deal).slice(0, 3).some(quiet)).toBe(false);
    }
  });
  it("is the same for everybody in a room, and another for the next puzzle", () => {
    expect(newsOf("writing", 5)).toEqual(newsOf("writing", 5));
    expect(newsOf("writing", 5)).not.toEqual(newsOf("writing", 6));
  });
});

const headlines = (host: Element): (string | null)[] =>
  [...host.querySelectorAll(".slop-news p:not([data-was])")].map(
    (one) => one.textContent,
  );
const goRound = (host: Element): (string | null)[] =>
  [...host.querySelectorAll(".slop-news span")].map((one) => one.textContent);
const strip = (step: (typeof STEPS)[number], still = false) => (
  <NewsStrip step={step} deal={5} still={still} />
);

describe("the strip", () => {
  it("goes round with all of a step's news where there is room", async () => {
    const page = await show(strip("writing"));
    const lines = newsOf("writing", 5);
    expect(goRound(page.host)).toEqual([...lines, ...lines]);
    await page.close();
  });
  it("has one headline at a time on a phone, and then the next", async () => {
    narrow = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const page = await show(strip("over"));
    for (const line of newsOf("over", 5).slice(0, 4)) {
      expect(goRound(page.host)).toEqual([]);
      expect(headlines(page.host)).toEqual([line]);
      await act(() => vi.advanceTimersByTimeAsync(STANDS_MS + 1));
    }
    await page.close();
  });
  it("stands on one short headline on a phone once the puzzle is ready", async () => {
    narrow = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const page = await show(strip("ready"));
    for (let i = 0; i < 2; i += 1) {
      expect(goRound(page.host)).toEqual([]);
      expect(headlines(page.host)).toEqual([headlineOf("ready", 5)]);
      await act(() => vi.advanceTimersByTimeAsync(STANDS_MS + 1));
    }
    await page.close();
  });
  it("goes round once the puzzle is ready where there is room, so more than the story is seen", async () => {
    const page = await show(strip("ready"));
    const lines = newsOf("ready", 5);
    expect(goRound(page.host)).toEqual([...lines, ...lines]);
    await page.close();
  });
  it.each([false, true])(
    "with less motion has one headline for each step and never changes, on a phone: %s",
    async (phone) => {
      narrow = phone;
      vi.useFakeTimers({ shouldAdvanceTime: true });
      for (const step of STEPS) {
        const page = await show(strip(step, true));
        await act(() => vi.advanceTimersByTimeAsync(3 * STANDS_MS));
        expect(goRound(page.host)).toEqual([]);
        expect(headlines(page.host)).toEqual([headlineOf(step, 5)]);
        await page.close();
      }
    },
  );
});

describe("the foot of a waiting room", () => {
  it.each(LOOK_NAMES as readonly string[])(
    "has the news in the look %s at every stage, and a screen reader hears none of it",
    async (name) => {
      const look = await loadLook(name);
      for (const one of CASES) {
        const { art, rest } = await draw(one, { look });
        const strips = art.filter((a) => a.querySelector(".slop-news"));
        expect(strips, one.name).toHaveLength(1);
        expect(strips[0]!.getAttribute("data-at")).toBe("foot");
        expect(strips[0]!.getAttribute("aria-hidden")).toBe("true");
        expect(rest).not.toContain("slop-news");
      }
    },
  );
  it("goes with the art, so the room itself never has it", async () => {
    const { art } = await draw(CASES[0]!, { look: BLANK, art: "gone" });
    expect(art).toEqual([]);
  });
});
