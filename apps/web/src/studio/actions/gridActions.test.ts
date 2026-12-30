// Every command on the grid, over a real puzzle: when it is offered, why it cannot run, what it says
// it would take out, and what it does.
import { describe, expect, it } from "vitest";
import { boardInput, entryAsk } from "../board";
import { looks, openPuzzle } from "../board/openPuzzle.test-util";
import {
  endedRun,
  fakeAutofill,
  fakeLayout,
  fakeServices,
  workingRun,
} from "../contracts/fakes";
import type {
  ActionContext,
  LayoutControls,
  SessionState,
  StudioStore,
  Survey,
  Symmetry,
} from "../contracts";
import { linkReferences } from "@crossy/clues";
import { gridActions } from "./gridActions";
import { actionForKey, titleOf } from "./registry";

//  0 C  1 A  2 T  3 .
//  4 O  5 #  6 E  7 .
//  8 D  9 O 10 N 11 .
const GRID = ["CAT.", "O#E.", "DON."];

function bench(
  rows: readonly string[] = GRID,
  session: Partial<SessionState> = {},
  {
    touch = false,
    ...options
  }: { touch?: boolean; symmetry?: Symmetry; editable?: boolean } = {},
) {
  const studio = openPuzzle(rows, session, options);
  const autofill = fakeAutofill();
  const starts: unknown[] = [];
  autofill.start = (options) => void starts.push(options?.squares ?? "all");
  const shown: string[] = [];
  const layout: LayoutControls = {
    ...fakeLayout,
    show: (panel, focus) =>
      void shown.push(focus ? `${panel} ${focus}` : panel),
  };
  const context: ActionContext = {
    studio,
    services: fakeServices({ autofill }),
    layout,
  };
  const actions = gridActions({ touch: () => touch });
  const get = (id: string) => {
    const action = actions.find((one) => one.id === id);
    if (action === undefined) throw new Error(`no action ${id}`);
    return action;
  };
  return {
    studio,
    autofill,
    starts,
    shown,
    context,
    actions,
    get,
    title: (id: string) => titleOf(get(id), context),
    offered: (id: string) => get(id).applies?.(context) !== false,
    can: (id: string) => get(id).enabled(context),
    loses: (id: string) => get(id).loses?.(context),
    says: (id: string) => get(id).preview?.(context),
    run(id: string) {
      const action = get(id);
      expect(action.applies?.(context), `${id} applies`).not.toBe(false);
      expect(action.enabled(context), id).toBe(true);
      action.run(context);
    },
    grid: () => looks(studio),
  };
}
const area = (...squares: number[]): Partial<SessionState> => ({
  cursor: squares[0]!,
  area: { anchor: squares[0]!, focus: squares.at(-1)!, squares },
});
const suggest = (studio: StudioStore, squares: number[], letters: string) =>
  studio.run({
    type: "suggest",
    squares,
    values: [...letters],
    run: {
      at: "2026-12-21T00:00:00Z",
      engine: "test 1",
      seed: 1,
      wordLists: [],
      minScore: 50,
      ownWords: 0,
    },
  });

describe("clues that name each other", () => {
  const clued = (clues: Record<string, string>) => {
    const b = bench(["STAR", "TOES", "ODDS", "ARMS"]);
    const { entries } = b.studio.read().view;
    Object.entries(clues).forEach(([letters, text], i) =>
      b.studio.run({
        type: "addClue",
        letters,
        clue: {
          id: `c${i}`,
          parts: linkReferences([{ t: text }], entries, []),
          source: "maker",
        },
      }),
    );
    const says = () =>
      b.studio.read().view.entries.flatMap(({ clue }) => clue?.text ?? []);
    return { ...b, clued: says };
  };

  it("writes See for the rest of an answer, and is offered only where there is a rest", () => {
    const b = clued({ STAR: "With 5-Across, a long answer" });
    expect(b.title("clues.see")).toBe("Write “See 1-Across” for 5 Across");
    b.run("clues.see");
    expect(b.clued()).toEqual(["With 5-Across, a long answer", "See 1-Across"]);
    expect(b.offered("clues.see")).toBe(false);
    b.studio.undo();
    expect(b.offered("clues.see")).toBe(true);
  });

  it("stars theme clues and takes the stars off, or says why it cannot", () => {
    const b = clued({ TOES: "Digits" });
    expect(b.can("clues.star")).toBe("No theme clues yet");
    expect(b.offered("clues.unstar")).toBe(false);
    b.studio.run({ type: "addThemeEntry", answer: "toes" });
    b.run("clues.star");
    expect(b.clued()).toEqual(["*Digits"]);
    expect(b.can("clues.star")).toBe("Every theme clue has a star");
    b.run("clues.unstar");
    expect(b.clued()).toEqual(["Digits"]);
  });

  it("opens the clue and has the grid listen for an entry", () => {
    const b = clued({});
    b.run("clues.nameEntry");
    expect(entryAsk(b.studio).wanted.read()).toBe(true);
    expect(bench(["..."]).can("clues.nameEntry")).toBe(
      "This entry isn’t filled",
    );
  });
});

