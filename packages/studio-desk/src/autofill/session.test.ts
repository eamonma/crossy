// The autofill session, over the real store and a filler that says what each test scripts.
import { afterEach, describe, expect, test, vi } from "vitest";
import type {
  AutofillRequest,
  BuildAroundRequest,
  Candidate,
  CandidatesRequest,
  Dir,
  FillPort,
  FillProgress,
  FillRequest,
  FillResult,
  FixesRequest,
  SuggestedFix,
  Survey,
} from "../contracts";
import { FillError } from "../contracts";
import { createOwnWords } from "../kept/ownWords";
import {
  drawing,
  drawn,
  fakeFill,
  fakeChoices,
  fakeStudio,
  testClock,
} from "../testing";
import type { NewPuzzleOptions } from "../contracts";
import { createSearchedPuzzles } from "../kept/searched";
import { createAutofillSession } from "./session";

const settled = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

/** A question in hand: say things to it, then end it. */
class Line<T> {
  private items: T[] = [];
  private wake: (() => void) | null = null;
  private state: "open" | "ended" | Error = "open";
  say(...items: T[]) {
    this.items.push(...items);
    this.wake?.();
    return settled();
  }
  end(error?: Error) {
    this.state = error ?? "ended";
    this.wake?.();
    return settled();
  }
  async *[Symbol.asyncIterator]() {
    for (;;) {
      if (this.items.length > 0) yield this.items.shift()!;
      else if (this.state === "ended") return;
      else if (this.state !== "open") throw this.state;
      else await new Promise<void>((done) => (this.wake = done));
    }
  }
}

const surveyOf = (requestId: string): Survey => ({
  requestId,
  entries: [],
  letters: [],
  fillable: "notSure",
  stuck: null,
  trouble: null,
});
const progress = (over: Partial<FillProgress> = {}): FillProgress => ({
  type: "progress",
  requestId: "",
  filled: 1,
  entries: 6,
  trying: [],
  hardest: [],
  ms: 60,
  ...over,
});
const result = (over: Partial<FillResult> = {}): FillResult => ({
  type: "result",
  requestId: "",
  ending: "filled",
  squares: [],
  filled: 6,
  entries: 6,
  trouble: null,
  hardest: [],
  ms: 100,
  ...over,
});
/** Letters for a whole grid, from its rows. */
const letters = (rows: string[]): [number, string][] =>
  [...rows.join("")].flatMap((c, i) =>
    c === "." || c === "#" ? [] : [[i, c] as [number, string]],
  );

function setUp(
  rows: readonly string[] = ["...", "...", "..."],
  options: Partial<NewPuzzleOptions> = {},
  over: Partial<FillPort> = {},
) {
  const studio = fakeStudio(drawn(rows, options), { now: () => 1000 });
  const surveys: FillRequest[] = [];
  const fills: AutofillRequest[] = [];
  const builds: BuildAroundRequest[] = [];
  const fixesAsked: FixesRequest[] = [];
  const candidatesAsked: CandidatesRequest[] = [];
  const resumed: string[] = [];
  const cancelled: string[] = [];
  const lines: Line<never>[] = [];
  const line = () => {
    const next = new Line<never>();
    lines.push(next);
    return next as AsyncIterable<never>;
  };
  const fill: FillPort = {
    ...fakeFill(),
    survey: (request) => {
      surveys.push(request);
      return Promise.resolve(surveyOf(request.requestId));
    },
    autofill: (request) => (fills.push(request), line()),
    resume: (id) => (resumed.push(id), line()),
    buildAround: (request) => (builds.push(request), line()),
    suggestFixes: (request) => (fixesAsked.push(request), line()),
    candidates: (request) => (candidatesAsked.push(request), line()),
    cancel: (id) => void cancelled.push(id),
    ...over,
  };
  const ownWords = createOwnWords(null);
  const preferences = fakeChoices();
  const session = createAutofillSession({
    ownWords,
    preferences,
    studio,
    fill,
    searched: createSearchedPuzzles(null),
    clock: testClock(),
    newSeed: () => 7,
  });
  const close = session.open();
  return {
    studio,
    session,
    ownWords,
    preferences,
    candidatesAsked,
    close,
    surveys,
    fills,
    builds,
    fixesAsked,
    resumed,
    cancelled,
    line: () => lines.at(-1)! as unknown as Line<unknown>,
    grid: () => drawing(studio.read().document),
    ended: () => {
      const run = session.run.read();
      if (run.status !== "ended") throw new Error(`It is ${run.status}.`);
      return run;
    },
  };
}
type SetUp = ReturnType<typeof setUp>;
const type = ({ studio }: SetUp, square: number, value: string) =>
  studio.run({ type: "fill", squares: [square], values: [value] });

