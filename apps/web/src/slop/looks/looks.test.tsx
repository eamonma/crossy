// @vitest-environment happy-dom
// Every look in the list, held to the rules at every stage of a wait (looks.test-util.tsx), and the way a
// look comes onto a page or does not.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { show, stubApi } from "../../crews/crews.test-util";
import type { Deck, Look } from "./look";
import { loadLook, LOOK_NAMES, lookFor } from "./index";
import { BLANK, CASES, draw, faultsOf } from "./looks.test-util";
import { nextScene, SCENE_MS, scenesFrom, useScenes } from "./scenes";
import { useLook } from "./useLook";
import { visitId } from "./visit";

beforeEach(() => {
  stubApi({});
  // Neither is there in a test, and both have come.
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
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe.each(LOOK_NAMES as readonly string[])("the look %s", (name) => {
  it(
    "keeps the rules at every stage of a wait",
    { timeout: 60_000 },
    async () => {
      expect(await faultsOf(await loadLook(name, "room"))).toEqual([]);
    },
  );
  it("draws the same thing twice for one ask", async () => {
    const look = await loadLook(name, "room");
    const twice: string[][] = [];
    for (let i = 0; i < 2; i += 1)
      twice.push(
        (await draw(CASES[9]!, { look })).art.map((one) => one.innerHTML),
      );
    expect(twice[0]).toEqual(twice[1]);
  });
});

describe("the rules find", () => {
  const cards = (...some: string[]) =>
    Array.from({ length: 8 }, (_, i) => some[i] ?? `Card ${i} of ${some[0]}`);
  const deck = (over: Partial<Deck> = {}): Deck => ({
    ahead: cards("a"),
    finding: cards("b"),
    placing: cards("c"),
    writing: cards("d"),
    checking: cards("e"),
    ready: cards("f"),
    over: cards("g"),
    quiet: cards("h"),
    ...over,
  });
  const room = (Window: Look["room"]["Window"]): Look => ({
    ...BLANK,
    room: { ...BLANK.room, Window },
  });

  it("nothing in a look with nothing in it", async () =>
    expect(await faultsOf(BLANK)).toEqual([]));

  it.each([
    [
      "a button in the art",
      room(() => <button type="button">Buy</button>),
      /can be pressed/,
    ],
    [
      "a joke that comes too soon",
      {
        ...room(() => <p>Ta-da!</p>),
        decks: { seals: deck({ ready: cards("Ta-da!") }) },
      },
      /“ta-da!”, which is not so yet/,
    ],
    [
      "a card that points at nothing",
      { ...BLANK, decks: { seals: deck({ finding: cards("Look at|this") }) } },
      /says “this”/,
    ],
    [
      "too few cards",
      { ...BLANK, decks: { seals: deck({ over: ["Oh well"] }) } },
      /over: fewer than 8 cards/,
    ],
  ] as const)("%s", async (_, look, fault) => {
    expect((await faultsOf(look as Look)).join("\n")).toMatch(fault);
  });

  it("kept words never reach a look, whoever typed them", async () => {
    const seen = new Set<string | null>();
    const look = room(({ words, kept }) => {
      if (kept) seen.add(words);
      return null;
    });
    for (const one of CASES) await draw(one, { look });
    expect([...seen]).toEqual([null]);
  });
});

describe("the scenes of a wait", () => {
  it("somebody who comes in late finds the steps before, and nothing of the ones to come", () => {
    const steps = scenesFrom("writing").map(({ step }) => step);
    expect(new Set(steps)).toEqual(new Set(["finding", "placing", "writing"]));
    expect(scenesFrom("writing").filter(({ before }) => !before)).toHaveLength(
      1,
    );
    expect(scenesFrom("ahead")).toHaveLength(1);
    expect(scenesFrom("over")).toHaveLength(1);
  });

  it("a step that goes on long turns to its quiet cards, and never says so", () => {
    let scenes = scenesFrom("finding");
    for (let i = 0; i < 6; i += 1) scenes = nextScene(scenes, "finding");
    expect(scenes.map(({ suit }) => suit)).toEqual([
      "finding",
      "finding",
      "finding",
      "quiet",
      "finding",
      "quiet",
      "finding",
    ]);
    expect(new Set(scenes.map(({ step }) => step))).toEqual(
      new Set(["finding"]),
    );
  });

  it("a step nobody saw leaves something, and what is there is never taken away", () => {
    const was = scenesFrom("finding");
    const now = nextScene(was, "checking");
    expect(now.slice(0, was.length)).toEqual(was);
    expect(now.map(({ step }) => step)).toEqual([
      "finding",
      "placing",
      "writing",
      "checking",
    ]);
  });

  it("stop while the tab is hidden and with less motion, and start again for another ask", async () => {
    let seen: DocumentVisibilityState = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => seen);
    let count = 0;
    let set: (to: { ask: string; still: boolean }) => void = () => {};
    const { useState } = await import("react");
    function Counts() {
      const [on, setOn] = useState({ ask: "a1", still: false });
      set = setOn;
      count = useScenes(on.ask, "finding", on.still).length;
      return null;
    }
    const page = await show(<Counts />);
    vi.useFakeTimers();
    const wait = async () => {
      for (let i = 0; i < 2; i += 1)
        await act(() => vi.advanceTimersByTimeAsync(SCENE_MS + 1));
    };
    const look = (to: DocumentVisibilityState) =>
      act(async () => {
        seen = to;
        document.dispatchEvent(new Event("visibilitychange"));
      });
    await look("hidden");
    await look("visible");
    await wait();
    expect(count).toBe(3);
    await look("hidden");
    await wait();
    expect(count).toBe(3);
    await look("visible");
    await act(async () => set({ ask: "a2", still: true }));
    await wait();
    expect(count).toBe(1);
    vi.useRealTimers();
    await page.close();
  });
});

describe("how a page gets its look", () => {
  it("a look asked for by name, and only one there is", () => {
    for (const name of LOOK_NAMES as readonly string[])
      expect(lookFor("a1", name)).toBe(name);
    expect(lookFor("a1", "nothing")).toBe(lookFor("a1", null));
    expect(lookFor("a1", "toString")).toBe(lookFor("a1", null));
  });

  it("a visit keeps its id over a reload, and another tab has another", () => {
    sessionStorage.clear();
    const id = visitId();
    expect(id).toMatch(/^[0-9a-f]{24}$/);
    expect(visitId()).toBe(id);
    expect(sessionStorage.getItem("crossy-slop-visit")).toBe(id);
  });

  it.runIf(LOOK_NAMES.length > 0)(
    "art that does not come leaves the page as it is",
    async () => {
      vi.stubGlobal(
        "Image",
        class {
          decode = () => Promise.reject(new Error("no"));
        },
      );
      const seen: string[] = [];
      function Page() {
        const { look, soon } = useLook("a1", "room", null);
        seen.push(look !== null ? "dressed" : soon ? "soon" : "plain");
        return null;
      }
      const page = await show(<Page />);
      await vi.waitFor(() => expect(seen.at(-1)).toBe("plain"));
      expect(seen).not.toContain("dressed");
      await page.close();
    },
  );
});