describe("an entry", () => {
  it("clears whole, or keeps what crossing entries use, and says which would lose letters", () => {
    const b = bench();
    // 1 Across is C A T and an empty square, crossed by COD and TEN.
    expect(b.loses("fill.clearEntry")).toEqual([0, 1, 2]);
    expect(b.says("fill.clearEntry")).toBe(
      "Clearing also takes letters from COD and TEN.",
    );
    expect(b.loses("fill.clearEntryKeep")).toEqual([1]);
    b.run("fill.clearEntryKeep");
    expect(b.grid()).toEqual(["C.T.", "O#E.", "DON."]);
    // Nothing more to spare: only the plain one is left to offer.
    expect(b.can("fill.clearEntryKeep")).not.toBe(true);
    b.run("fill.clearEntry");
    expect(b.grid()).toEqual(["....", "O#E.", "DON."]);
    expect(b.offered("fill.clearEntryKeep")).toBe(false);
    expect(b.can("fill.clearEntry")).toBe("No letters to clear");
  });

  it("locks and unlocks", () => {
    const b = bench();
    expect(b.title("locks.entry")).toBe("Lock entry");
    b.run("locks.entry");
    expect(b.title("locks.entry")).toBe("Unlock entry");
    expect(b.can("fill.clearEntry")).toBe("No letters to clear");
    b.run("locks.entry");
    expect(b.studio.read().view.slices.loneLocks.size).toBe(0);
    expect(bench(["..."]).can("locks.entry")).toBe("No letters to lock");
  });

  it("offers Accept word only while some of it is a suggestion", () => {
    const b = bench(["C.T", "..."]);
    expect(b.offered("fill.accept")).toBe(false);
    suggest(b.studio, [1], "A");
    b.run("fill.accept");
    expect(b.studio.read().view.slices.suggested.size).toBe(0);
    expect(b.grid()[0]).toBe("CAT");
  });

  it("excludes its word from this puzzle and takes out what autofill had put there, in one step", () => {
    const b = bench(["...", "..."]);
    suggest(b.studio, [0, 1, 2], "CAT");
    expect(b.title("words.exclude")).toBe("Exclude CAT");
    b.run("words.exclude");
    expect(b.studio.read().document.autofill.excluded).toEqual(["CAT"]);
    expect(b.grid()[0]).toBe("...");
    b.studio.undo();
    expect(b.grid()[0]).toBe("CAT");
    expect(b.studio.read().document.autofill.excluded).toEqual([]);
  });

  it("an excluded word the maker put in stays, and can be allowed again", () => {
    const b = bench(["CAT"]);
    b.run("words.exclude");
    expect(b.grid()).toEqual(["CAT"]);
    expect(b.title("words.exclude")).toBe("Allow CAT");
    b.run("words.exclude");
    expect(b.studio.read().document.autofill.excluded).toEqual([]);
  });

  it("can be excluded from every puzzle, and allowed in all of them again", () => {
    const b = bench(["CAT"]);
    const { ownWords } = b.context.services;
    b.run("words.excludeAlways");
    expect(ownWords.read().excluded).toEqual(["CAT"]);
    expect(b.offered("words.excludeAlways")).toBe(false);
    b.run("words.exclude");
    expect(ownWords.read().excluded).toEqual([]);
    expect(b.studio.read().document.autofill.excluded).toEqual([]);
  });

  it("is written about in the Clues panel, once it is filled", () => {
    const b = bench(["CAT", "..."]);
    b.run("clues.write");
    expect(b.shown).toEqual(["clues field"]);
    b.studio.session.set({ cursor: 3 });
    expect(b.can("clues.write")).toBe("This entry isn’t filled");
  });

  it("turns to the crossing entry by name", () => {
    const b = bench(["...", "..."], { cursor: 1 });
    expect(b.title("select.switch")).toBe("Switch to 2 Down");
    b.run("select.switch");
    expect(b.studio.session.read().direction).toBe("down");
    expect(b.title("select.switch")).toBe("Switch to 1 Across");
  });

  it("goes on to the next unfilled entry, at its first empty square, and round again", () => {
    const b = bench(["CAT", "D.G", "OWL"]);
    b.run("fill.next");
    expect(b.studio.session.read()).toMatchObject({
      cursor: 4,
      direction: "across",
    });
    b.run("fill.next");
    // 2 Down shares the square.
    expect(b.studio.session.read()).toMatchObject({
      cursor: 4,
      direction: "down",
    });
    b.run("fill.next");
    expect(b.studio.session.read()).toMatchObject({
      cursor: 4,
      direction: "across",
    });
    expect(bench(["CAT"]).can("fill.next")).toBe("Every entry is filled");
  });
});