const WHOLE = ["ABC", "DEF", "GHI"];

afterEach(() => void vi.useRealTimers());

describe("the survey", () => {
  test("follows the grid, and a burst of typing asks once more, not once a letter", async () => {
    const it = setUp();
    await settled();
    expect(it.session.survey.read()).toMatchObject({
      status: "ready",
      behind: false,
    });
    expect(it.surveys).toHaveLength(1);
    type(it, 0, "A");
    type(it, 1, "B");
    type(it, 2, "C");
    expect(it.session.survey.read()).toMatchObject({ behind: true });
    await settled();
    expect(it.surveys).toHaveLength(3);
    expect(it.surveys.at(-1)!.pattern).toEqual(["ABC", "...", "..."]);
    expect(it.session.survey.read()).toMatchObject({
      behind: false,
      view: it.studio.read().view,
    });
  });

  test("moving the cursor or writing a clue asks nothing", async () => {
    const it = setUp();
    await settled();
    it.studio.session.set({ cursor: 3 });
    it.studio.run({ type: "setMeta", meta: { title: "Tides" } });
    await settled();
    expect(it.surveys).toHaveLength(1);
  });

  test("excluding a word asks again, since fewer words fit", async () => {
    const it = setUp();
    await settled();
    it.studio.run({ type: "exclude", word: "ABC" });
    await settled();
    expect(it.surveys.at(-1)!.excluded).toEqual(["ABC"]);
  });

  test("says how much of the word list has come, then that it failed, and tries again", async () => {
    let fail = true;
    let hear: (share: number) => void = () => {};
    let give: (error?: Error) => void = () => {};
    const it = setUp(undefined, undefined, {
      ready: (heard) => {
        hear = heard!;
        return new Promise((done, no) => {
          give = () =>
            fail ? no(new FillError("wordListUnavailable")) : done();
        });
      },
    });
    hear(0.4);
    expect(it.session.survey.read()).toEqual({ status: "loading", share: 0.4 });
    give();
    await settled();
    expect(it.session.survey.read()).toEqual({
      status: "failed",
      code: "wordListUnavailable",
    });
    fail = false;
    it.session.retry();
    expect(it.session.survey.read()).toMatchObject({ status: "loading" });
    give();
    await settled();
    expect(it.session.survey.read().status).toBe("ready");
  });
});

describe("which words may be used", () => {
  test("one excluded for good or allowed again, and crude words, count at once", async () => {
    const it = setUp();
    await settled();
    it.ownWords.exclude("TEMPO");
    await settled();
    expect(it.surveys.at(-1)).toMatchObject({
      excluded: ["TEMPO"],
      ownWords: 1,
      crude: false,
    });
    it.preferences.set({ crudeWords: true });
    await settled();
    expect(it.surveys.at(-1)).toMatchObject({ crude: true });
    const asked = it.surveys.length;
    // Told of another choice of theirs, which changes no word.
    it.preferences.set({ ...it.preferences.read() });
    await settled();
    expect(it.surveys).toHaveLength(asked);
  });
});

