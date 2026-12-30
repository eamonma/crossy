// The desk for an app: what a maker presses comes in as text, and what to draw goes out as text
// (design/studio/DESK.md). It adds nothing to what the desk does. It names each press, and keeps what a
// screen of the website's would: which entry's words are listed, and where the caret is in a clue.
import { numberLookup, plainText, printedName, warningId } from "@crossy/clues";
import type { NavigationPrefs } from "@crossy/engine";
import type { Definition } from "@crossy/definitions";
import { Copy } from "@crossy/copy/studio";
import {
  createDocument,
  DocumentUnreadable,
  migrate,
  SchemaTooNew,
} from "@crossy/studio";
import type { NewPuzzleOptions } from "@crossy/studio";
import type { StudioDocument } from "@crossy/protocol/studio";
import { gridActions } from "../actions/gridActions";
import { puzzleActions } from "../actions/puzzleActions";
import { createActionRegistry, titleOf } from "../actions/registry";
import { entryAt, otherWords, samePlace, spellIn } from "../autofill/entries";
import { runSays, troubleSays } from "../autofill/says";
import { entryAsk } from "../board/asking";
import { boardInput } from "../board/input";
import { cluedLetters, clueChecks } from "../clues/checks";
import {
  cluesHeading,
  countStates,
  groupEntries,
  nextWithoutClue,
  statesOf,
} from "../clues/order";
import { createPrintedLines } from "../clues/printedLines";
import { createClueWriting } from "../clues/writing";
import type {
  Command,
  DeskAction,
  DeskContext,
  EntryView,
  FillPort,
  KeyValues,
} from "../contracts";
import { createDesk } from "../desk";
import { createFillClient } from "../fill/client";
import type { WorkerLike } from "../fill/client";
import { DEFAULT_LISTS } from "../fill/lists";
import type { FromWorker } from "../fill/messages";
import { createHand, handActions } from "../hand";
import { createIgnoredWarnings } from "../kept/ignoredWarnings";
import { createOwnWords } from "../kept/ownWords";
import { createSearchedPuzzles } from "../kept/searched";
import { goToEntry } from "../names";
import { newThemeEntry } from "../panels/theme";
import { createSource } from "../source";
import { createStudioStore } from "../store/studioStore";
import type { OwnedStudioStore } from "../store/studioStore";
import { read as readText, write } from "./json";
import { createStoryTeller } from "./story";
import {
  cluesView,
  fixesView,
  handView,
  puzzleView,
  reviewView,
  surveyView,
  withoutOf,
  wordsView,
  writtenView,
} from "./view";

/** What the app is told, and what the text beside it holds. */
export type Told =
  /** Carry it to the filler program, as `hear(text)`. */
  | "filler"
  /** The filler is no use any more: stop it, and start another for the next message. */
  | "fillerEnds"
  /** Call `hear("time", id)` once so many milliseconds have gone: {"id": 3, "ms": 16}. */
  | "after"
  /** What does this word mean? Answer with `hear("definition", ...)`. The text is its letters. */
  | "define"
  /** Keep this on the device: {"key": "...", "value": "..."}. */
  | "keep"
  /** Bring this on screen: {"panel": "fill", "focus": "field"}. */
  | "show"
  /** The puzzle is another one now: save what `document()` and `history()` give. */
  | "save"
  /** There is something new to read. It is said once, until the next `read`. */
  | "changed";
export type Heard =
  | "filler"
  /** The filler stopped by itself. The text says how. */
  | "fillerStopped"
  | "time"
  /** {"letters": "TEMPO", "definition": {...}}, null for a word nobody knows. With no "definition"
   * they cannot be had, and the desk asks again when it needs one. */
  | "definition"
  /** The puzzle as another device left it: {"document": {...}, "history": ...}. */
  | "document"
  /** "true" or "false": whether the puzzle can be changed here. */
  | "editable"
  /** What a person chose for every puzzle: `crudeWords` and `typing`, either or both, as in `open`. */
  | "choices";

export interface DeskOutside {
  tell(what: Told, text: string): void;
  /** The date, in milliseconds. */
  now(): number;
  /** Milliseconds since some moment. */
  elapsed(): number;
  /** An id nobody else has. */
  newId(): string;
  /** A whole number, any one under 2 to the 31st. */
  newSeed(): number;
}