describe("a black square", () => {
  it("goes in with its partner and says how many letters go", () => {
    const b = bench(["AB.", "...", "..C"], {}, { symmetry: "rotational" });
    expect(b.offered("blackSquares.remove")).toBe(false);
    expect(b.says("blackSquares.add")).toBe("Removes 2 letters");
    b.run("blackSquares.add");
    expect(b.grid()).toEqual(["#B.", "...", "..#"]);
    expect(b.offered("blackSquares.add")).toBe(false);
    b.run("blackSquares.removeOnly");
    expect(b.grid()).toEqual([".B.", "...", "..#"]);
  });

  it("says a lock is in the way", () => {
    const b = bench(["...", "...", "..C"], {}, { symmetry: "rotational" });
    b.studio.run({ type: "lock", squares: [8] });
    expect(b.can("blackSquares.add")).toBe("A locked letter is in the way");
  });

  it("alone is offered only where there is a partner to leave", () => {
    expect(
      bench(["#..", "...", "..."]).offered("blackSquares.removeOnly"),
    ).toBe(false);
  });

  it("symmetry turns off and on", () => {
    const b = bench(["..."], {}, { symmetry: "leftRight" });
    expect(b.title("blackSquares.symmetry")).toBe("Turn symmetry off");
    b.run("blackSquares.symmetry");
    expect(b.studio.read().document.rules.symmetry).toBe("none");
    b.run("blackSquares.symmetry");
    expect(b.studio.read().document.rules.symmetry).toBe("rotational");
  });
});

describe("a selected area", () => {
  it("has its own commands in place of the entry's", () => {
    const b = bench(GRID, area(0, 1, 2, 3));
    for (const id of [
      "fill.clearEntry",
      "locks.entry",
      "blackSquares.add",
      "clues.write",
    ])
      expect(b.offered(id), id).toBe(false);
    for (const id of [
      "fill.clearArea",
      "locks.area",
      "blackSquares.addArea",
      "autofill.area",
      "select.none",
    ])
      expect(b.offered(id), id).toBe(true);
    expect(bench().offered("fill.clearArea")).toBe(false);
  });

  it("one square is not an area, unless squares are being selected by tapping", () => {
    expect(bench(GRID, area(0)).offered("fill.clearArea")).toBe(false);
    expect(
      bench(GRID, { ...area(0), selecting: true }).offered("fill.clearArea"),
    ).toBe(true);
  });

  it("clears as one step, or keeps crossing entries, or only suggestions", () => {
    const b = bench(["CAT.", "O.E.", "DON."], area(0, 1, 2, 4, 5, 6));
    suggest(b.studio, [5], "X");
    expect(b.loses("fill.clearAreaSuggestions")).toEqual([5]);
    b.run("fill.clearAreaSuggestions");
    expect(b.grid()).toEqual(["CAT.", "O.E.", "DON."]);
    b.run("fill.clearAreaKeep");
    expect(b.grid()).toEqual(["C.T.", "O.E.", "DON."]);
    b.run("fill.clearArea");
    expect(b.grid()).toEqual(["....", "....", "DON."]);
  });

  it("builds a grid over suggestions, and says how many letters go", () => {
    const b = bench(["CAT", "...", "..."], area(0));
    expect(b.says("autofill.build")).toBeNull();
    suggest(b.studio, [3, 4], "XY");
    expect(b.loses("autofill.build")).toEqual([3, 4]);
    expect(b.says("autofill.build")).toBe("Removes 2 letters");
  });

  it("names only two of the entries it takes letters from", () => {
    const b = bench(["ABC", "DEF", "GHI"], area(0, 1, 2));
    expect(b.says("fill.clearArea")).toBe(
      "Clearing also takes letters from ADG, BEH and 1 more.",
    );
  });

  it("locks what has letters, and unlocks when all of them are", () => {
    const b = bench(["A.C"], area(0, 1, 2));
    b.run("locks.area");
    expect(b.title("locks.area")).toBe("Unlock selection");
    b.run("locks.area");
    expect(b.title("locks.area")).toBe("Lock selection");
  });

  it("becomes black squares, or has them taken out", () => {
    const b = bench(["A.#", "..."], area(0, 1, 2));
    b.run("blackSquares.removeArea");
    expect(b.grid()).toEqual(["A..", "..."]);
    expect(b.offered("blackSquares.removeArea")).toBe(false);
    expect(b.says("blackSquares.addArea")).toBe("Removes 1 letter");
    b.run("blackSquares.addArea");
    expect(b.grid()).toEqual(["###", "..."]);
  });

  it("is circled, shaded and let go of", () => {
    const b = bench(["AB#"], area(0, 1, 2));
    expect(b.title("marks.circle")).toBe("Add circles");
    b.run("marks.circle");
    b.run("marks.shade");
    const { circled, shaded } = b.studio.read().view.slices;
    expect([...circled]).toEqual([0, 1]);
    expect([...shaded]).toEqual([0, 1]);
    expect(b.title("marks.circle")).toBe("Remove circles");
    expect(b.title("marks.shade")).toBe("Remove shading");
    b.run("select.none");
    expect(b.studio.session.read().area).toBeNull();
  });
});