describe("the words that fit an entry", () => {
  const entry = { dir: "across" as Dir, row: 0, col: 0 };
  const word = (over: Partial<Candidate>): Candidate => ({
    word: "ABC",
    score: 60,
    works: "notSure",
    ...over,
  });
  const told = async () => {
    await new Promise((done) => setTimeout(done, 20));
  };

  test("come in the order found, and a later word on one replaces the earlier", async () => {
    const it = setUp();
    it.session.askWords({ entry, limit: 40 });
    await it.line().say(word({}), word({ word: "XYZ" }));
    await told();
    expect(it.session.words.read()).toMatchObject({ status: "looking" });
    await it.line().say(word({ works: "yes" }));
    await it.line().end();
    const { list, status } = it.session.words.read();
    expect(status).toBe("done");
    expect(list.map((c) => `${c.word} ${c.works}`)).toEqual([
      "ABC yes",
      "XYZ notSure",
    ]);
  });

  test("are asked for again when the grid changes, with the old ones kept until then", async () => {
    const it = setUp();
    it.session.askWords({ entry, limit: 40 });
    await it.line().say(word({}));
    await told();
    type(it, 0, "X");
    expect(it.session.words.read()).toMatchObject({
      behind: true,
      list: [{ word: "ABC" }],
    });
    expect(it.candidatesAsked.at(-1)!.pattern[0]).toBe("X..");
    await it.line().say(word({ word: "XYZ" }));
    await told();
    expect(it.session.words.read()).toMatchObject({
      behind: false,
      list: [{ word: "XYZ" }],
    });
  });

  test("in place of a word that is there: its squares are looked at as empty", () => {
    const it = setUp(WHOLE);
    it.session.askWords({ entry, limit: 40, without: [0, 2] });
    expect(it.candidatesAsked[0]!.pattern[0]).toBe(".B.");
  });
});

test("scores are looked up for the words in the grid and the theme entries, once each", async () => {
  const asked: string[][] = [];
  const it = setUp(
    ["CAT", "...", "..."],
    { themeEntries: ["sun"] },
    {
      scores: (words) => {
        asked.push([...words]);
        return Promise.resolve(words.map((w) => (w === "CAT" ? 60 : null)));
      },
    },
  );
  await settled();
  expect([...it.session.scores.read()]).toEqual([
    ["CAT", 60],
    ["SUN", null],
  ]);
  type(it, 3, "A");
  await settled();
  it.studio.run({ type: "addThemeEntry", answer: "moon" });
  await settled();
  expect(asked).toEqual([["CAT", "SUN"], ["MOON"]]);
});

test("a survey of a change that has not been made leaves the puzzle as it is", async () => {
  const it = setUp(["AB.", "...", "..."]);
  await it.session.surveyWith({
    letters: new Map([[2, "C"]]),
    without: [0],
  });
  expect(it.surveys.map(({ pattern }) => pattern[0])).toContain(".BC");
  expect(it.grid()[0]).toBe("AB.");
});

