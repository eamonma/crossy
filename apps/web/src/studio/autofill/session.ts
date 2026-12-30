// The autofill session of one open puzzle (contracts/autofill.ts): it owns every question to the
// filler. Nothing here waits: a keystroke changes the grid at once and the answers follow it.
import { createSource } from "../../grid/source";
import type { MutableSource } from "../../grid/source";
import { FillError } from "../contracts";
import type {
  AutofillRun,
  AutofillSession,
  BuildProgress,
  BuildResult,
  BuildTraceChunk,
  Candidate,
  Command,
  EndedRun,
  FilledSquares,
  FillErrorCode,
  FillPort,
  FillProgress,
  FillRequest,
  FillResult,
  FixesRequest,
  FixesState,
  OwnWordsStore,
  PreferenceStore,
  PuzzleView,
  RunProgress,
  RunState,
  StepAnswer,
  StepQuestion,
  StepRequest,
  StudioStore,
  SurveyState,
  TraceChunk,
  WordsQuestion,
  WordsState,
} from "../contracts";
import { FILLER } from "../fill/lists";
import { samePlace } from "./entries";
import {
  builtGrid,
  fixCommand,
  madeRequest,
  placeFill,
  placeGrid,
  takes,
} from "./placing";
import {
  buildRequest,
  cannotBuild,
  gridRequest,
  listsOf,
  suggestedIn,
  themeEntriesOf,
  wordsRequest,
} from "./request";
import type { WordRules } from "./request";
import type { SearchedPuzzles } from "./searched";

/** How long a search may take, and one that is asked to go on. */
export const FILL_MS = 10_000;
export const MORE_MS = 20_000;
const BUILD_MS = 30_000;
/** How often a search says how far it is. */
const SAY_EVERY_MS = 60;
/** How long to look for a whole fill with each word that fits. */
const PROVE_MS = 120;
/** The longest look at each fix, and at all of them. */
const EACH_FIX_MS = 400;
const FIXES_MS = 6_000;
/** Lower minimum scores tried as a fix. */
const LOWER_SCORES = [80, 70, 60, 50];
/** Whoever is drawing a run and has not placed it by now never will. */
const LONGEST_HOLD_MS = 15_000;

export interface AutofillDeps {
  readonly studio: StudioStore & {
    /** Hear of a change just before it is made. */
    before(listener: () => void): () => void;
  };
  readonly fill: FillPort;
  readonly searched: SearchedPuzzles;
  readonly preferences: PreferenceStore;
  readonly ownWords: OwnWordsStore;
  /** The date, in milliseconds. */
  readonly now: () => number;
  /** `performance.now`. */
  readonly clock?: () => number;
  readonly newSeed?: () => number;
}

export interface OwnedAutofillSession extends AutofillSession {
  /** Fetch the word list and begin following the grid. Returns how to stop. */
  open(): () => void;
  /** Put letters that are waiting in the grid: the page may be about to go. */
  placeNow(): void;
}

const NO_LETTERS: ReadonlyMap<number, string> = new Map();
const NO_WORDS: WordsState = {
  question: null,
  list: [],
  status: "idle",
  behind: false,
};
const NO_FIXES: FixesState = { status: "idle", list: [] };
const NO_PROGRESS: RunProgress = {
  filled: 0,
  entries: 0,
  hardest: [],
  arrangements: 0,
  patterns: 0,
};
const randomSeed = (): number => Math.floor(Math.random() * 2 ** 31);

type Working = Extract<RunState, { status: "working" }>;

/** The run in hand, or the last one. */
interface Current {
  readonly id: string;
  readonly seed: number;
  readonly chunks: (TraceChunk | BuildTraceChunk)[];
  readonly area: readonly number[] | undefined;
  /** What a fill was asked, for fixes to start from. */
  readonly asked: FillRequest | null;
  /** The grid whose fill is in the trace, and the words it could use: as asked, or as made. */
  searched: Omit<StepRequest, keyof StepQuestion> | null;
  /** The grid it was asked about. A run fills this pattern and no other. */
  readonly view: PuzzleView;
  /** Puts letters that are waiting in the grid. */
  place: (() => void) | null;
}