export interface OpenOptions {
  readonly id: string;
  readonly document: unknown;
  readonly history?: unknown;
  readonly savedAt?: number;
  readonly cursor?: number;
  readonly direction?: "across" | "down";
  readonly editable?: boolean;
  /** What "keep" gave to be kept, by its key. */
  readonly kept?: Readonly<Record<string, string>>;
  readonly crudeWords?: boolean;
  /** How the cursor moves as someone types. */
  readonly typing?: NavigationPrefs;
  /** Letters that were found wait until `{"do": "placed"}`, so that the app can draw how they came. */
  readonly draws?: boolean;
}

/** Everything a maker does. `do` says which. */
export type Press =
  | { readonly do: "command"; readonly id: string }
  | { readonly do: "key"; readonly key: string; readonly shift?: boolean }
  | { readonly do: "square"; readonly square: number }
  | { readonly do: "area"; readonly anchor: number; readonly focus: number }
  | {
      readonly do: "draw";
      readonly adding: boolean;
      readonly squares: readonly number[];
    }
  | { readonly do: "entry"; readonly entry: number }
  | { readonly do: "nextEntry"; readonly by: 1 | -1 }
  /** The next entry with letters and no clue. */
  | { readonly do: "nextClue" }
  | { readonly do: "way" | "dismiss"; readonly key: string }
  | { readonly do: "lift"; readonly letters: string }
  | { readonly do: "hold"; readonly row: number; readonly col: number }
  | { readonly do: "addTheme"; readonly answer: string }
  | { readonly do: "removeTheme"; readonly letters: string }
  /** List the words that fit the entry the cursor is in, and go on doing so. Null: stop. */
  | {
      readonly do: "listWords";
      readonly limit: number | null;
      readonly like?: string;
    }
  | { readonly do: "word"; readonly word: string }
  | { readonly do: "tryWord"; readonly word: string | null }
  | { readonly do: "excludeWord"; readonly word: string }
  | { readonly do: "findFixes" | "retryWords" }
  | { readonly do: "fix"; readonly fix: number }
  | { readonly do: "placed" }
  | { readonly do: "writeClue"; readonly text: string }
  | { readonly do: "leaveClue" | "useOffer" }
  | { readonly do: "ignoreClueWarning"; readonly id: string }
  /** The next entry pressed has its name put in the clue, where the caret is. */
  | { readonly do: "nameEntry"; readonly caret: number }
  | {
      readonly do: "ignore";
      readonly id: string;
      readonly ignored: boolean;
    }
  /** A change a screen of its own makes, such as the title: a command of packages/studio. */
  | {
      readonly do: "change";
      readonly command: Command;
      readonly join?: string;
    };

export type Part =
  | "puzzle"
  | "place"
  | "hand"
  | "says"
  | "autofill"
  | "words"
  | "clues"
  | "review";
export interface Ask {
  /** Left out: all of them. */
  readonly parts?: readonly Part[];
  /** The versions the app has. A part that has not changed since is left out of the answer. */
  readonly have?: Partial<Record<Part, number>>;
  /** Commands to say how they are now: these, or "all" that belong where the maker is. */
  readonly commands?: readonly string[] | "all";
  /** What the search did, from this step on. */
  readonly story?: number;
  /** What has been written so far as a new theme entry, before it is added. */
  readonly written?: string;
}

export interface DeskProgram {
  /** A new puzzle's document, from its size, symmetry and theme entries. */
  create(json: string): string;
  /** {"ok": true}, or why it cannot be opened: "madeByNewer" or "damaged". */
  open(json: string): string;
  /** {"changed": true, "refused": null}. */
  press(json: string): string;
  read(json?: string): string;
  hear(what: Heard, text: string): void;
  document(): string;
  history(): string;
  close(): void;
}