describe("a fill", () => {
  test("shows the letters it holds while it works, and puts none of them in the puzzle", async () => {
    const it = setUp();
    it.session.start();
    expect(it.session.run.read()).toMatchObject({
      status: "working",
      kind: "fill",
      first: true,
    });
    await it.line().say(progress({ trying: [[4, "E"]], filled: 2 }));
    expect([...it.session.letters.read()]).toEqual([[4, "E"]]);
    expect(it.session.run.read()).toMatchObject({ progress: { filled: 2 } });
    expect(it.grid()).toEqual(["...", "...", "..."]);
  });

  test("goes in at once with nobody presenting, as one undo step of suggestions", async () => {
    const it = setUp();
    it.session.start();
    await it.line().say(result({ squares: letters(WHOLE) }));
    expect(it.grid()).toEqual(WHOLE);
    expect(it.ended()).toMatchObject({ ending: "filled", placed: true });
    expect(it.ended().letters.size).toBe(9);
    expect(it.session.letters.read().size).toBe(0);
    const { view, document } = it.studio.read();
    expect(view.numbers.suggestedSquares).toBe(9);
    expect(document.autofill.runs[1]).toMatchObject({ seed: 7, minScore: 50 });
    it.studio.undo();
    expect(it.grid()).toEqual(["...", "...", "..."]);
    expect(it.studio.read().canUndo).toBe(false);
  });

  test("replaces suggestions and never the maker's letters", async () => {
    const it = setUp(["A..", "...", "..."]);
    it.session.start();
    await it.line().say(result({ squares: letters(WHOLE) }));
    it.studio.run({ type: "accept", squares: [1] });
    it.session.start();
    expect(it.fills.at(-1)!.pattern).toEqual(["AB.", "...", "..."]);
    // The search stops short, so what the last fill left behind is taken out with it.
    await it
      .line()
      .say(result({ ending: "stopped", squares: [[2, "X"]], filled: 1 }));
    expect(it.grid()).toEqual(["ABX", "...", "..."]);
  });

  test("an area keeps the suggestions outside it", async () => {
    const it = setUp();
    it.session.start();
    await it.line().say(result({ squares: letters(WHOLE) }));
    it.session.start({ squares: [0, 1, 2] });
    expect(it.fills.at(-1)).toMatchObject({
      pattern: ["...", "DEF", "GHI"],
      squares: [0, 1, 2],
    });
    await it.line().say(result({ squares: letters(["XYZ", "...", "..."]) }));
    expect(it.grid()).toEqual(["XYZ", "DEF", "GHI"]);
  });

  test("stopping keeps what it had, and going on carries the trace on", async () => {
    const it = setUp();
    it.session.start();
    const id = it.fills[0]!.requestId;
    const trace = { records: new Int32Array([8, 2]), words: [] };
    await it.line().say(progress({ trace }));
    it.session.stop();
    expect(it.cancelled).toContain(id);
    await it.line().say(
      result({
        ending: "stopped",
        squares: letters(["ABC", "...", "..."]),
        trace,
      }),
    );
    expect(it.grid()).toEqual(["ABC", "...", "..."]);
    const { trace: log } = it.ended();
    expect(log.chunks).toHaveLength(2);
    expect(it.ended().replayable).toBe(true);
    it.session.resume();
    expect(it.resumed).toEqual([id]);
    await it.line().say(result({ squares: letters(WHOLE), trace }));
    expect(it.grid()).toEqual(WHOLE);
    expect(it.ended().trace.chunks).toHaveLength(3);
  });

  test("going on after the grid changed starts a new search, for longer", async () => {
    const it = setUp();
    it.session.start();
    await it.line().say(result({ ending: "ranOutOfTime", squares: [] }));
    type(it, 0, "Q");
    expect(it.ended().stale).toBe(true);
    it.session.resume();
    expect(it.resumed).toEqual([]);
    expect(it.fills.at(-1)).toMatchObject({
      budgetMs: 20_000,
      pattern: ["Q..", "...", "..."],
    });
  });

  test("a letter typed while it works stops it and puts nothing in", async () => {
    const it = setUp();
    it.session.start();
    type(it, 4, "Q");
    expect(it.ended()).toMatchObject({ ending: "stopped", gridChanged: true });
    await it.line().say(result({ ending: "stopped", squares: letters(WHOLE) }));
    expect(it.grid()).toEqual(["...", ".Q.", "..."]);
  });

  test("a filler that fails says why, and leaves the puzzle alone", async () => {
    const it = setUp();
    it.session.start();
    await it.line().end(new FillError("restarted"));
    expect(it.ended()).toMatchObject({ ending: "failed", error: "restarted" });
    expect(it.grid()).toEqual(["...", "...", "..."]);
  });

  test("only the first search on a puzzle is the first", async () => {
    const it = setUp();
    it.session.start();
    await it.line().say(result({ squares: letters(WHOLE) }));
    expect(it.ended().first).toBe(true);
    it.studio.undo();
    it.session.start();
    expect(it.session.run.read()).toMatchObject({ first: false });
  });

  test("a puzzle that is read only is not filled", () => {
    const it = setUp();
    it.studio.setEditable(false);
    it.session.start();
    expect(it.session.run.read().status).toBe("idle");
  });
});