describe("autofill", () => {
  const surveyed = (
    b: ReturnType<typeof bench>,
    over: Partial<Survey> = {},
  ) => {
    const { view } = b.studio.read();
    b.autofill.survey.set({
      status: "ready",
      view,
      behind: false,
      survey: {
        requestId: "s",
        entries: view.entries.map(({ dir, row, col, squares }, i) => ({
          place: { dir, row, col },
          squares,
          wordsThatFit: 100 - i,
          remaining: null,
          only: null,
        })),
        letters: [],
        fillable: "yes",
        stuck: null,
        trouble: null,
        ...over,
      },
    });
  };

  it("waits for the word list, and says so", () => {
    const b = bench();
    expect(b.can("autofill.grid")).toBe("The word list is still loading");
    b.autofill.survey.set({ status: "failed", code: "wordListUnavailable" });
    expect(b.can("autofill.grid")).toBe("The word list didn’t load");
  });

  it("fills the grid, the area, or round the entry", () => {
    const b = bench(["CAT", "...", "..."]);
    surveyed(b);
    b.run("autofill.grid");
    b.studio.session.set({ cursor: 3 });
    b.run("autofill.around");
    b.studio.session.set(area(6, 7));
    b.run("autofill.area");
    expect(b.starts).toEqual(["all", [3, 4, 5, 0, 6, 1, 7, 2, 8], [6, 7]]);
  });

  it("has nothing to fill where the maker has filled every square", () => {
    const b = bench(["CAT", "..."], area(0, 1));
    surveyed(b);
    expect(b.can("autofill.area")).toBe("Nothing to fill there");
    const full = bench(["CAT"]);
    surveyed(full);
    expect(full.can("autofill.grid")).toBe("Every entry is filled");
  });

  it("one key starts it and stops it", () => {
    const b = bench();
    surveyed(b);
    const press = {
      key: "Enter",
      ctrlKey: true,
      metaKey: false,
      shiftKey: false,
      altKey: false,
    };
    const has = () => actionForKey(b.actions, press, false, b.context)?.id;
    expect(has()).toBe("autofill.grid");
    b.autofill.run.set(workingRun());
    expect(has()).toBe("autofill.stop");
    // The letters are not in the grid yet: nothing says how it ended.
    b.autofill.run.set(endedRun({ ending: "ranOutOfTime", placed: false }));
    expect(has()).toBe("autofill.stop");
    expect(b.offered("autofill.longer")).toBe(false);
    b.autofill.run.set(endedRun({ ending: "ranOutOfTime" }));
    expect(has()).toBe("autofill.grid");
    expect(b.offered("autofill.longer")).toBe(true);
    b.autofill.run.set(endedRun({ ending: "filled" }));
    expect(b.offered("autofill.longer")).toBe(false);
  });

  it("goes to the unfilled entry with the fewest words that fit", () => {
    const b = bench(["CAT", "...", "..."]);
    surveyed(b);
    b.run("fill.hardest");
    // 3 Down is last in the list, and starts at the T.
    expect(b.studio.session.read()).toMatchObject({
      cursor: 5,
      direction: "down",
    });
  });

  it("shows why the grid can't be filled, only when it can't", () => {
    const b = bench(["CAT", "...", "..."]);
    surveyed(b);
    expect(b.offered("fill.why")).toBe(false);
    surveyed(b, {
      fillable: "no",
      trouble: {
        kind: "noWords",
        entry: { dir: "down", row: 0, col: 1 },
        letters: "A??",
      },
    });
    b.run("fill.why");
    // Its first empty square.
    expect(b.studio.session.read()).toMatchObject({
      cursor: 4,
      direction: "down",
    });
    expect(b.shown).toEqual(["fill"]);
  });

  it("accepts or clears every suggestion", () => {
    const b = bench(["...", "..."]);
    expect(b.can("fill.acceptAll")).toBe("No suggestions in the grid");
    suggest(b.studio, [0, 1], "AB");
    b.run("fill.clearAll");
    expect(b.grid()).toEqual(["...", "..."]);
    b.studio.undo();
    b.run("fill.acceptAll");
    expect(b.studio.read().view.slices.suggested.size).toBe(0);
  });

  it("takes gray black squares along: all of them, an area's, or one", () => {
    const b = bench(["....", "....", "...."], area(0, 1, 2, 3));
    b.studio.run({ type: "suggest", squares: [], values: [], blocks: [3, 11] });
    suggest(b.studio, [0, 1], "AB");
    const gray = () => [...b.studio.read().view.slices.suggestedBlocks];
    expect(gray()).toEqual([3, 11]);
    b.run("fill.clearAll");
    expect(b.grid()).toEqual(["....", "....", "...."]);
    b.studio.undo();

    expect(b.loses("fill.clearAreaSuggestions")).toEqual([0, 1, 3]);
    b.run("fill.clearAreaSuggestions");
    expect(b.grid()).toEqual(["....", "....", "...#"]);
    b.studio.undo();
    b.run("fill.acceptArea");
    expect(gray()).toEqual([11]);
    expect(b.studio.read().view.slices.suggested.size).toBe(0);
    expect(b.offered("fill.acceptArea")).toBe(false);

    b.studio.session.set({ cursor: 11, area: null });
    b.run("blackSquares.accept");
    expect(gray()).toEqual([]);
    expect(b.offered("blackSquares.accept")).toBe(false);
    b.run("blackSquares.remove");
    expect(b.grid()).toEqual(["AB.#", "....", "...."]);
  });
});