export function createAutofillSession({
  studio,
  fill,
  searched,
  preferences,
  ownWords,
  now,
  clock = () => performance.now(),
  newSeed = randomSeed,
}: AutofillDeps): OwnedAutofillSession {
  const survey = createSource<SurveyState>({ status: "loading", share: 0 });
  const run = createSource<RunState>({ status: "idle" });
  const letters = createSource(NO_LETTERS);
  const words = createSource<WordsState>(NO_WORDS);
  const scores = createSource<ReadonlyMap<string, number | null>>(new Map());
  const fixes: MutableSource<FixesState> = createSource(NO_FIXES);

  let calls = 0;
  const newId = (what: string): string =>
    `${studio.read().id}/${what}/${++calls}`;
  const rules = (): WordRules => ({
    own: ownWords.read(),
    crude: preferences.read().crudeWords,
  });
  let opened = 0;
  let current: Current | null = null;
  let present: ((place: () => void) => void) | null = null;
  let fixesAsked: string | null = null;
  /** The puzzle is being changed from here. */
  let placing = false;

  // ---------------------------------------------------------------- the survey

  let surveying = false;
  let again = false;
  async function follow(): Promise<void> {
    const known = survey.read();
    if (known.status === "ready" && !known.behind)
      survey.set({ ...known, behind: true });
    again = true;
    if (surveying) return;
    surveying = true;
    const since = opened;
    while (again && since === opened) {
      again = false;
      const { document, view } = studio.read();
      try {
        const answer = await fill.survey({
          ...gridRequest(document, undefined, rules()),
          requestId: newId("survey"),
        });
        if (since !== opened) break;
        survey.set({ status: "ready", survey: answer, view, behind: again });
        void lookUpScores();
      } catch (error) {
        if (since !== opened) break;
        const code = codeOf(error);
        // A new worker has taken over: ask it. It gives up by itself after a few.
        if (code === "restarted") again = true;
        else survey.set({ status: "failed", code });
      }
    }
    surveying = false;
    if (again && since !== opened && opened > 0) void follow();
  }

  async function load(): Promise<void> {
    const since = opened;
    survey.set({ status: "loading", share: 0 });
    try {
      await fill.ready((share) => {
        if (since === opened && survey.read().status === "loading")
          survey.set({ status: "loading", share });
      });
      if (since === opened) void follow();
    } catch (error) {
      if (since === opened)
        survey.set({ status: "failed", code: codeOf(error) });
    }
  }

  // ---------------------------------------------------------------- words

  let wordsAsked: string | null = null;
  async function lookForWords(question: WordsQuestion | null): Promise<void> {
    if (wordsAsked !== null) fill.cancel(wordsAsked);
    wordsAsked = null;
    const before = words.read();
    if (question === null) return words.set(NO_WORDS);
    const same =
      before.question !== null &&
      samePlace(before.question.entry, question.entry);
    words.set({
      question,
      list: same ? before.list : [],
      status: "looking",
      behind: same,
    });
    const id = newId("words");
    wordsAsked = id;
    const found = new Map<string, Candidate>();
    // Words come in batches of dozens; one change says them all.
    let telling: ReturnType<typeof setTimeout> | undefined;
    const tell = (status: WordsState["status"]): void => {
      clearTimeout(telling);
      telling = undefined;
      if (wordsAsked === id)
        words.set({
          question,
          list: [...found.values()],
          status,
          behind: false,
        });
    };
    try {
      for await (const candidate of fill.candidates({
        ...gridRequest(
          studio.read().document,
          new Set(question.without),
          rules(),
        ),
        requestId: id,
        entry: question.entry,
        limit: question.limit,
        proveMs: PROVE_MS,
        ...(question.like !== undefined && { like: question.like }),
      })) {
        if (wordsAsked !== id) return;
        found.set(candidate.word, candidate);
        telling ??= setTimeout(tell, 16, "looking");
      }
    } catch {
      // The survey says what is wrong with the word list.
    }
    tell("done");
  }

  let lookingUp = false;
  async function lookUpScores(): Promise<void> {
    if (lookingUp) return;
    lookingUp = true;
    const { view, document } = studio.read();
    const wanted = new Set([
      ...view.entries.flatMap(({ letters }) => letters ?? []),
      ...themeEntriesOf(document),
    ]);
    const known = scores.read();
    const asked = [...wanted].filter((word) => !known.has(word));
    try {
      const answers = asked.length > 0 ? await fill.scores(asked) : [];
      const next = new Map([...known].filter(([word]) => wanted.has(word)));
      asked.forEach((word, i) => next.set(word, answers[i] ?? null));
      if (asked.length > 0 || next.size < known.size) scores.set(next);
    } catch {
      // They stay unknown, which is what the panels then say.
    }
    lookingUp = false;
    // The puzzle may have changed meanwhile. What it has now is known, or is asked for once.
    if (studio.read().document !== document && opened > 0) void lookUpScores();
  }

  // ---------------------------------------------------------------- the grid changes

  let last = studio.read();
  function changed(): void {
    const next = studio.read();
    const before = last;
    last = next;
    const { minScore, excluded, wordLists } = next.document.autofill;
    const was = before.document.autofill;
    const grid =
      next.view.slices.letters !== before.view.slices.letters ||
      next.view.slices.pattern !== before.view.slices.pattern;
    const usable =
      minScore !== was.minScore ||
      excluded !== was.excluded ||
      wordLists !== was.wordLists;
    if (next.document.answers !== before.document.answers) void lookUpScores();
    if (grid || usable) moved(grid);
  }

  /** The grid, or the words it may use, are not what they were. */
  function moved(grid: boolean): void {
    void follow();
    const { question } = words.read();
    if (question !== null) void lookForWords(question);
    if (placing) return;
    dropFixes();
    const state = run.read();
    if (state.status === "ended" && !state.stale)
      run.set({ ...state, stale: true });
    if (grid && state.status === "working") {
      fill.cancel(current!.id);
      end(state, "stopped", { gridChanged: true });
    }
  }

  /** Run commands as one undo step, without taking them for the maker's. */
  function put(commands: readonly Command[], id: string): void {
    placing = true;
    try {
      for (const command of commands) studio.run(command, { join: id });
    } finally {
      placing = false;
    }
  }

  /** A built grid is all new, and where the cursor was may be a black square now. */
  function toFirstEntry(): void {
    const first = studio.read().view.entries[0];
    if (first !== undefined)
      studio.session.set({
        cursor: first.squares[0]!,
        direction: first.dir,
        area: null,
        trying: null,
      });
  }

  // ---------------------------------------------------------------- a run

  function begin(
    kind: Working["kind"],
    id: string,
    seed: number,
    asked: FillRequest | null,
    area: readonly number[] | undefined,
  ): Current {
    const state = studio.read();
    leaveRun();
    dropFixes();
    const chunks: Current["chunks"] = [];
    const first =
      !searched.has(state.id) &&
      Object.keys(state.document.autofill.runs).length === 0;
    current = {
      id,
      seed,
      chunks,
      area,
      asked,
      searched: asked,
      view: state.view,
      place: null,
    };
    run.set({
      status: "working",
      kind,
      first,
      squares: area ?? null,
      startedAt: clock(),
      trace: { chunks },
      progress: NO_PROGRESS,
    });
    return current;
  }

  /** Let go of a run that is still going. Letters that were waiting go in. */
  function leaveRun(): void {
    current?.place?.();
    const state = run.read();
    if (state.status !== "working") return;
    fill.cancel(current!.id);
    end(state, "stopped");
  }

  type Said = FillProgress | FillResult | BuildProgress | BuildResult;
  async function hear(
    mine: Current,
    answers: AsyncIterable<Said>,
    ended: (said: FillResult | BuildResult) => void,
  ): Promise<void> {
    try {
      for await (const said of answers) {
        const state = run.read();
        if (mine !== current || state.status !== "working") return;
        if (said.trace !== undefined) mine.chunks.push(said.trace);
        if (said.type === "result") return ended(said);
        run.set({ ...state, progress: progressOf(said) });
        if ("trying" in said) letters.set(new Map(said.trying));
      }
    } catch (error) {
      const state = run.read();
      if (mine !== current || state.status !== "working") return;
      const code = codeOf(error);
      end(state, "failed", { error: code });
    }
  }

  /** A search is over. A full grid goes in when whoever is drawing it says; anything else, now. */
  function over(
    mine: Current,
    result: FillResult | BuildResult,
    found: ReadonlyMap<number, string>,
    commands: () => readonly Command[],
  ): void {
    const state = run.read();
    if (mine !== current || state.status !== "working") return;
    end(state, result.ending, {
      result,
      letters: found,
      placed: found.size === 0,
    });
    if (found.size === 0) return;
    const timer = setTimeout(() => place(), LONGEST_HOLD_MS);
    const place = (): void => {
      if (mine.place !== place) return;
      mine.place = null;
      clearTimeout(timer);
      // Only a copy saved by another tab can have changed the grid under it.
      const now = studio.read();
      if (now.editable && now.view.slices.pattern === mine.view.slices.pattern)
        put(commands(), mine.id);
      if (state.kind === "build") toFirstEntry();
      letters.set(NO_LETTERS);
      const ended = run.read();
      if (ended.status === "ended") run.set({ ...ended, placed: true });
    };
    mine.place = place;
    if (present === null || result.ending !== "filled") return place();
    present(place);
  }

  function end(
    state: Working,
    ending: EndedRun["ending"],
    more: Partial<EndedRun> = {},
  ): void {
    const { kind, first, squares, trace } = state;
    if (ending !== "failed") searched.add(studio.read().id);
    const ended: EndedRun = {
      status: "ended",
      kind,
      first,
      squares,
      trace,
      ending,
      result: null,
      letters: NO_LETTERS,
      placed: true,
      stale: false,
      gridChanged: false,
      error: null,
      fixes,
      replayable: trace.chunks.some(({ records }) => records.length > 0),
      ...more,
      progress: progressOf(more.result ?? {}, state.progress),
    };
    if (ended.placed) letters.set(NO_LETTERS);
    run.set(ended);
  }

  const record = (mine: Current): AutofillRun => {
    const { autofill } = studio.read().document;
    return {
      at: new Date(now()).toISOString(),
      engine: FILLER,
      seed: mine.seed,
      wordLists: [...listsOf(autofill)],
      minScore: mine.asked?.minScore ?? autofill.minScore,
      ownWords: ownWords.read().revision,
    };
  };

  function fillEnded(mine: Current, said: FillResult): void {
    const state = studio.read();
    const found: FilledSquares = takes(state, said.squares);
    over(mine, said, new Map(found), () =>
      placeFill(studio.read(), found, record(mine), mine.area),
    );
    if (said.ending === "cannotBeFilled" && mine.asked !== null)
      void lookForFixes({ ...mine.asked, near: said.hardest });
  }

  function start(
    { squares }: { readonly squares?: readonly number[] } = {},
    budgetMs = FILL_MS,
  ): void {
    // Letters that are waiting go in first, so this starts from what the maker will see.
    current?.place?.();
    const state = studio.read();
    if (!state.editable) return;
    const id = newId("run");
    const seed = newSeed();
    const asked: FillRequest = {
      ...gridRequest(state.document, suggestedIn(state, squares), rules()),
      requestId: id,
    };
    const mine = begin("fill", id, seed, asked, squares);
    void hear(
      mine,
      fill.autofill({
        ...asked,
        ...(squares !== undefined && { squares }),
        budgetMs,
        seed,
        trace: true,
        everyMs: SAY_EVERY_MS,
      }),
      (said) => fillEnded(mine, said as FillResult),
    );
  }

  function build(): void {
    current?.place?.();
    const state = studio.read();
    if (!state.editable || cannotBuild(state.document) !== null) return;
    const id = newId("run");
    const seed = newSeed();
    const asked = buildRequest(state.document, rules());
    const mine = begin("build", id, seed, null, undefined);
    void hear(
      mine,
      fill.buildAround({
        ...asked,
        requestId: id,
        budgetMs: BUILD_MS,
        seed,
        trace: true,
        everyMs: SAY_EVERY_MS,
      }),
      (said) => {
        const grid = builtGrid(said as BuildResult, asked.themeEntries);
        if (grid !== null)
          mine.searched = {
            ...madeRequest(grid, asked),
            requestId: id,
          };
        const put = new Map(takes(studio.read(), grid?.letters ?? []));
        over(mine, said, put, () =>
          grid === null ? [] : placeGrid(studio.read(), grid, record(mine)),
        );
      },
    );
  }

  function resume(): void {
    const state = run.read();
    if (state.status !== "ended") return;
    current?.place?.();
    if (state.kind === "build") return build();
    const mine = current!;
    const goesOn =
      !state.stale &&
      (state.ending === "stopped" || state.ending === "ranOutOfTime") &&
      studio.read().editable;
    if (!goesOn) return fresh();
    dropFixes();
    run.set({
      status: "working",
      kind: "fill",
      first: state.first,
      squares: state.squares,
      startedAt: clock(),
      trace: state.trace,
      progress: state.progress,
    });
    void hear(mine, fill.resume(mine.id, MORE_MS), (said) =>
      fillEnded(mine, said as FillResult),
    ).then(() => {
      // The filler that ran it has gone: search again from the start.
      const now = run.read();
      if (now.status === "ended" && now.error === "badRequest") fresh();
    });
    function fresh(): void {
      start(mine.area === undefined ? {} : { squares: mine.area }, MORE_MS);
    }
  }

  async function explainStep(step: StepQuestion): Promise<StepAnswer | null> {
    const mine = current;
    if (mine === null || mine.searched === null) return null;
    try {
      const answer = await fill.explainStep({
        ...mine.searched,
        ...step,
        requestId: newId("step"),
      });
      return mine === current ? answer : null;
    } catch {
      return null;
    }
  }

  // ---------------------------------------------------------------- fixes

  function dropFixes(): void {
    if (fixesAsked !== null) fill.cancel(fixesAsked);
    fixesAsked = null;
    fixes.set(NO_FIXES);
  }

  async function lookForFixes(
    asked: FillRequest & Pick<FixesRequest, "near">,
  ): Promise<void> {
    dropFixes();
    const { document, view } = studio.read();
    const { rules } = document;
    const id = newId("fixes");
    fixesAsked = id;
    let list: FixesState["list"] = [];
    fixes.set({ status: "looking", list });
    const drawnSquares = asked.pattern.join("");
    const lower = LOWER_SCORES.filter((score) => score < asked.minScore);
    try {
      for await (const fix of fill.suggestFixes({
        ...asked,
        requestId: id,
        suggested: [...view.slices.suggested].filter(
          (square) => drawnSquares[square] !== ".",
        ),
        symmetry: rules.symmetry,
        minEntryLength: rules.minEntryLength,
        uncheckedAllowed: rules.uncheckedAllowed,
        minScores: lower,
        eachMs: EACH_FIX_MS,
        budgetMs: FIXES_MS,
      })) {
        if (fixesAsked !== id) return;
        list = [...list, fix];
        fixes.set({ status: "looking", list });
      }
    } catch {
      // Without fixes the ending still says what is wrong.
    }
    if (fixesAsked === id) fixes.set({ status: "done", list });
  }

  // ----------------------------------------------------------------

  return {
    survey,
    run,
    letters,
    fixes,
    words,
    scores,
    askWords: (question) => void lookForWords(question),
    surveyWith: ({ letters, without }) =>
      fill.survey({
        ...gridRequest(
          studio.read().document,
          new Set(without),
          rules(),
          letters,
        ),
        requestId: newId("with"),
      }),
    findWords: (pattern, limit) =>
      fill.findWords({
        ...wordsRequest(studio.read().document, pattern, limit, rules()),
        requestId: newId("find"),
      }),
    explainStep,
    start: (options) => start(options),
    build,
    cannotBuild: () => cannotBuild(studio.read().document),
    resume,
    stop() {
      // Its letters may be waiting to be drawn: whoever presses Stop wants to be done.
      current?.place?.();
      if (run.read().status === "working") fill.cancel(current!.id);
    },
    findFixes() {
      if (fixes.read().status !== "idle") return;
      void lookForFixes({
        ...gridRequest(studio.read().document, undefined, rules()),
        requestId: "",
      });
    },
    applyFix(fix) {
      const state: RunState = run.read();
      const tried: EndedRun | null =
        state.status === "ended" && !state.stale ? state : null;
      dropFixes();
      studio.run(fixCommand(fix));
      if (tried?.ending === "cannotBeFilled" && fix.works === "yes")
        start(tried.squares === null ? {} : { squares: tried.squares });
    },
    retry: () => void load(),
    present(show) {
      present = show;
      return () => {
        if (present !== show) return;
        present = null;
        current?.place?.();
      };
    },
    placeNow: () => current?.place?.(),
    open() {
      const mine = ++opened;
      last = studio.read();
      let crude = preferences.read().crudeWords;
      const stopListening = [
        studio.subscribe(changed),
        // An edit lands on the grid it was made for: letters that are waiting go in ahead of it.
        studio.before(() => current?.place?.()),
        ownWords.subscribe(() => moved(false)),
        preferences.subscribe(() => {
          const { crudeWords } = preferences.read();
          if (crudeWords !== crude) moved(false);
          crude = crudeWords;
        }),
      ];
      void load();
      return () => {
        if (mine !== opened) return;
        opened += 1;
        for (const stop of stopListening) stop();
        leaveRun();
        dropFixes();
        void lookForWords(null);
      };
    },
  };
}

function progressOf(
  said: object,
  before: RunProgress = NO_PROGRESS,
): RunProgress {
  const known = said as Partial<RunProgress>;
  return {
    filled: known.filled ?? before.filled,
    entries: known.entries ?? before.entries,
    hardest: known.hardest ?? before.hardest,
    arrangements: known.arrangements ?? before.arrangements,
    patterns: known.patterns ?? before.patterns,
  };
}

const codeOf = (error: unknown): FillErrorCode =>
  error instanceof FillError ? error.code : "unavailable";