describe("a run being drawn", () => {
  async function waiting() {
    const it = setUp();
    let place = (): void => {};
    const leave = it.session.present((given) => (place = given));
    it.session.start();
    await it.line().say(result({ squares: letters(WHOLE) }));
    expect(it.ended()).toMatchObject({ ending: "filled", placed: false });
    expect(it.grid()).toEqual(["...", "...", "..."]);
    return { ...it, place: () => place(), leave };
  }

  test("goes in when the drawing says, once", async () => {
    const it = await waiting();
    it.place();
    it.place();
    expect(it.grid()).toEqual(WHOLE);
    expect(it.ended().placed).toBe(true);
    it.studio.undo();
    expect(it.studio.read().canUndo).toBe(false);
  });

  test("goes in ahead of an edit, so the edit is on top and is undone first", async () => {
    const it = await waiting();
    type(it, 4, "Q");
    expect(it.grid()).toEqual(["ABC", "DQF", "GHI"]);
    it.studio.undo();
    expect(it.grid()).toEqual(WHOLE);
  });

  test.each([
    [
      "the drawing leaves",
      (it: Awaited<ReturnType<typeof waiting>>) => it.leave(),
    ],
    ["the puzzle closes", (it) => it.close()],
    ["another tab takes over", (it) => it.studio.setEditable(false)],
    ["the page may be going", (it) => it.session.placeNow()],
    ["another run starts", (it) => it.session.start()],
    ["the maker presses Stop", (it) => it.session.stop()],
  ] as [string, (it: Awaited<ReturnType<typeof waiting>>) => void][])(
    "goes in when %s",
    async (_, act) => {
      const it = await waiting();
      act(it);
      expect(it.grid()).toEqual(WHOLE);
    },
  );

  test("goes in by itself if the drawing never says", async () => {
    vi.useFakeTimers();
    const it = await waiting();
    vi.advanceTimersByTime(20_000);
    expect(it.grid()).toEqual(WHOLE);
  });

  test("a search that was stopped is not held back", async () => {
    const it = setUp();
    it.session.present(() => {
      throw new Error("Nothing to draw.");
    });
    it.session.start();
    await it
      .line()
      .say(
        result({ ending: "stopped", squares: letters(["ABC", "...", "..."]) }),
      );
    expect(it.grid()).toEqual(["ABC", "...", "..."]);
  });
});

describe("a grid that can't be filled", () => {
  const fix: SuggestedFix = {
    change: "clearSquare",
    squares: [0],
    entry: { dir: "across", row: 0, col: 0 },
    word: null,
    minScore: null,
    frees: null,
    wordsThatFit: null,
    works: "yes",
  };
  const near = [{ dir: "across" as Dir, row: 0, col: 0 }];

  test("looks for fixes near the trouble, and choosing one that works fills the grid", async () => {
    const it = setUp(["Q..", "...", "..."], { symmetry: "rotational" });
    it.session.start();
    await it.line().say(result({ ending: "cannotBeFilled", hardest: near }));
    expect(it.fixesAsked[0]).toMatchObject({
      pattern: ["Q..", "...", "..."],
      near,
      symmetry: "rotational",
    });
    expect(it.ended().fixes.read().status).toBe("looking");
    await it.line().say(fix);
    await it.line().end();
    expect(it.session.fixes.read()).toEqual({ status: "done", list: [fix] });
    it.session.applyFix(fix);
    expect(it.grid()[0]).toBe("...");
    expect(it.fills).toHaveLength(2);
    expect(it.session.fixes.read().status).toBe("idle");
  });

  test("fixes go when the grid changes, since they are for the grid that was", async () => {
    const it = setUp(["Q..", "...", "..."]);
    it.session.findFixes();
    await it.line().say(fix);
    type(it, 1, "U");
    expect(it.session.fixes.read()).toEqual({ status: "idle", list: [] });
    expect(it.cancelled).toContain(it.fixesAsked[0]!.requestId);
  });

  test("never offers to take out a void, which it is told is locked", () => {
    const it = setUp();
    it.studio.run({ type: "setVoid", squares: [8], on: true });
    it.session.findFixes();
    expect(it.fixesAsked[0]).toMatchObject({
      pattern: ["...", "...", "..#"],
      locked: [8],
    });
  });
});

