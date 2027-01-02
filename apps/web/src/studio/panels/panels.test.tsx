// @vitest-environment happy-dom
// To do, Word list, Theme entries, and Errors and warnings, on a small word list.
import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
import type { PanelId, PanelProps } from "../contracts";
import { cluesShown, readClues } from "@crossy/studio-desk";
import { fakeLayout } from "../contracts/fakes";
import { openPanel } from "./openPanel.test-util";
import type { OpenPanel } from "./openPanel.test-util";
import { Problems, ProblemsAnnouncer } from "./Problems";
import { ThemeEntries } from "./ThemeEntries";
import { Todo } from "./Todo";
import { searchOf, WordList } from "./WordList";

let panel: OpenPanel;
afterEach(() => panel.close());
const input = (label: string) =>
  panel.host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
/** A layout with these panels, that writes down what it is asked. */
const spy = (panels: readonly PanelId[] = []) => {
  const asked: string[] = [];
  const layout: PanelProps["layout"] = {
    ...fakeLayout,
    read: () => ({ ...fakeLayout.read(), panels }),
    select: (id) => asked.push(`open ${id}`),
    show: (id) => asked.push(id),
    front: (id) => asked.push(`${id} in front`),
  };
  return { asked, layout };
};

describe("To do", () => {
  test("lists what is left and goes to it", async () => {
    panel = await openPanel(Todo, { rows: ["CAT", "...", "..."] });
    await panel.until(() => panel.text().includes("Few words fit"));
    expect(panel.text()).toContain("Needs a clue1");
    await panel.press(/^2D/);
    expect(panel.studio.session.read()).toMatchObject({
      cursor: 4,
      direction: "down",
    });
  });

  test("an entry with nothing that fits is first, and errors are a press away", async () => {
    const { asked, layout } = spy(["todo", "fill"]);
    panel = await openPanel(Todo, { rows: ["QXZ", "...", "..."], layout });
    await panel.until(() => panel.text().includes("Can’t be filled"));
    // The list of them is a step. No panel is added to this layout for it.
    await panel.press(/errors and warnings$/);
    expect(asked).toEqual(["open review", "problems"]);
  });

  test("a row brings its own side of the entry forward: its words, or its clue", async () => {
    const { asked, layout } = spy(["todo", "fill", "clues"]);
    panel = await openPanel(Todo, { rows: ["CAT", "...", "..."], layout });
    await panel.until(() => panel.text().includes("Few words fit"));
    await panel.press(/^2D/);
    expect(asked).toEqual(["fill in front"]);
    readClues(panel.studio, "all");
    await panel.press(/^1A/);
    expect(asked).toEqual(["fill in front", "clues"]);
    expect(cluesShown(panel.studio).view.read()).toBe("write");
  });

  test("on a phone, a row that needs a clue opens the Clues tab, and a word is not in the way", async () => {
    const { asked, layout } = spy();
    const rows = ["CAT", "...", "..."];
    panel = await openPanel(Todo, { rows, layout, form: "phone" });
    await panel.until(() => panel.text().includes("Few words fit"));
    await panel.press(/^2D/);
    expect(asked).toEqual([]);
    await panel.press(/^1A/);
    expect(asked).toEqual(["clues"]);
  });
});

describe("Word list", () => {
  test("a blank is a ?, and other marks are not a pattern", () => {
    expect(searchOf("c.t")).toBe("C?T");
    expect(searchOf("c*t")).toBe("C*T");
    expect(searchOf("c-t")).toBeNull();
  });

  test("follows the selected entry until something is typed, and a word that fits goes in", async () => {
    panel = await openPanel(WordList, { rows: ["C..", "...", "..."] });
    await panel.until(() => panel.text().includes("2 words match."));
    expect(input("Search the word list").value).toBe("C??");
    await panel.press("Use CAT in 1 Across");
    expect(panel.looks()[0]).toBe("CAT");
    await panel.type(input("Search the word list"), "*e*");
    await panel.until(() => panel.text().includes("4 words match."));
    expect(panel.button(/^WED doesn’t fit/)?.disabled).toBe(true);
  });

  test("crude words are left out until the maker asks for them", async () => {
    panel = await openPanel(WordList, {
      rows: ["C..", "...", "..."],
      crude: ["COW"],
    });
    await panel.until(() => panel.text().includes("1 word matches."));
    await panel.act(() => panel.services.preferences.set({ crudeWords: true }));
    await panel.until(() => panel.text().includes("2 words match."));
  });

  test("an excluded word is listed, and can be allowed again", async () => {
    panel = await openPanel(WordList, { rows: ["C..", "...", "..."] });
    await panel.until(() => panel.text().includes("2 words match."));
    await panel.press("Exclude CAT");
    await panel.until(() => panel.text().includes("1 word matches."));
    await panel.press("Allow CAT");
    await panel.until(() => panel.text().includes("2 words match."));
  });
});

