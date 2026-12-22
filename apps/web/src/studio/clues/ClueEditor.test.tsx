// @vitest-environment happy-dom
// The clue editor over a real store on a small invented grid: what a maker does to a clue reaches
// the puzzle as its commands, and what they see follows from it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { drawn, fakePreferences, fakeStudio } from "../contracts/fakes";
import type { PreferenceStore } from "../contracts";
import { buildDefinition } from "../definitions/meaning";
import type { DefinitionSource } from "../definitions/types";
import { createClueBook, type ClueBook } from "./clueBook";
import { ClueEditor } from "./ClueEditor";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// 1A STAR, 5A TOES, 6A ODDS, 7A ARMS; 1D STOA, 2D TODR ...
const ROWS = ["STAR", "TOES", "ODDS", "ARMS"];
const definitions: DefinitionSource = {
  lookup: (letters) =>
    Promise.resolve(
      letters === "TOES"
        ? buildDefinition("TOES", {
            o: {
              g: [
                ["toe", "n", "plural of", [["one of the digits of the foot"]]],
              ],
            },
          })
        : null,
    ),
  coverage: () => Promise.resolve({ complete: true, words: 1 }),
};

let root: Root;
let host: HTMLElement;
let studio: ReturnType<typeof fakeStudio>;
let book: ClueBook;
let preferences: PreferenceStore;

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  studio = fakeStudio(drawn(ROWS));
  const kept = new Map<string, string>();
  book = createClueBook({
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
  });
  preferences = fakePreferences();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function open(
  options: { view?: "write" | "review"; form?: "desktop" | "phone" } = {},
): Promise<void> {
  await act(async () =>
    root.render(
      <ClueEditor
        studio={studio}
        services={{ definitions, preferences }}
        clueBook={book}
        form={options.form ?? "desktop"}
        view={options.view ?? "write"}
        onView={() => {}}
      />,
    ),
  );
}
const field = (): HTMLElement => host.querySelector('[role="textbox"]')!;
const text = (): string => host.textContent ?? "";
const button = (name: string | RegExp): HTMLButtonElement | undefined =>
  [...document.querySelectorAll("button")].find((b) => {
    const said = b.getAttribute("aria-label") ?? b.textContent ?? "";
    return typeof name === "string" ? said === name : name.test(said);
  });