describe("on a phone", () => {
  it("squares are selected by tapping, and a rebus has a command everywhere", () => {
    const b = bench(["...", "..."], {}, { touch: true });
    expect(bench().offered("select.squares")).toBe(false);
    b.run("fill.rebus");
    expect(boardInput(b.studio).rebus.read()?.entry.cell).toBe(0);
    b.run("select.squares");
    expect(b.studio.session.read()).toMatchObject({ selecting: true });
    expect(b.offered("select.squares")).toBe(false);
  });
});

it("a puzzle open for reading only can be looked at and not changed", () => {
  const b = bench(GRID, {}, { editable: false });
  const looks = new Set([
    "fill.words",
    "fill.next",
    "fill.hardest",
    "fill.why",
    "clues.write",
    "words.lookUp",
    "select.all",
    "select.entry",
    "select.squares",
    "select.none",
    "select.switch",
  ]);
  for (const action of b.actions)
    if (!looks.has(action.id))
      expect(action.enabled(b.context), action.id).toBe("Open in another tab");
});

// The grid takes some keys itself (board/keys.ts). A command that lists one must do the same thing.
it("a command's key does in the grid what the command does", () => {
  const cases: [id: string, key: string, session: Partial<SessionState>][] = [
    ["blackSquares.add", ".", { cursor: 6 }],
    ["blackSquares.remove", ".", { cursor: 5 }],
    ["blackSquares.addArea", ".", area(0, 1)],
    ["fill.clearArea", "Backspace", area(0, 1, 2)],
    ["fill.clearArea", "Delete", area(0, 1, 2)],
    ["select.all", "a", {}],
    ["select.none", "Escape", area(0, 1)],
  ];
  for (const [id, key, session] of cases) {
    const byCommand = bench(GRID, session);
    byCommand.run(id);
    const byKey = bench(GRID, session);
    const input = boardInput(byKey.studio);
    const held = byKey.get(id).keys!.find((one) => one.key === key);
    expect(held, `${id} lists ${key}`).toBeDefined();
    input
      .read({
        key,
        metaKey: held!.mod === true,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
      })
      ?.forEach(input.send);
    expect(byKey.grid(), id).toEqual(byCommand.grid());
    expect(byKey.studio.session.read().area, id).toEqual(
      byCommand.studio.session.read().area,
    );
  }
});