describe("Theme entries", () => {
  const add = async (written: string) => {
    const field = panel.host.querySelector<HTMLInputElement>("form input")!;
    await panel.type(field, written);
    await panel.press("Add");
  };

  test("are kept as written, once each, three letters or more", async () => {
    panel = await openPanel(ThemeEntries);
    await add("me");
    expect(panel.text()).toContain("Use three letters or more.");
    await add("co w");
    expect(panel.studio.read().document.answers["COW"]).toMatchObject({
      answer: "co w",
      themeEntry: true,
    });
    await add("Tède");
    expect(panel.studio.read().document.answers["TEDE"]).toBeDefined();
    await add("cow");
    expect(panel.text()).toContain("COW is already a theme entry.");
  });

  test("the written form can change its spaces and not its letters", async () => {
    panel = await openPanel(ThemeEntries, {
      options: { themeEntries: ["cow"] },
    });
    await panel.press(/^cow/);
    const field = input("How COW is written");
    await panel.act(() => field.focus());
    await panel.type(field, "bow");
    expect(panel.text()).toContain(
      "That spells BOW. The letters must spell COW.",
    );
    await panel.type(field, "c.o.w.");
    await panel.act(() => field.blur());
    expect(panel.studio.read().document.answers["COW"]?.answer).toBe("c.o.w.");
  });

  test("one not in the grid is offered places that were tried, and goes in", async () => {
    panel = await openPanel(ThemeEntries, {
      rows: ["..T", "...", "..."],
      options: { themeEntries: ["cat"] },
    });
    expect(panel.text()).toContain("Not in the grid yet");
    await panel.press(/^cat/);
    await panel.until(() =>
      panel.button(/^Place at 1 Across/)?.textContent?.includes("Works"),
    );
    await panel.press(/^Place at 1 Across/);
    expect(panel.looks()[0]).toBe("CAT");
    expect(panel.text()).toContain("In the grid at 1 Across");
    await panel.act(() => panel.studio.undo());
    expect(panel.looks()[0]).toBe("..T");
  });

  test("places are tried one at a time, and no more of them once the entry is closed", async () => {
    panel = await openPanel(ThemeEntries, {
      rows: ["C..", "...", "..."],
      options: { themeEntries: ["cat"], symmetry: "none" },
    });
    const answers: (() => void)[] = [];
    vi.spyOn(panel.session, "surveyWith").mockImplementation(
      () =>
        new Promise((answer) =>
          answers.push(() => answer({ fillable: "yes" } as never)),
        ),
    );
    await panel.press(/^cat/);
    expect(
      panel.host.querySelectorAll("[aria-busy] li").length,
    ).toBeGreaterThan(1);
    expect(answers).toHaveLength(1);
    await panel.press(/^cat/);
    await panel.act(() => answers[0]!());
    expect(answers).toHaveLength(1);
  });

  test("a grid is built around them in one step", async () => {
    panel = await openPanel(ThemeEntries, {
      options: { themeEntries: ["cat"], symmetry: "none" },
    });
    await panel.until(() => panel.button("Build a grid")?.disabled === false);
    await panel.press("Build a grid");
    await panel.until(() => panel.text().includes("The grid is built"));
    expect(panel.looks().join("")).toHaveLength(9);
    expect(panel.text()).toContain("In the grid at");
    expect(panel.button("Build another grid")).toBeDefined();
  });

  test("one that is in the grid stays when a grid is built, and the button says so", async () => {
    panel = await openPanel(ThemeEntries, {
      rows: ["CAT", "...", "..."],
      options: { themeEntries: ["cat"], symmetry: "none" },
    });
    expect(panel.text()).toContain("Keeps your letters and black squares.");
    await panel.until(
      () => panel.button("Build another grid")?.disabled === false,
    );
    await panel.press("Build another grid");
    await panel.until(() => panel.text().includes("The grid is built"));
    expect(panel.looks()[0]).toBe("CAT");
    expect(panel.looks().join("")).not.toContain(".");
  });

  test("one is a line until it is pressed, and then what can be done with it is under it", async () => {
    panel = await openPanel(ThemeEntries, {
      options: { themeEntries: ["cat", "cow"] },
    });
    expect(panel.button("Remove CAT")).toBeUndefined();
    await panel.press(/^cat/);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("cat");
    await panel.press(/^cow/);
    expect(panel.button("Remove CAT")).toBeUndefined();
    await panel.press("Remove COW");
    expect(panel.studio.read().document.answers["COW"]).toBeUndefined();
  });

  test("what differs from every other entry is said on its line", async () => {
    panel = await openPanel(ThemeEntries, {
      options: { themeEntries: ["cat", "cow"] },
    });
    expect(panel.text()).not.toMatch(/Revealer|Optional/);
    await panel.act(() => {
      for (const [letters, fields] of [
        ["CAT", { revealer: true }],
        ["COW", { required: false }],
      ] as const)
        panel.studio.run({ type: "setAnswer", letters, fields });
    });
    expect(panel.text()).toMatch(/catRevealer.*cowOptional/);
  });

  test("an entry with no room for it comes first, and no grid can be built", async () => {
    panel = await openPanel(ThemeEntries, {
      options: { themeEntries: ["cow", "catty"], symmetry: "none" },
    });
    const first = panel.host.querySelector("li")!.textContent;
    expect(first).toContain("cattyToo long for this grid");
    expect(panel.button("Build a grid")?.disabled).toBe(true);
  });

  test("what keeps a grid from being built is said once: on its line, or at the foot while the line is out of sight", async () => {
    const watching = new Map<Element, (seen: boolean) => void>();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private readonly tell: IntersectionObserverCallback) {}
        observe = (line: Element) =>
          watching.set(line, (isIntersecting) =>
            this.tell(
              [{ isIntersecting } as IntersectionObserverEntry],
              this as never,
            ),
          );
        disconnect = () => watching.clear();
      },
    );
    onTestFinished(() => void vi.unstubAllGlobals());
    panel = await openPanel(ThemeEntries, {
      options: { themeEntries: ["cow", "catty"], symmetry: "none" },
    });
    const foot = "catty is too long for this grid.";
    const [[line, tell]] = [...watching] as [
      [Element, (seen: boolean) => void],
    ];
    expect(line.textContent).toContain("catty");
    expect(panel.text()).not.toContain(foot);
    await panel.act(() => tell(false));
    expect(panel.text()).toContain(foot);
    await panel.act(() => tell(true));
    expect(panel.text()).not.toContain(foot);
  });

  test("when one can't be built, it says why", async () => {
    panel = await openPanel(ThemeEntries, { rows: ["...", "..."] });
    expect(panel.text()).toContain("as wide as it is tall");
    expect(panel.button("Build a grid")?.disabled).toBe(true);
  });
});