async function press(name: string | RegExp): Promise<void> {
  const found = button(name);
  if (found === undefined) throw new Error(`no button ${String(name)}`);
  await act(async () => found.click());
}
async function type(value: string): Promise<void> {
  await act(async () => {
    field().focus();
    field().textContent = value;
    field().dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
}
async function key(init: KeyboardEventInit): Promise<void> {
  await act(async () => {
    field().dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  });
}
const answer = (letters: string) => studio.read().document.answers[letters];

describe("writing a clue", () => {
  it("starts with the first letters typed and is one step to undo", async () => {
    await open();
    expect(answer("STAR")).toBeUndefined();
    await type("L");
    await type("Lead");
    expect(answer("STAR")?.clues).toMatchObject([
      { parts: [{ t: "Lead" }], source: "maker", accepted: true },
    ]);
    await act(async () => studio.undo());
    expect(answer("STAR")).toBeUndefined();
    expect(field().textContent).toBe("");
  });

  it("turns an entry's name into a reference that follows it", async () => {
    await open();
    await type("With 5-Across, a skier");
    expect(answer("STAR")?.clues[0]?.parts[1]).toEqual({
      ref: { dir: "across", row: 1, col: 0 },
      was: "TOES",
      short: true,
    });
    expect(field().textContent).toBe("With 5-Across, a skier");
  });

  it("drops a draft left with no words", async () => {
    await open();
    await type("Lead");
    await type(" ");
    await act(async () => field().blur());
    expect(answer("STAR")?.clues ?? []).toEqual([]);
  });

  it("Enter goes to the next entry, and Shift+Enter back", async () => {
    await open();
    await key({ key: "Enter" });
    expect(text()).toContain("Clue for TOES");
    await key({ key: "Enter", shiftKey: true });
    expect(text()).toContain("Clue for STAR");
  });
});

describe("a final clue", () => {
  it("is saved for next time and can go back to a draft", async () => {
    await open();
    expect(button("Mark as final")?.disabled).toBe(true);
    await type("Lead in the cast");
    await press("Mark as final");
    const clue = answer("STAR")!.clues[0]!;
    expect(answer("STAR")?.final).toBe(clue.id);
    expect(book.read().clues["STAR"]?.[0]?.parts).toEqual(clue.parts);
    await press("Change to draft");
    expect(answer("STAR")?.final).toBeUndefined();
  });

  it("INV-S12: is never one the maker has not accepted", async () => {
    book.save("STAR", {
      parts: [{ t: "Big name" }],
      puzzle: "Tide tables",
      at: "2026-11-02",
    });
    await open();
    await press("Add as suggestion");
    expect(answer("STAR")?.clues[0]).toMatchObject({
      source: "clueBook",
      accepted: false,
    });
    expect(button("Mark as final")).toBeUndefined();
    // Changing the words does not accept it.
    await type("A big name");
    expect(answer("STAR")?.clues[0]).toMatchObject({
      accepted: false,
      edited: true,
    });
    await key({ key: "Enter", ctrlKey: true });
    expect(answer("STAR")?.clues[0]?.accepted).toBe(true);
    expect(answer("STAR")?.final).toBeUndefined();
    await press("Mark as final");
    expect(answer("STAR")?.final).toBeDefined();
  });
});

describe("drafts", () => {
  it("moves up the list by its button or a key, and the first one shown is the one used", async () => {
    await open();
    await type("Lead");
    await press("Add another draft");
    await type("Sun");
    const order = () =>
      answer("STAR")?.clues.map(({ parts }) => (parts[0] as { t: string }).t);
    expect(button("Move up: Lead")).toBeUndefined();
    await press("Move up: Sun");
    expect(order()).toEqual(["Sun", "Lead"]);
    // The draft in the field stays there.
    expect(field().textContent).toBe("Sun");
    await key({ key: "ArrowDown", altKey: true, shiftKey: true });
    expect(order()).toEqual(["Lead", "Sun"]);
    await act(async () => studio.undo());
    expect(order()).toEqual(["Sun", "Lead"]);
  });

  it("adds a second and keeps the first", async () => {
    await open();
    await type("Lead");
    await press("Add another draft");
    expect(field().textContent).toBe("");
    await type("Sun, for one");
    expect(answer("STAR")?.clues).toHaveLength(2);
    expect(text()).toContain("Draft 2 of 2");
    await press("Delete draft: Lead");
    expect(answer("STAR")?.clues).toMatchObject([
      { parts: [{ t: "Sun, for one" }] },
    ]);
  });
});

describe("a clue whose answer changed", () => {
  it("INV-S2: is kept, is said to be kept, and can be used again", async () => {
    await open();
    await type("Lead in the cast");
    await act(async () =>
      studio.run({ type: "fill", squares: [3], values: ["B"] }),
    );
    expect(answer("STAR")?.clues).toHaveLength(1);
    expect(text()).toContain(
      "This entry was STAR. The clue for STAR is kept, and comes back if STAR does.",
    );
    expect(text()).not.toMatch(/remove/i);
    await press("Use the earlier clue");
    expect(answer("STAB")?.clues[0]?.parts).toEqual([
      { t: "Lead in the cast" },
    ]);
    expect(answer("STAR")?.clues).toHaveLength(1);
    await act(async () =>
      studio.run({ type: "fill", squares: [3], values: ["R"] }),
    );
    expect(field().textContent).toBe("Lead in the cast");
  });
});

describe("warnings", () => {
  it("stand beside the clue and can be ignored", async () => {
    await open();
    await type("Film star");
    expect(text()).toContain("The clue contains “star”, which is the answer.");
    await press("Ignore warning");
    expect(text()).not.toContain("which is the answer");
    expect(answer("STAR")?.clues[0]?.ignoredWarnings).toEqual([
      "containsAnswer:star",
    ]);
  });
});

describe("the definition", () => {
  it("shows by default, or when asked for", async () => {
    studio.session.set({ cursor: 4, direction: "across" });
    await open();
    expect(text()).toContain("plural of toe");
    expect(text()).toContain("one of the digits of the foot");
    await act(async () => preferences.set({ showDefinitions: false }));
    expect(text()).not.toContain("one of the digits");
    await press("Show definition");
    expect(text()).toContain("one of the digits of the foot");
  });
});

describe("what the maker says about the answer", () => {
  const input = (label: string): HTMLInputElement => {
    const found = [...host.querySelectorAll("label")].find(
      (l) => l.textContent === label,
    );
    return host.querySelector(`#${CSS.escape(found!.htmlFor)}`)!;
  };
  async function enter(label: string, value: string): Promise<void> {
    const element = input(label);
    await act(async () => {
      element.focus();
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(element, value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => element.blur());
  }

  it("INV-S14: takes a written form that spells the answer, and no other", async () => {
    await open();
    await enter("Written as", "s tart");
    expect(text()).toContain("This does not spell STAR.");
    expect(answer("STAR")?.answer).toBeUndefined();
    await enter("Written as", "'s tar");
    expect(answer("STAR")?.answer).toBe("'s tar");
  });

  it("keeps a private note", async () => {
    await open();
    await enter("Private note", "Too easy?");
    expect(answer("STAR")?.note).toBe("Too easy?");
  });
});

describe("a puzzle open in another tab", () => {
  it("can be read and not changed", async () => {
    studio.setEditable(false);
    await open();
    expect(field().getAttribute("contenteditable")).toBe("false");
    expect(text()).toContain("This puzzle is open in another tab");
    expect(button("Add another draft")?.disabled).toBe(true);
  });
});

describe("the list and the review", () => {
  it("say how much is left, and open an entry", async () => {
    await open();
    expect(text()).toContain("8 entries need clues");
    await type("Lead in the cast");
    expect(text()).toContain("7 entries need clues");
    await press(/^No clue5A/);
    expect(text()).toContain("Clue for TOES");
  });

  it("never say every entry has a clue while some are not filled", async () => {
    studio = fakeStudio(drawn(["ST#", "...", "..."]));
    studio.run({
      type: "addClue",
      letters: "ST",
      clue: {
        id: "c1",
        parts: [{ t: "Good person, for short" }],
        source: "maker",
      },
    });
    await open();
    expect(text()).toContain("Every filled entry has a clue");
    expect(text()).not.toContain("Every entry has a clue");
  });

  it("filter to entries with no clue", async () => {
    await open();
    await type("Lead in the cast");
    await open({ view: "review" });
    expect(button("1 Across. Lead in the cast. Edit clue")).toBeDefined();
    await act(async () =>
      [...host.querySelectorAll<HTMLElement>('[role="radio"]')]
        .find((r) => r.textContent === "No clue (7)")!
        .click(),
    );
    expect(button("1 Across. Lead in the cast. Edit clue")).toBeUndefined();
  });

  it("work on a phone, with the list one press away", async () => {
    await open({ form: "phone" });
    await press("All clues");
    expect(document.body.textContent).toContain("8 entries need clues");
  });
});

describe("words to use before a change", () => {
  it("counts the entries that have clues to keep", async () => {
    const { keptAnswers, keptText } = await import("./KeptClue");
    await open();
    await type("Lead in the cast");
    const { view, document: puzzle } = studio.read();
    const kept = keptAnswers(
      view.entries,
      puzzle.answers,
      new Map([
        [0, "SCAR"],
        [1, "SCAR"],
      ]),
    );
    expect(kept).toEqual(["STAR"]);
    expect(keptText(kept)).toBe(
      "STAR has a clue. The clue is kept, and comes back if STAR does.",
    );
    expect(keptText([])).toBeNull();
  });
});
