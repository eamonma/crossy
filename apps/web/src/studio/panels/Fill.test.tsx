// @vitest-environment happy-dom
import { afterEach, describe, expect, test } from "vitest";
import { Fill } from "./Fill";
import { patternOf } from "./FillWords";
import { openPanel } from "./openPanel.test-util";
import type { OpenPanel } from "./openPanel.test-util";

let panel: OpenPanel;
afterEach(() => panel.close());

const words = () =>
  [...panel.host.querySelectorAll("[data-words] .sw-word-letters")].map(
    (w) => w.textContent,
  );
const row = (word: string) =>
  [...panel.host.querySelectorAll<HTMLElement>(".sw-word")].find((r) =>
    r.textContent?.startsWith(word),
  )!;

describe("the words that fit", () => {
  test("each shows in the grid while it is in hand, and goes in when chosen", async () => {
    panel = await openPanel(Fill);
    await panel.until(() => words().length > 0);
    expect(panel.text()).toContain("1 Across");
    expect(words().sort()).toEqual(["CAT", "COW"]);
    expect(panel.text()).toMatch(/\dD would have to be \w{3}/);
    const cat = row("CAT").querySelector("button")!;
    await panel.act(() => cat.focus());
    expect(panel.studio.session.read().trying).toEqual({
      squares: [0, 1, 2],
      values: ["C", "A", "T"],
    });
    expect(panel.looks()[0]).toBe("...");
    await panel.act(() => cat.click());
    expect(panel.looks()[0]).toBe("CAT");
    expect(panel.studio.read().view.slices.suggested.size).toBe(0);
    expect(panel.studio.session.read().trying).toBeNull();
    // The list goes with the word, so focus is not lost with it.
    expect(document.activeElement?.textContent).toContain("1 Across");
  });

  test("one can be excluded from this puzzle, then from every puzzle, then allowed again", async () => {
    panel = await openPanel(Fill);
    await panel.until(() => words().length > 0);
    await panel.act(() => row("CAT").querySelector("button")!.focus());
    await panel.press("Exclude CAT");
    const { excluded } = panel.studio.read().document.autofill;
    expect(excluded).toEqual(["CAT"]);
    expect(panel.text()).toContain("CAT is excluded from this puzzle.");
    await panel.press("Always exclude");
    expect(panel.services.ownWords.read().excluded).toEqual(["CAT"]);
    await panel.press("Undo");
    expect(panel.studio.read().document.autofill.excluded).toEqual([]);
    expect(panel.services.ownWords.read().excluded).toEqual([]);
  });

  test("a filled entry offers others in place of its word, and keeps letters crossing entries use", async () => {
    panel = await openPanel(Fill, {
      rows: ["CAT", "...", "..."],
      words: ["CAT", "COW", "ORE", "WED", "ARE", "TED"],
    });
    await panel.until(() => panel.text().includes("Score 60"));
    expect(words()).toEqual([]);
    await panel.press("Show other words");
    await panel.until(() => words().length > 0);
    expect(words()).toEqual(["COW"]);
  });
});

describe("autofill", () => {
  test("fills the grid with suggestions, says how many, and they can be accepted", async () => {
    panel = await openPanel(Fill);
    await panel.until(() => panel.button("Autofill grid")?.disabled === false);
    await panel.press("Autofill grid");
    await panel.until(() => panel.text().includes("Autofill filled 9 squares"));
    expect(panel.looks()).not.toContain("...");
    await panel.press("Accept word");
    expect(panel.studio.read().view.numbers.suggestedSquares).toBe(6);
    expect(panel.text()).toContain("Accept the words you want to keep.");
    await panel.press("Accept all suggestions");
    expect(panel.text()).toContain("Autofill filled 9 squares.");
    expect(panel.text()).not.toContain("Accept the words");
  });

  test("a result that is waiting to be drawn is not given away", async () => {
    panel = await openPanel(Fill);
    let place = (): void => {};
    panel.session.present((given) => (place = given));
    await panel.until(() => panel.button("Autofill grid")?.disabled === false);
    await panel.press("Autofill grid");
    await panel.until(() => panel.session.run.read().status === "ended");
    expect(panel.text()).toContain("Autofilling the grid…");
    expect(panel.text()).not.toContain("filled 9");
    await panel.act(() => place());
    expect(panel.text()).toContain("Autofill filled 9 squares");
  });

  test("a grid that can't be filled says why, with fixes that were tried", async () => {
    panel = await openPanel(Fill, { rows: ["QXZ", "...", "..."] });
    await panel.until(() => panel.text().includes("can’t be filled"));
    expect(panel.text()).toContain(
      "1 Down can’t be filled. No word matches Q??",
    );
    await panel.press("Find a fix");
    await panel.until(() => panel.button(/^Clear QXZ/));
    expect(panel.button(/^Clear QXZ/)!.textContent).toContain(
      "Leaves 3 squares to fill again.",
    );
    await panel.press(/^Clear QXZ/);
    expect(panel.looks()[0]).toBe("...");
  });

  test("an entry of two letters is named as the trouble, not its letters", async () => {
    panel = await openPanel(Fill, { rows: ["..#", "...", "..."] });
    await panel.until(() => panel.text().includes("two letters long"));
    expect(panel.text()).toContain(
      "1 Across is two letters long, and the word list has no words that short.",
    );
  });
});

test("a phone keeps one row of actions, and the rest behind a menu", async () => {
  panel = await openPanel(Fill, { form: "phone" });
  await panel.until(() => words().length > 0);
  const foot = [...panel.host.querySelectorAll(".sw-foot button")].map(
    (b) => b.getAttribute("aria-label") ?? b.textContent,
  );
  expect(foot).toEqual([
    "Autofill grid",
    "Go to hardest entry",
    "More ways to fill",
  ]);
});

test("what is typed in the filter is a pattern as long as the entry", () => {
  expect(patternOf("ca", 5)).toBe("CA???");
  expect(patternOf(".a.e", 5)).toBe("?A?E?");
  expect(patternOf("", 3)).toBe("???");
  expect(patternOf("toolong", 3)).toBeNull();
  expect(patternOf("a1", 3)).toBeNull();
});