describe("a build", () => {
  const themed = { themeEntries: ["abc"], symmetry: "none" } as const;
  const built = {
    type: "result",
    requestId: "",
    ending: "filled",
    pattern: ["ABC", "D#F", "GHI"],
    places: [{ dir: "across", row: 0, col: 0 }],
    arrangements: 1,
    patterns: 1,
    ms: 5,
  };

  test("puts everything in as suggestions in one step, the theme entries it placed too", async () => {
    const it = setUp(["...", "...", "..I"], themed);
    it.session.build();
    expect(it.builds[0]).toMatchObject({
      size: 3,
      pattern: ["...", "...", "..I"],
      themeEntries: ["ABC"],
    });
    await it.line().say(built);
    expect(it.grid()).toEqual(["ABC", "D#F", "GHI"]);
    const { slices } = it.studio.read().view;
    expect([...slices.suggested]).toEqual([0, 1, 2, 3, 5, 6, 7]);
    expect([...slices.suggestedBlocks]).toEqual([4]);
    it.studio.undo();
    expect(it.grid()).toEqual(["...", "...", "..I"]);
  });

  test("leaves what the maker put in as it was: locks, and what is on record of it", async () => {
    const it = setUp(["ABC", "...", "..I"], themed);
    it.studio.run({ type: "lock", squares: [0, 1, 2] });
    const { squares } = it.studio.read().document.grid;
    it.session.build();
    expect(it.builds[0]).toMatchObject({
      pattern: ["ABC", "...", "..I"],
      themeEntries: [],
    });
    await it.line().say({ ...built, places: [] });
    expect(it.grid()).toEqual(["ABC", "D#F", "GHI"]);
    const after = it.studio.read();
    for (const q of [0, 1, 2, 8])
      expect(after.document.grid.squares[q]).toBe(squares[q]);
    expect(after.view.slices.lockedEntries).toHaveLength(1);
    // What the run put in is what was not there.
    expect([...it.ended().letters.keys()]).toEqual([3, 5, 6, 7]);
  });

  test("a second one starts from what the maker has accepted since", async () => {
    const it = setUp(["...", "...", "..."], themed);
    it.session.build();
    await it.line().say(built);
    it.session.build();
    expect(it.builds[1]).toMatchObject({
      pattern: ["...", "...", "..."],
      themeEntries: ["ABC"],
    });
    it.session.stop();
    it.studio.run({ type: "accept", squares: [0, 1, 2] });
    it.session.build();
    expect(it.builds[2]).toMatchObject({
      pattern: ["ABC", "...", "..."],
      themeEntries: [],
    });
    await it
      .line()
      .say({ ...built, pattern: ["ABC", "XYZ", "#UV"], places: [] });
    expect(it.grid()).toEqual(["ABC", "XYZ", "#UV"]);
  });

  test("leaves its theme entries where they are for an autofill after it", async () => {
    const it = setUp(["...", "...", "..."], themed);
    it.session.build();
    await it.line().say(built);
    it.session.start();
    expect(it.fills[0]!.pattern).toEqual(["ABC", ".#.", "..."]);
    await it.line().say(result({ squares: letters(["...", "X.Y", "ZUV"]) }));
    expect(it.grid()).toEqual(["ABC", "X#Y", "ZUV"]);
  });

  test("that finds no grid changes nothing", async () => {
    const it = setUp(["ABC", ".#.", "..I"], themed);
    const { document } = it.studio.read();
    it.session.build();
    await it.line().say({
      ...built,
      ending: "cannotBeFilled",
      pattern: null,
      places: null,
    });
    expect(it.studio.read().document).toBe(document);
  });

  test.each([
    "none",
    "rotational",
    "quarterTurn",
    "leftRight",
    "upDown",
    "diagonal",
    "antiDiagonal",
  ] as const)(
    "is asked for in the puzzle's symmetry, with others to fall back on, the half turn first: %s",
    (symmetry) => {
      const it = setUp(["...", "...", "..."], { ...themed, symmetry });
      expect(it.session.cannotBuild()).toBeNull();
      it.session.build();
      expect(it.builds[0]!.symmetry).toBe(symmetry);
      const others = it.builds[0]!.otherSymmetries!;
      expect(others).not.toContain(symmetry);
      // Whatever has a quarter turn has a half turn.
      expect(others).not.toContain("quarterTurn");
      expect(others[0]).toBe(
        symmetry === "rotational" ? "leftRight" : "rotational",
      );
    },
  );

  test("leaves the cursor on the first entry, never on a black square", async () => {
    const it = setUp(["...", "...", "..."], themed);
    it.studio.session.set({ cursor: 0, direction: "down" });
    it.session.build();
    await it.line().say({
      ...built,
      pattern: ["#DF", "ABC", "GHI"],
      places: [{ dir: "across", row: 1, col: 0 }],
    });
    expect(it.studio.session.read()).toMatchObject({
      cursor: 1,
      direction: "across",
    });
  });

  test.each([
    ["notSquare", ["...", "..."], themed],
    ["themeEntries", ["...", "...", "..."], { themeEntries: ["long one"] }],
  ] as const)("is not made when: %s", (why, rows, options) => {
    const it = setUp(rows, options as Partial<NewPuzzleOptions>);
    expect(it.session.cannotBuild()).toBe(why);
    it.session.build();
    expect(it.builds).toHaveLength(0);
  });
});