describe("Errors and warnings", () => {
  const row = (line: string): HTMLButtonElement =>
    [...panel.host.querySelectorAll("li")]
      .find((li) => li.textContent?.includes(line))!
      .querySelector("button")!;
  const headings = (): string[] =>
    [...panel.host.querySelectorAll("h2, h3")].map((h) => h.textContent ?? "");
  /** CAT over ORE over WED, with a clue each. The one for CAT names an entry the grid has lost. */
  const written = async (title: string, wrong: boolean): Promise<void> => {
    const { studio } = panel;
    await panel.act(() => {
      for (const { letters, dir, row: r, col } of studio.read().view.entries) {
        const lost = { ref: { dir: "across", row: 9, col: 9 } } as const;
        const id = letters!;
        studio.run({
          type: "addClue",
          letters: id,
          clue: {
            id,
            parts: [
              { t: `Word ${id}` },
              ...(wrong && id === "CAT" ? [lost] : []),
            ],
            source: "maker",
          },
          at: { dir, row: r, col },
        });
        studio.run({ type: "setFinalClue", letters: id, clueId: id });
      }
      studio.run({ type: "setMeta", meta: { title } });
    });
  };
  const SQUARE = ["CAT", "ORE", "WED"];

  test("a puzzle that is not finished is not ready, and has no errors", async () => {
    panel = await openPanel(Problems, { rows: ["CAT", "...", "..."] });
    expect(headings()[0]).toBe("Not ready to publish");
    expect(headings()).toContain("To finish3");
    expect(headings().join()).not.toContain("Errors");
  });

  test("errors come first, apart from what is not finished, and warnings last", async () => {
    panel = await openPanel(Problems, { rows: SQUARE });
    await written("", true);
    expect(headings()).toEqual([
      "Not ready to publish",
      "Errors1",
      "To finish1",
      expect.stringMatching(/^Warnings/),
    ]);
    expect(row("no longer in the grid")).toBeDefined();
  });

  test("with nothing in the way it says so, and a screen reader hears so once", async () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
    });
    const Both = (props: PanelProps) => (
      <>
        <Problems {...props} />
        <ProblemsAnnouncer {...props} />
      </>
    );
    panel = await openPanel(Both, { rows: SQUARE });
    await written("", false);
    await panel.act(() => vi.advanceTimersByTime(1500));
    const spoken = () =>
      [...panel.host.querySelectorAll('.sr-only[role="status"]')]
        .map((e) => e.textContent)
        .join("");
    expect(spoken()).not.toContain("Ready to publish");
    await panel.act(() =>
      panel.studio.run({ type: "setMeta", meta: { title: "Pets" } }),
    );
    await panel.act(() => vi.advanceTimersByTime(1500));
    expect(headings()[0]).toBe("Ready to publish");
    expect(panel.text()).not.toContain("The puzzle needs a title.");
    expect(spoken()).toContain("Ready to publish");
    vi.useRealTimers();
  });

  test("a press on a row goes to its first place, and the next press to the next", async () => {
    panel = await openPanel(Problems, { rows: ["C#.", "...", "..."] });
    const empty = row("7 squares are empty.");
    await panel.act(() => empty.click());
    expect(panel.studio.session.read().cursor).toBe(2);
    await panel.act(() => empty.click());
    expect(panel.studio.session.read().cursor).toBe(3);
    expect(empty.textContent).toContain("2 of 7");
  });

  test("a warning can be ignored, and comes back when it is about something else", async () => {
    panel = await openPanel(Problems, {
      rows: ["#..", "...", "..."],
      options: { symmetry: "rotational" },
    });
    const line = "1 black square has no partner";
    expect(panel.text()).toContain(line);
    const ignore = async () => {
      const row = [...panel.host.querySelectorAll("li")].find((li) =>
        li.textContent?.includes(line),
      )!;
      await panel.act(() =>
        [...row.querySelectorAll("button")]
          .find((b) => b.textContent === "Ignore")!
          .click(),
      );
    };
    await ignore();
    // It closes, and is gone.
    await panel.until(() => !panel.text().includes(line));
    await panel.press(/ignored warning/);
    await panel.press("Stop ignoring");
    expect(panel.text()).toContain(line);
  });

  test("a clue that is missing brings the clues forward and leaves the keyboard on the list", async () => {
    const beside = spy(["problems", "clues"]);
    panel = await openPanel(Problems, { rows: SQUARE, layout: beside.layout });
    await panel.act(() => row("need clues").click());
    expect(beside.asked).toEqual(["clues in front"]);
    await panel.close();

    const { asked, layout } = spy(["problems", "fill"]);
    panel = await openPanel(Problems, { rows: ["CAT", "ORE", "WED"], layout });
    await panel.act(() => row("need clues").click());
    // Never a panel added to this layout: the step that has them.
    expect(asked).toEqual(["open clues", "clues"]);
  });

  test("clues with warnings are one row, which reads them through", async () => {
    const { asked, layout } = spy(["problems", "fill"]);
    panel = await openPanel(Problems, { rows: ["CAT", "ORE", "WED"], layout });
    // Each starts with a small letter, and no two share a word.
    const texts = { CAT: "pet", ORE: "find", WED: "marry", COW: "animal" };
    await panel.act(() => {
      for (const [letters, t] of Object.entries(texts))
        panel.studio.run({
          type: "addClue",
          letters,
          clue: { id: letters, parts: [{ t }], source: "maker" },
          at: panel.studio
            .read()
            .view.entries.find((e) => e.letters === letters)!,
        });
    });
    await panel.act(() => row("4 clues have warnings.").click());
    expect(asked).toEqual(["open review", "clues"]);
    const { view, filter } = cluesShown(panel.studio);
    expect([view.read(), filter.read()]).toEqual(["review", "warnings"]);
  });

  test("a new one is told to a screen reader once, and what was there already is not", async () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
    });
    const Announcer = (props: PanelProps) => <ProblemsAnnouncer {...props} />;
    panel = await openPanel(Announcer, {
      rows: ["CAT", "...", "CAT"],
      words: ["CAT"],
      services: {},
    });
    await panel.until(() => panel.session.survey.read().status === "ready");
    await panel.act(() => vi.advanceTimersByTime(1500));
    expect(panel.text()).toBe("");
    await panel.act(() =>
      panel.studio.run({ type: "addBlock", squares: [3, 4] }),
    );
    await panel.until(() =>
      panel.text().includes("squares are in only one entry"),
    );
    expect(panel.text()).not.toContain("CAT is in the grid");
    vi.useRealTimers();
  });
});
