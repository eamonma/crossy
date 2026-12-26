// @vitest-environment happy-dom
// Asking for a puzzle on the poster, which is the text box: the words, Next, and then the choices and Make.
// Whom a puzzle is asked for (PROTOCOL.md section 12d, "A puzzle being made") is the same on a phone and on a
// wide screen.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { crew, person, show, stubApi } from "../crews/crews.test-util";
import type { Answers, Screen } from "../crews/crews.test-util";
import { createMockIdentity } from "../identity";
import { free, USAGE } from "../plan/plan.test-util";
import { dropDraft } from "./draft";
import { EXAMPLES } from "./poster/examples";
import { AIR } from "./poster/setting";
import { typeset } from "./say";
import { ROOM, signedInAs, TOKEN, waiting } from "./slop.test-util";

const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
  turnstileSiteKey: "k",
};
const LOADS = { timeout: 20_000 };
const MAKE = "Make the puzzle";
const ASK = "POST /slop/rooms";
const who = () => signedInAs("maya", { features: ["slop", "crews"] });
const others = crew({
  crewId: "c2",
  name: null,
  people: [person("maya", { slot: 1 }), person("ines", { slot: 2 })],
});
const CREWS: Answers = { "GET /crews": { json: { crews: [crew(), others] } } };

let page: Screen | null = null;
let phone = false;
beforeEach(() => {
  dropDraft();
  localStorage.clear();
  const real = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    query === "(max-width: 47.99rem)" || query === "(pointer: fine)"
      ? ({
          matches: query.includes("width") ? phone : !phone,
          addEventListener: () => {},
          removeEventListener: () => {},
        } as unknown as MediaQueryList)
      : real(query),
  );
});
afterEach(async () => {
  await page?.close();
  page = null;
  phone = false;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open(path: string, answers: Answers = {}, identity = who()) {
  const sent: unknown[] = [];
  const wait = waiting({ words: "shrimp law" });
  const { calls } = stubApi({
    "GET /games": { json: { games: [] } },
    ...CREWS,
    [ASK]: (body) => {
      sent.push(body);
      return { status: 201, json: wait };
    },
    [`GET /slop/rooms/${ROOM}`]: { json: wait },
    ...answers,
  });
  window.history.replaceState({}, "", path);
  page = await show(<App config={CONFIG} identity={identity} />);
  await vi.waitFor(async () => {
    await page!.settle();
    if (field() === null) throw new Error("still loading");
  }, LOADS);
  return { page, calls, sent };
}
const field = () => document.querySelector("textarea");
async function type(words: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(field(), words);
    field()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const press = (key: string, on: Element = field()!) =>
  act(async () => {
    on.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
const enter = () => press("Enter");
async function openMenu(button: HTMLElement): Promise<void> {
  await act(async () => {
    button.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
    );
  });
  await page!.settle();
}
/** Opens a menu and presses what it is called there. */
async function choose(menu: RegExp, choice: string): Promise<void> {
  const button = page!.find(menu)!;
  await openMenu(button);
  const items = [
    ...document.querySelectorAll<HTMLElement>("[role=menuitemradio]"),
  ];
  await page!.press(
    items.find((one) => one.querySelector("b")?.textContent === choice)!,
  );
}
const offered = () =>
  [...document.querySelectorAll("[role=menuitemradio] b")].map(
    (one) => one.textContent,
  );
const WHO = /^Who the puzzle is for: /;
const chosen = () => page!.find(WHO)?.getAttribute("aria-label");
const switchSays = () => {
  const it = page!.host.querySelector("[role=switch]")!;
  return [
    page!.host.querySelector(`label[for="${it.id}"]`)!.textContent,
    it.getAttribute("aria-checked"),
  ];
};
const refused = (status: number, error: string) => ({
  status,
  json: { error, message: "" },
});

describe.each([
  ["a wide screen", false],
  ["a phone", true],
])("whom a puzzle is for, on %s", (_, onPhone) => {
  beforeEach(() => {
    phone = onPhone;
  });
  const typed = async (words: string): Promise<void> => {
    await type(words);
    await page!.press("Next");
  };

  it("just the person asking, until they choose a crew: asking a crew notifies its people", async () => {
    const { page, sent } = await open("/slop");
    await typed("shrimp law");
    expect(chosen()).toBe("Who the puzzle is for: Just me");
    expect(switchSays()).toEqual(["Show the prompt to friends", "true"]);
    await page.press(MAKE);
    expect(sent).toEqual([{ words: "shrimp law", size: 15, level: "medium" }]);
    expect(window.location.pathname).toBe(`/slop/${TOKEN}`);
  });

  it("a crew that is chosen is asked with it, and the switch names the crew", async () => {
    const { page, sent } = await open("/slop");
    await typed("shrimp law");
    await choose(WHO, "Sunday crew");
    expect(chosen()).toBe("Who the puzzle is for: Sunday crew");
    expect(switchSays()[0]).toBe("Show the prompt to Sunday crew");
    await page.press(page.host.querySelector<HTMLElement>("[role=switch]")!);
    await page.press(MAKE);
    expect(sent).toEqual([
      {
        words: "shrimp law",
        size: 15,
        level: "medium",
        wordsPrivate: true,
        crewId: "c1",
      },
    ]);
  });

  it("lists every crew by name, a crew nobody named by its people, and Just me after them", async () => {
    await open("/slop");
    await typed("shrimp law");
    await openMenu(page!.find(WHO)!);
    expect(offered()).toEqual(["Sunday crew", "Ines", "Just me"]);
  });

  it("the crew whose page led here is chosen from the start", async () => {
    const { page, sent } = await open("/slop?crew=c1");
    await typed("shrimp law");
    expect(chosen()).toBe("Who the puzzle is for: Sunday crew");
    await page.press(MAKE);
    expect(sent).toEqual([expect.objectContaining({ crewId: "c1" })]);
  });

  it("asks no crew whose name is not on the screen", async () => {
    for (const [path, answers] of [
      ["/slop?crew=gone", {}],
      ["/slop?crew=c1", { "GET /crews": { status: 500 } }],
    ] as const) {
      const { page, sent } = await open(path, answers);
      await typed("shrimp law");
      await page.press(MAKE);
      expect(sent).toEqual([
        { words: "shrimp law", size: 15, level: "medium" },
      ]);
      await page.close();
    }
  });

  it("offers nothing to choose without a crew, and asks nothing for an account without crews", async () => {
    await open("/slop", { "GET /crews": { json: { crews: [] } } });
    await typed("shrimp law");
    expect(page!.find(WHO)).toBeUndefined();
    await page!.close();
    const { calls } = await open("/slop?crew=c1", {}, signedInAs("maya"));
    await typed("shrimp law");
    expect(page!.find(WHO)).toBeUndefined();
    expect(calls).not.toContain("GET /crews");
  });

  it("a crew the person has left since: said, and the crews are read again", async () => {
    let gone = false;
    const { page, calls } = await open("/slop?crew=c1", {
      "GET /crews": () => ({
        json: { crews: gone ? [others] : [crew(), others] },
      }),
      [ASK]: () => {
        gone = true;
        return refused(404, "CREW_NOT_FOUND");
      },
    });
    await typed("shrimp law");
    await page.press(MAKE);
    expect(page.text()).toContain(
      "Crossy can’t find the crew. Choose who the puzzle is for.",
    );
    expect(chosen()).toBe("Who the puzzle is for: Just me");
    expect(calls.filter((call) => call === "GET /crews")).toHaveLength(2);
    expect(field()!.value).toBe("shrimp law");
  });

  it("a crew asked too often reads as the crew's limit, and one person's as their own", async () => {
    const often = { [ASK]: refused(429, "RATE_LIMITED") };
    const { page } = await open("/slop?crew=c1", often);
    await typed("shrimp law");
    await page.press(MAKE);
    expect(page.text()).not.toContain("You’ve asked for a lot of puzzles.");
    const said = page.host.querySelector("[role=alert]")!.textContent;
    // Another choice takes back what was said of the last one.
    await choose(WHO, "Just me");
    expect(page.host.querySelector("[role=alert]")).toBeNull();
    await page.press(MAKE);
    expect(page.text()).toContain("You’ve asked for a lot of puzzles.");
    expect(said).toMatch(/crew/);
  });
});

describe.each([
  ["a wide screen", false],
  ["a phone", true],
])("the empty field, on %s", (_, onPhone) => {
  it("shows one example, says to a screen reader that it is one, and has none once there are words", async () => {
    phone = onPhone;
    const { page } = await open("/slop");
    // A phone's poster has the example until the field is pressed, and nothing here has pressed it.
    const cast = () =>
      page.host.querySelector(".sp-cast > b")!.textContent!.replace("​", "");
    const shown = cast();
    expect(EXAMPLES.map(typeset)).toContain(shown);
    expect(field()!.getAttribute("aria-label")).toBe(
      "What should the puzzle be about?",
    );
    expect(field()!.placeholder).toBe(`For example, ${shown}`);
    expect(field()!.value).toBe("");
    // The letters are faint, so they have air between them; what is typed is as it was.
    const air = () =>
      page.host.querySelector<HTMLElement>(".sp-cast")!.style.letterSpacing;
    expect(air()).toBe(`${AIR}em`);
    await type("shrimp law");
    expect(cast()).toBe("shrimp law");
    expect(air()).toBe("");
  });
});

describe("the poster on a phone", () => {
  beforeEach(() => {
    phone = true;
  });
  const next = () => page!.find("Next") as HTMLButtonElement | undefined;

  it("has the words and Next, and nothing else in the way", async () => {
    const { page } = await open("/slop");
    expect(next()!.disabled).toBe(true);
    expect(page.find(MAKE)).toBeUndefined();
    expect(page.host.querySelector("[role=switch]")).toBeNull();
    expect(page.text()).toContain("AI writes the puzzle from your words.");
    await type("shrimp law");
    expect(next()!.disabled).toBe(false);
    expect(page.text()).not.toContain("AI writes the puzzle from your words.");
    expect(page.find(MAKE)).toBeUndefined();
  });

  it("casts what is typed, whole, where it is typed", async () => {
    const { page } = await open("/slop");
    await type("shrimp law");
    for (const layer of page.host.querySelectorAll(".sp-cast > :is(i, b)"))
      expect(layer.textContent!.replace("​", "")).toBe("shrimp law");
  });

  it("Next, or Enter, leads to the choices, each of them once; pressing the words leads back", async () => {
    const { page } = await open("/slop");
    await type("shrimp law");
    await enter();
    expect(next()).toBeUndefined();
    // The keyboard goes with the field's focus.
    expect(document.activeElement).toBe(page.host.querySelector("form"));
    for (const name of [WHO, /^Size: 15 × 15$/, /^Difficulty: Medium$/, MAKE])
      expect(page.find(name)).toBeDefined();
    expect(page.host.querySelectorAll("[role=switch]")).toHaveLength(1);
    await act(async () => field()!.focus());
    expect(next()).toBeDefined();
    expect(page.find(MAKE)).toBeUndefined();
    expect(field()!.value).toBe("shrimp law");
  });

  it("sends the size and the difficulty that were chosen", async () => {
    const { page, sent } = await open("/slop");
    await type("shrimp law");
    await page.press("Next");
    await choose(/^Size/, "9 × 9");
    await choose(/^Difficulty/, "Hard");
    await page.press(MAKE);
    expect(sent).toEqual([{ words: "shrimp law", size: 9, level: "hard" }]);
  });

  it("words that cannot be taken: why, over the keyboard, and no way on", async () => {
    const { page, calls } = await open("/slop");
    await type("a");
    await page.press("Next");
    expect(page.text()).toContain("Type at least 3 characters.");
    expect(page.find(MAKE)).toBeUndefined();
    await type("ab");
    expect(page.text()).not.toContain("Type at least 3 characters.");
    await type("x".repeat(141));
    expect(page.text()).toContain("141 of 140 characters");
    expect(page.text()).toContain("Use 140 characters or fewer.");
    await enter();
    expect(page.find(MAKE)).toBeUndefined();
    expect(calls).not.toContain(ASK);
  });

  it("three ways to say more of one or two words, once the typing has stopped", async () => {
    const { page } = await open("/slop");
    await type("ham");
    expect(page.find("ham with…")).toBeUndefined();
    await vi.waitFor(
      async () => {
        await page.settle();
        expect(page.find("ham with…")).toBeDefined();
      },
      { timeout: 3000 },
    );
    await page.press("ham in…");
    expect(field()!.value).toBe("ham in ");
    expect(page.find("ham with…")).toBeUndefined();
  });

  it("with none left: when the count resets, and nothing to type or press", async () => {
    const resetsAt = new Date(Date.now() + 3 * 60 * 60_000).toISOString();
    const { page } = await open("/slop", {
      [USAGE]: { json: free({ left: 0, resetsAt }) },
    });
    expect(page.text()).toContain("No Slop puzzles left.");
    expect(field()!.readOnly).toBe(true);
    expect(next()!.disabled).toBe(true);
    // No price, and no way to a plan.
    expect(page.text()).not.toMatch(/deluxe|upgrade|plan/i);
  });

  it("a no from the server keeps the words and the choices, and says why once", async () => {
    const { page } = await open("/slop", {
      [ASK]: refused(503, "SLOP_BUSY"),
    });
    await type("shrimp law");
    await page.press("Next");
    await page.press(MAKE);
    expect(page.host.querySelectorAll("[role=alert]")).toHaveLength(1);
    expect(page.text()).toContain("Slop has too many puzzles to make.");
    expect(field()!.value).toBe("shrimp law");
    expect((page.find(MAKE) as HTMLButtonElement).disabled).toBe(false);
  });

  it("an account without Slop has none of it", async () => {
    stubApi({ "GET /games": { json: { games: [] } }, ...CREWS });
    window.history.replaceState({}, "", "/slop");
    page = await show(
      <App
        config={CONFIG}
        identity={createMockIdentity({
          initialSession: {
            userId: "maya",
            displayName: "Maya",
            isAnonymous: false,
            avatarUrl: null,
          },
        })}
      />,
    );
    expect(field()).toBeNull();
  });
});

describe("the poster on a wide screen", () => {
  const next = () => page!.find("Next") as HTMLButtonElement | undefined;
  const named = (one: Element): string =>
    one.getAttribute("aria-label") ??
    page!.host.querySelector(`label[for="${one.id}"]`)?.textContent ??
    one.textContent!;

  it("has the words, Next and the way out, and no picture to press", async () => {
    const { page } = await open("/slop?look=camera");
    expect(document.activeElement).toBe(field());
    expect(next()!.disabled).toBe(true);
    expect(page.find(MAKE)).toBeUndefined();
    expect(page.host.querySelector("[role=switch]")).toBeNull();
    expect(
      [...page.host.querySelectorAll("button, a")].map((one) => named(one)),
    ).toEqual(["Leave Slop", "Next"]);
    expect(page.host.querySelector("h1")!.textContent).toBe("Slop");
    await type("shrimp law");
    expect(next()!.disabled).toBe(false);
  });

  it("Next opens the plate and goes to it: whom for, size, difficulty, the switch, then Make", async () => {
    const { page } = await open("/slop");
    await type("shrimp law");
    await enter();
    expect(next()).toBeUndefined();
    expect(document.activeElement).toBe(page.find(WHO));
    const after = [
      ...page.host.querySelectorAll<HTMLElement>("textarea, button"),
    ].map(named);
    expect(after).toEqual([
      "Leave Slop",
      "What should the puzzle be about?",
      "Who the puzzle is for: Just me",
      "Size: 15 × 15",
      "Difficulty: Medium",
      "Show the prompt to friends",
      MAKE,
    ]);
  });

  it("Escape leads back to the words, and the plate stays open while they change", async () => {
    const { page, sent } = await open("/slop");
    await type("shrimp law");
    await enter();
    await press("Escape", document.activeElement!);
    expect(document.activeElement).toBe(field());
    expect(page.find(MAKE)).toBeDefined();
    await type("crab law");
    expect(page.find(MAKE)).toBeDefined();
    await enter();
    expect(document.activeElement).toBe(page.find(WHO));
    expect(sent).toEqual([]);
    await page.press(MAKE);
    expect(sent).toEqual([{ words: "crab law", size: 15, level: "medium" }]);
  });

  it("Escape on an open list closes the list, and the choice stays where it was", async () => {
    const { page } = await open("/slop");
    await type("shrimp law");
    await enter();
    await openMenu(page.find(WHO)!);
    expect(offered()).not.toEqual([]);
    await press("Escape", document.activeElement!);
    await page.settle();
    expect(offered()).toEqual([]);
    expect(document.activeElement).not.toBe(field());
    expect(chosen()).toBe("Who the puzzle is for: Just me");
  });

  it("a list lies across, under the plate and off the words, and the arrows go along it", async () => {
    const { page } = await open("/slop");
    await type("shrimp law");
    await enter();
    await openMenu(page.find(WHO)!);
    const list = document.querySelector("[role=menu]")!;
    expect(list.getAttribute("aria-orientation")).toBe("horizontal");
    const on = () =>
      document.activeElement!.querySelector("b")?.textContent ?? null;
    await press("ArrowRight", document.activeElement!);
    expect(on()).toBe("Sunday crew");
    await press("ArrowRight", document.activeElement!);
    expect(on()).toBe("Ines");
    await press("ArrowLeft", document.activeElement!);
    expect(on()).toBe("Sunday crew");
  });

  it("words that cannot be taken: why, tied to the field, and the plate stays shut", async () => {
    const { page, calls } = await open("/slop");
    await type("a");
    await page.press("Next");
    const why = page.host.querySelector("[role=alert]")!;
    expect(why.textContent).toBe("Type at least 3 characters.");
    expect(field()!.getAttribute("aria-describedby")).toBe(why.id);
    expect(page.find(MAKE)).toBeUndefined();
    // Emptied behind an open plate, the words take Make with them.
    await type("shrimp law");
    await enter();
    await type("");
    expect((page.find(MAKE) as HTMLButtonElement).disabled).toBe(true);
    expect(calls).not.toContain(ASK);
  });

  it("with none left: when the count resets, and nothing to type or press", async () => {
    const resetsAt = new Date(Date.now() + 3 * 60 * 60_000).toISOString();
    const { page } = await open("/slop", {
      [USAGE]: { json: free({ left: 0, resetsAt }) },
    });
    expect(page.host.querySelector("[role=alert]")!.textContent).toContain(
      "No Slop puzzles left.",
    );
    expect(field()!.readOnly).toBe(true);
    expect(next()!.disabled).toBe(true);
    expect(page.text()).not.toMatch(/deluxe|upgrade|plan/i);
  });
});

describe.each([
  ["a wide screen", false],
  ["a phone", true],
])("a look at another page and back, on %s", (_, onPhone) => {
  beforeEach(() => {
    phone = onPhone;
  });
  const promise = () =>
    [...page!.host.querySelectorAll(".art-metal[data-metal=chrome] > i")]
      .map((one) => one.textContent)
      .join(" ");

  it("keeps the words, the choices and the promise, and asks no crew that was not chosen again", async () => {
    await open("/slop?crew=c1");
    await type("shrimp law");
    const promised = promise();
    expect(promised).toMatch(/^We will /);
    await page!.press("Next");
    await choose(/^Difficulty/, "Hard");
    await page!.close();

    const { page: again, sent } = await open("/slop");
    expect(field()!.value).toBe("shrimp law");
    expect(promise()).toBe(promised);
    await again.press("Next");
    expect(chosen()).toBe("Who the puzzle is for: Just me");
    await again.press(MAKE);
    expect(sent).toEqual([{ words: "shrimp law", size: 15, level: "hard" }]);
    await again.close();

    // Asked for, they are the waiting room's, and the next puzzle starts empty.
    await open("/slop");
    expect(field()!.value).toBe("");
  });

  it("INV-S11: the words are in this page's memory alone, and nobody else's page has them", async () => {
    await open("/slop");
    await type("Priya hates coriander");
    await page!.press("Next");
    await page!.press(page!.host.querySelector<HTMLElement>("[role=switch]")!);
    const stored = JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      window.location.href,
      document.title,
    ]);
    expect(stored).not.toMatch(/coriander/i);
    await page!.close();
    await open("/slop", {}, signedInAs("theo", { features: ["slop"] }));
    expect(field()!.value).toBe("");
  });
});