export function createDeskProgram(outside: DeskOutside): DeskProgram {
  let opened: Opened | null = null;
  // One filler for every puzzle that is opened, so the word list is read once.
  let worker: WorkerLike | null = null;
  let timers = 0;
  const fill = createFillClient({
    listUrl: "",
    spawn: () =>
      (worker = {
        postMessage: (message) => outside.tell("filler", write(message)),
        terminate: () => outside.tell("fillerEnds", ""),
        onmessage: null,
        onerror: null,
        onmessageerror: null,
      }),
  });
  const desk = (): Opened => {
    if (opened === null) throw new Error("no puzzle is open");
    return opened;
  };
  return {
    create: (json) =>
      write(
        createDocument({
          ...(JSON.parse(json) as NewPuzzleOptions),
          wordLists: DEFAULT_LISTS,
        }),
      ),
    open(json) {
      const options = JSON.parse(json) as OpenOptions;
      let document: StudioDocument;
      try {
        document = migrate(options.document);
      } catch (error) {
        if (error instanceof SchemaTooNew)
          return write({ ok: false, why: "madeByNewer" });
        if (error instanceof DocumentUnreadable)
          return write({ ok: false, why: "damaged" });
        throw error;
      }
      opened?.close();
      opened = openPuzzle(
        { ...options, document },
        outside,
        fill,
        () => ++timers,
      );
      return write({ ok: true });
    },
    press: (json) => write(desk().press(JSON.parse(json) as Press)),
    read: (json) =>
      write(desk().read(json === undefined ? {} : (JSON.parse(json) as Ask))),
    hear(what, text) {
      if (what === "filler")
        worker?.onmessage?.({ data: readText(text) as FromWorker });
      else if (what === "fillerStopped") worker?.onerror?.({ message: text });
      // A timer or a word may come back to a puzzle that has been closed.
      else opened?.hear(what, text);
    },
    document: () => write(desk().store.read().document),
    history: () => write(desk().store.history()),
    close() {
      opened?.close();
      opened = null;
    },
  };
}

interface Opened {
  readonly store: OwnedStudioStore;
  press(press: Press): { changed: boolean; refused: string | null };
  read(ask: Ask): object;
  hear(what: Exclude<Heard, "filler" | "fillerStopped">, text: string): void;
  close(): void;
}

function openPuzzle(
  options: OpenOptions & { readonly document: StudioDocument },
  outside: DeskOutside,
  fill: FillPort,
  /** Never the same twice, so a timer of a puzzle that has closed cannot be taken for one of this. */
  nextTimer: () => number,
): Opened {
  const { tell, newId } = outside;
  let { typing } = options;
  const store = createStudioStore(
    {
      id: options.id,
      document: options.document,
      savedAt: options.savedAt ?? 0,
      ...(options.history !== undefined && { history: options.history }),
      ...(options.editable !== undefined && { editable: options.editable }),
    },
    outside.now,
  );
  const { session } = store;
  if (options.cursor !== undefined)
    session.set({
      cursor: Math.min(
        options.cursor,
        options.document.grid.squares.length - 1,
      ),
      direction: options.direction ?? "across",
    });

  // ---- what is outside
  const waiting = new Map<number, () => void>();
  const clock = {
    now: outside.now,
    elapsed: outside.elapsed,
    after(ms: number, run: () => void) {
      const id = nextTimer();
      waiting.set(id, run);
      tell("after", write({ id, ms }));
      return () => void waiting.delete(id);
    },
  };
  const kept = new Map(Object.entries(options.kept ?? {}));
  const storage: KeyValues = {
    getItem: (key) => kept.get(key) ?? null,
    setItem(key, value) {
      kept.set(key, value);
      tell("keep", write({ key, value }));
    },
  };
  const asked = new Map<string, (answer: Definition | null | Error) => void>();
  const definitions = {
    lookup: (letters: string) =>
      new Promise<Definition | null>((known, failed) => {
        asked.set(letters, (answer) =>
          answer instanceof Error ? failed(answer) : known(answer),
        );
        tell("define", letters);
      }),
    coverage: () => Promise.resolve({ complete: true, words: 0 }),
  };

  // ---- the desk, and what goes with it
  const ownWords = createOwnWords(storage);
  const ignored = createIgnoredWarnings(storage);
  const choices = createSource({ crudeWords: options.crudeWords === true });
  const desk = createDesk({
    store,
    fill,
    clock,
    ownWords,
    preferences: choices,
    searched: createSearchedPuzzles(storage),
    newSeed: outside.newSeed,
  });
  const { studio, autofill, says } = desk;
  const input = boardInput(studio);
  const ask = entryAsk(studio);
  const hand = createHand(studio, newId);
  const writing = createClueWriting(studio, {
    // The device keeps no saved clues yet.
    book: {
      read: () => ({ clues: {}, count: 0, failed: null }),
      subscribe: () => () => {},
      save: () => "failed",
      remove: () => {},
    },
    newId,
    today: () => new Date(outside.now()).toISOString().slice(0, 10),
  });
  const checks = clueChecks(studio, definitions, createPrintedLines());
  says.now(runSays(autofill, studio));
  says.now(troubleSays(autofill, studio));
  if (options.draws === true) autofill.present(() => {});
  const story = createStoryTeller();
  const registry = createActionRegistry<DeskAction>();
  registry.add(puzzleActions(desk.timeline));
  registry.add(handActions(hand));
  registry.add(gridActions({ touch: () => true }));
  const context: DeskContext = {
    studio,
    services: { autofill, ownWords, newId },
    layout: { show: (panel, focus) => tell("show", write({ panel, focus })) },
  };

  // ---- where the maker is
  const currentEntry = (): EntryView | undefined => {
    const { cursor, direction } = session.read();
    return entryAt(studio.read().view, cursor, direction);
  };
  /** Words are listed for whichever entry the cursor is in. */
  let list: { readonly limit: number; readonly like?: string } | null = null;
  let listed = "";
  function followWords(): void {
    const entry = list === null ? undefined : currentEntry();
    const key =
      entry === undefined
        ? ""
        : [entry.dir, entry.row, entry.col, entry.letters, write(list)].join();
    if (key === listed) return;
    listed = key;
    if (entry === undefined || list === null) return autofill.askWords(null);
    const { dir, row, col } = entry;
    const without = withoutOf(studio.read().view, entry);
    autofill.askWords({
      entry: { dir, row, col },
      ...list,
      ...(without !== undefined && { without }),
    });
  }
  /** The last word put in from the list: another from the same list takes its place, and the same one
   * again takes it out. */
  let last: { entry: EntryView; word: string; step: unknown } | null = null;
  function useWord(word: string): void {
    const entry = currentEntry();
    if (entry === undefined) return;
    const before =
      last !== null &&
      last.step === desk.timeline.step() &&
      samePlace(last.entry, entry)
        ? last
        : null;
    last = null;
    if (before !== null) store.undo();
    if (before?.word === word) return;
    const { view } = studio.read();
    const now = view.entries.find((one) => samePlace(one, entry))!;
    const join = `word:${newId()}`;
    const step = desk.timeline.step();
    for (const command of otherWords(view, now).put(word))
      studio.run(command, { join });
    if (desk.timeline.step() !== step)
      last = { entry, word, step: desk.timeline.step() };
  }
  /** The word last put in from the list, for as long as nothing has been done since. */
  const wordPut = (): string | null =>
    last !== null && last.step === desk.timeline.step() ? last.word : null;

  /** Where the caret goes in the clue that has just been changed from here. */
  let caret: number | null = null;
  const clueText = (entry: EntryView): string => {
    const clue = writing.current();
    const { entries } = studio.read().view;
    return clue === null || entry.letters === null
      ? ""
      : plainText(clue.parts, numberLookup(entries));
  };
  function nameEntry(at: number): void {
    const by = currentEntry();
    if (by === undefined) return;
    if (by.letters === null)
      return studio.refuse({ text: Copy.studioControls.not.filled });
    const put = (text: string, named: EntryView, from: number): number => {
      const [head, tail] = [text.slice(0, from), text.slice(from)];
      const before = head === "" || /\s$/.test(head) ? head : `${head} `;
      const name = before + printedName(named);
      // A word that follows keeps its space. A comma or a period needs none.
      const between = /^[A-Za-z0-9]/.test(tail) ? " " : "";
      writing.write([{ t: name + between + tail }], `name:${newId()}`);
      caret = name.length;
      return name.length;
    };
    ask.ask({
      by,
      keys: true,
      take(named, or) {
        const text = clueText(by);
        put(text, named, at);
        if (or !== null)
          ask.named.set({
            entry: named,
            or,
            swap: () => void put(text, or, at),
          });
      },
    });
  }

  function addTheme(written: string): void {
    const entry = newThemeEntry(studio.read().document, written);
    if ("wrong" in entry) return studio.refuse({ text: entry.wrong });
    studio.run({ type: "addThemeEntry", answer: entry.answer });
  }

  function pressSquare(square: number): void {
    if (ask.now.read() !== null) return ask.press(square);
    const { cursor, area, selecting, tool } = session.read();
    const { shape, pattern } = studio.read().view.slices;
    if (hand.read() !== null)
      return hand.moveTo(Math.floor(square / shape.cols), square % shape.cols);
    if (tool === "blackSquares")
      return studio.run({
        type: pattern.blocks.has(square) ? "removeBlock" : "addBlock",
        squares: [square],
      });
    input.press([
      selecting
        ? { type: "selectArea", anchor: area?.anchor ?? cursor, focus: square }
        : { type: "placeCursor", square },
    ]);
  }

  function pressKey(key: string, shiftKey: boolean): void {
    const e = { key, shiftKey, ctrlKey: false, metaKey: false, altKey: false };
    if (!ask.key(e, typing)) input.press(input.read(e, typing) ?? []);
  }

  function perform(press: Press): void {
    const { entries } = studio.read().view;
    switch (press.do) {
      case "command": {
        const action = registry.list().find(({ id }) => id === press.id);
        if (action === undefined) throw new Error(`no command ${press.id}`);
        // A button drawn a moment ago may not belong here any more.
        if (action.applies?.(context) !== false) desk.do(action, context);
        return;
      }
      case "key":
        return pressKey(press.key, press.shift === true);
      case "square":
        return pressSquare(press.square);
      case "area":
        return input.press([{ ...press, type: "selectArea" }]);
      case "draw":
        return studio.run({
          type: press.adding ? "addBlock" : "removeBlock",
          squares: press.squares,
        });
      case "entry": {
        const entry = entries[press.entry];
        if (entry !== undefined) goToEntry(studio, entry);
        return;
      }
      case "nextEntry": {
        const entry = currentEntry();
        const at = entry === undefined ? -1 : entries.indexOf(entry);
        const next = entries.at((at + press.by) % entries.length);
        if (next !== undefined) goToEntry(studio, next);
        return;
      }
      case "nextClue": {
        writing.leave();
        const { document, view } = studio.read();
        const states = statesOf(view.entries, document.answers, () => 0);
        const next = nextWithoutClue(
          groupEntries(view.entries, states, "number"),
          states,
          view.entries.indexOf(currentEntry()!),
        );
        return next === null
          ? studio.refuse({ text: cluesHeading(countStates(states)) })
          : writing.select(next);
      }
      case "way":
        return; // what it was beside has gone
      case "dismiss":
        return says.dismiss(press.key);
      case "lift":
        return hand.lift(press.letters);
      case "hold":
        return hand.moveTo(press.row, press.col);
      case "addTheme":
        return addTheme(press.answer);
      case "removeTheme":
        return studio.run({ type: "removeThemeEntry", letters: press.letters });
      case "listWords":
        list =
          press.limit === null
            ? null
            : {
                limit: press.limit,
                ...(press.like !== undefined && { like: press.like }),
              };
        return;
      case "word":
        return useWord(press.word);
      case "tryWord": {
        const entry = currentEntry();
        const { word } = press;
        session.set({
          trying:
            word === null || entry === undefined
              ? null
              : {
                  squares: entry.squares,
                  values: spellIn(studio.read().view, entry, word),
                },
        });
        return;
      }
      case "excludeWord":
        studio.run({ type: "exclude", word: press.word });
        return says.news({
          text: Copy.studioWords.fill.excluded({ word: press.word }),
          undo: true,
        });
      case "findFixes":
        return autofill.findFixes();
      case "retryWords":
        return autofill.retry();
      case "fix": {
        const fix = autofill.fixes.read().list[press.fix];
        if (fix !== undefined) autofill.applyFix(fix);
        return;
      }
      case "placed":
        return autofill.placeNow();
      case "writeClue":
        return writing.write([{ t: press.text }]);
      case "leaveClue":
        return writing.leave();
      case "useOffer":
        return writing.copyOffered();
      case "ignoreClueWarning": {
        const at = entries.indexOf(currentEntry()!);
        const warning = warnings()[at]?.find(
          (one) => warningId(one) === press.id,
        );
        if (warning !== undefined) writing.ignore(warning);
        return;
      }
      case "nameEntry":
        return nameEntry(press.caret);
      case "ignore":
        return ignored.set(options.id, press.id, press.ignored);
      case "change":
        return studio.run(
          press.command,
          press.join === undefined ? {} : { join: press.join },
        );
    }
  }

  // ---- what there is to read
  const warnings = () => {
    const { document, view } = studio.read();
    return checks.find(
      view.entries,
      document.answers,
      checks.definitions.read(),
    );
  };
  const surveyNow = () => {
    const state = autofill.survey.read();
    const { slices } = studio.read().view;
    return state.status === "ready" &&
      state.view.slices.pattern === slices.pattern
      ? state.survey
      : null;
  };
  const parts: Record<
    Part,
    { of: () => readonly unknown[]; make: () => object | null }
  > = {
    puzzle: {
      of: () => {
        const { document, editable } = studio.read();
        return [document, editable];
      },
      make: () => puzzleView(studio.read()),
    },
    place: {
      of: () => [
        studio.read().view.entries,
        session.read(),
        ask.now.read(),
        input.rebus.read(),
      ],
      make() {
        const { cursor, direction, area, selecting, tool, trying } =
          session.read();
        const { entries } = studio.read().view;
        const entry = currentEntry();
        const asking = ask.now.read();
        const crossing = entries.findIndex(
          (one) => one !== entry && one.squares.includes(cursor),
        );
        return {
          cursor,
          direction,
          entry: entry === undefined ? null : entries.indexOf(entry),
          crossing: crossing < 0 ? null : crossing,
          area: area?.squares ?? null,
          selecting,
          tool,
          trying,
          rebus: input.rebus.read()?.entry.letters ?? null,
          /** The grid is asked for an entry, for the clue at this one. */
          asking: asking === null ? null : { aim: asking.aim },
        };
      },
    },
    hand: {
      of: () => [hand.read()],
      make() {
        const inHand = hand.read();
        return inHand && handView(inHand, studio.read().view);
      },
    },
    says: {
      of: () => [says.read()],
      make: () =>
        says.read().map(({ way, ...one }) => ({
          ...one,
          way: way?.label ?? null,
        })),
    },
    autofill: {
      of: () => [
        autofill.run.read(),
        autofill.survey.read(),
        autofill.fixes.read(),
        studio.read().view,
      ],
      make() {
        const run = autofill.run.read();
        const survey = autofill.survey.read();
        return {
          run:
            run.status === "idle"
              ? null
              : {
                  status: run.status,
                  kind: run.kind,
                  progress: run.progress,
                  /** The squares it may fill, when it was asked for some of them. */
                  squares: run.squares,
                  ending: run.status === "ended" ? run.ending : null,
                  /** The letters are in, or never will be. */
                  placed: run.status === "ended" && run.placed,
                  stale: run.status === "ended" && run.stale,
                },
          words: {
            status: survey.status,
            share: survey.status === "loading" ? survey.share : null,
          },
          survey: surveyView(surveyNow(), studio.read().view),
          fixes: fixesView(autofill.fixes.read(), studio.read()),
        };
      },
    },
    words: {
      of: () => [
        autofill.words.read(),
        autofill.survey.read(),
        studio.read().view,
        currentEntry(),
        list,
        wordPut(),
      ],
      make() {
        const entry = currentEntry();
        return entry === undefined || list === null
          ? null
          : {
              ...wordsView(entry, autofill, surveyNow(), studio.read().view),
              put: wordPut(),
            };
      },
    },
    clues: {
      of: () => [
        studio.read().document,
        checks.definitions.read(),
        writing.chosen.read(),
        currentEntry(),
        caret,
      ],
      make() {
        const { document, view } = studio.read();
        const entry = currentEntry();
        const { letters } = entry ?? { letters: null };
        checks.definitions.want([
          ...cluedLetters(view.entries, document.answers),
          ...(letters === null ? [] : [letters]),
        ]);
        const clue = writing.current();
        return {
          ...cluesView(studio.read(), warnings()),
          field:
            entry === undefined || letters === null
              ? null
              : {
                  text: clueText(entry),
                  final: document.answers[letters]?.final === clue?.id,
                  accepted: clue?.accepted === true,
                  caret,
                },
          definition:
            letters === null ? null : checks.definitions.read().get(letters),
        };
      },
    },
    review: {
      of: () => [
        studio.read().document,
        ignored.read(options.id),
        checks.definitions.read(),
      ],
      make: () =>
        reviewView(studio.read(), ignored.read(options.id), warnings()),
    },
  };
  const versions = new Map<Part, { of: readonly unknown[]; at: number }>();
  function versionOf(part: Part): number {
    const of = parts[part].of();
    const known = versions.get(part);
    if (known !== undefined && of.every((one, i) => one === known.of[i]))
      return known.at;
    const at = (known?.at ?? 0) + 1;
    versions.set(part, { of, at });
    return at;
  }
  const row = (action: DeskAction) => {
    const can = action.enabled(context);
    const { short, group, target } = action;
    return {
      id: action.id,
      title: titleOf(action, context),
      short:
        short === undefined
          ? titleOf(action, context)
          : typeof short === "string"
            ? short
            : short(context),
      group,
      target,
      reason: can === true ? null : can,
      preview: can === true ? (action.preview?.(context) ?? null) : null,
      loses: can === true ? (action.loses?.(context) ?? []) : [],
      checked: action.checked?.(context) ?? null,
    };
  };

  // ---- telling the app
  let told = false;
  const changed = (): void => {
    if (told) return;
    told = true;
    tell("changed", "");
  };
  let saved = store.read().document;
  const stops = [
    store.subscribe(() => {
      const { document } = store.read();
      if (document !== saved) {
        saved = document;
        tell("save", "");
      }
      followWords();
      changed();
    }),
    session.subscribe(() => {
      followWords();
      changed();
    }),
    ...[
      autofill.run,
      autofill.survey,
      autofill.fixes,
      autofill.words,
      autofill.letters,
      hand,
      says,
      ignored,
      ask.now,
      input.rebus,
      writing.chosen,
      checks.definitions,
    ].map((source) => source.subscribe(changed)),
    desk.open(),
  ];

  return {
    store,
    press(press) {
      const before = everything();
      if (press.do !== "leaveClue") caret = null;
      // The button goes with what it is beside as the press begins, so it is found first.
      const way =
        press.do === "way"
          ? says.read().find(({ key }) => key === press.key)?.way
          : undefined;
      says.press(way?.run ?? (() => perform(press)));
      followWords();
      const refused = says.read().find(({ kind }) => kind === "refusal");
      return {
        changed: everything().some((part, i) => part !== before[i]),
        refused: refused?.text ?? null,
      };
    },
    read({ parts: some, have = {}, commands, story: from, written }) {
      told = false;
      const wanted = some ?? (Object.keys(parts) as Part[]);
      const versions = Object.fromEntries(
        wanted.map((part) => [part, versionOf(part)]),
      );
      return {
        versions,
        ...Object.fromEntries(
          wanted
            .filter((part) => have[part] !== versions[part])
            .map((part) => [part, parts[part].make()]),
        ),
        ...(commands !== undefined && {
          commands: registry
            .list()
            .filter(
              (action) =>
                (commands === "all" || commands.includes(action.id)) &&
                action.applies?.(context) !== false,
            )
            .map(row),
        }),
        ...(from !== undefined && {
          story: story.tell(autofill.run.read(), from),
        }),
        ...(written !== undefined && {
          written: writtenView(written, studio.read()),
        }),
      };
    },
    hear(what, text) {
      switch (what) {
        case "time": {
          const id = Number(text);
          const run = waiting.get(id);
          waiting.delete(id);
          return run?.();
        }
        case "definition": {
          const { letters, definition } = JSON.parse(text) as {
            letters: string;
            definition?: Definition | null;
          };
          asked.get(letters)?.(
            definition === undefined ? new Error("no definitions") : definition,
          );
          asked.delete(letters);
          return;
        }
        case "document": {
          const { document, history } = JSON.parse(text) as {
            document: unknown;
            history?: unknown;
          };
          autofill.halt();
          return store.replace(migrate(document), history);
        }
        case "choices": {
          const chosen = JSON.parse(text) as Pick<
            OpenOptions,
            "crudeWords" | "typing"
          >;
          typing = chosen.typing ?? typing;
          return choices.set({
            crudeWords: chosen.crudeWords ?? choices.read().crudeWords,
          });
        }
        case "editable":
          return store.setEditable(text === "true");
      }
    },
    close() {
      writing.leave();
      stops.forEach((stop) => stop());
    },
  };

  function everything(): readonly unknown[] {
    return [
      store.read().document,
      write(session.read()),
      hand.read(),
      ask.now.read(),
      autofill.run.read(),
      autofill.fixes.read(),
      input.rebus.read(),
      list,
      ignored.read(options.id),
      ownWords.read(),
      choices.read(),
    ];
  }
}
