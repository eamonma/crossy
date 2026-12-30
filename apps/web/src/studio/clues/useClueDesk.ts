// What the clue screens share: the entry in hand, which of its clues is in the field, every
// entry's state and warnings, and the edits. It reads the open puzzle's store and changes the
// puzzle only through its commands.
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  usePreferences,
  useSession,
  useStudio,
  type StudioPreferences,
  type StudioServices,
  type StudioStore,
} from "../contracts";
import {
  useKnownDefinitions,
  type KnownDefinitions,
} from "../definitions/definitionStore";
import {
  NO_REST,
  numberLookup,
  recordOf,
  restOf,
  shownClue,
  starsIn,
} from "@crossy/clues";
import type {
  Answers,
  Clue,
  ClueState,
  ClueWarning,
  EntryView,
  Letters,
  NumberLookup,
  Rest,
  Stars,
} from "@crossy/clues";
import { clueChecks } from "./clueWarnings";
import {
  NEW_DRAFT,
  clueInField,
  countStates,
  createClueWriting,
  entryAsk,
  entryAtCursor,
  groupEntries,
  nextWithoutClue,
  statesOf,
  step,
} from "@crossy/studio-desk";
import type {
  ClueBook,
  ClueBookState,
  ClueCounts,
  ClueOrder,
  ClueView,
  ClueWriting,
  EntryAsk,
  EntryGroup,
} from "@crossy/studio-desk";

import { useSource } from "../../grid/source";

export interface ClueDesk {
  readonly entries: readonly EntryView[];
  readonly answers: Answers;
  readonly numbers: NumberLookup;
  readonly editable: boolean;
  /** The entry the cursor is in, as an index into `entries`. */
  readonly current: number | null;
  /** The clue in the field. Null when the entry has none, or a new draft is being started. */
  readonly clue: Clue | null;
  readonly startingDraft: boolean;
  /** By entry index. */
  readonly warnings: readonly (readonly ClueWarning[])[];
  readonly states: readonly ClueState[];
  readonly counts: ClueCounts;
  readonly order: ClueOrder;
  readonly groups: readonly EntryGroup[];
  readonly known: KnownDefinitions;
  readonly book: ClueBookState;
  readonly preferences: StudioPreferences;
  /** The rest of this answer, going by the clue in the field. */
  readonly rest: Rest;
  readonly stars: Stars;
  /** The grid, to ask for an entry. */
  readonly ask: EntryAsk;
  readonly act: ClueActions;
}

export interface ClueActions extends ClueWriting {
  step(by: 1 | -1): void;
  /** Go to the next entry that needs a clue. False when there is none. */
  nextWithoutClue(): boolean;
  setOrder(order: ClueOrder): void;
  removeSaved(letters: Letters, index: number): void;
  wantDefinitions(letters: readonly string[]): void;
  setShowDefinitions(on: boolean): void;
  undo(): void;
  redo(): void;
}

const today = (): string => new Date().toISOString().slice(0, 10);

export function useClueDeskState(
  studio: StudioStore,
  services: Pick<StudioServices, "definitions" | "preferences" | "newId">,
  clueBook: ClueBook,
  view: ClueView,
): ClueDesk {
  const entries = useStudio(studio, (s) => s.view.entries);
  const answers: Answers = useStudio(studio, (s) => s.document.answers);
  const editable = useStudio(studio, (s) => s.editable);
  const session = useSession(studio.session, (s) => s);
  const preferences = usePreferences(services.preferences);
  const book = useSyncExternalStore(
    clueBook.subscribe,
    clueBook.read,
    clueBook.read,
  );
  const [order, setOrder] = useState<ClueOrder>("number");
  const [writing] = useState(() =>
    createClueWriting(studio, { book: clueBook, newId: services.newId, today }),
  );
  const chosen = useSource(writing.chosen);

  const current = entryAtCursor(entries, session);
  const entry = current === null ? null : entries[current]!;
  const clue = entry === null ? null : clueInField(answers, entry, chosen);
  const startingDraft =
    entry?.letters != null && chosen[entry.letters] === NEW_DRAFT;

  const numbers = useMemo(() => numberLookup(entries), [entries]);

  // Definitions for the entry in hand and its crossings, and for every clue the checks read.
  const wanted = useMemo(() => {
    const letters = new Set<string>();
    for (const [i, e] of entries.entries()) {
      if (e.letters === null) continue;
      const near =
        i === current || (entry !== null && entry.crossings.includes(i));
      if (near || shownClue(recordOf(answers, e)) !== null)
        letters.add(e.letters);
    }
    return [...letters];
  }, [entries, answers, current, entry]);
  const checks = clueChecks(studio, services.definitions);
  const { definitions } = checks;
  const known = useKnownDefinitions(definitions, wanted);

  const editingLetters = entry?.letters ?? null;
  const editingId = clue?.id ?? null;
  const warnings = useMemo(
    () =>
      checks.find(
        entries,
        answers,
        known,
        // Read through, every clue is the one that will be printed.
        view === "write" && editingLetters !== null && editingId !== null
          ? { letters: editingLetters, clueId: editingId }
          : undefined,
      ),
    [checks, entries, answers, known, view, editingLetters, editingId],
  );
  const states = useMemo(
    () => statesOf(entries, answers, (i) => warnings[i]?.length ?? 0),
    [entries, answers, warnings],
  );
  const groups = useMemo(
    () => groupEntries(entries, states, order),
    [entries, states, order],
  );
  const counts = useMemo(() => countStates(states), [states]);
  const rest = useMemo(
    () =>
      entry === null || clue === null
        ? NO_REST
        : restOf(entries, answers, entry, clue.parts),
    [entries, answers, entry, clue],
  );
  const stars = useMemo(() => starsIn(entries, answers), [entries, answers]);

  // The actions read the moment they run, so they can stay the same object for every render.
  const now = useRef({ groups, states });
  useEffect(() => {
    now.current = { groups, states };
  });

  const act = useMemo<ClueActions>(
    () => ({
      ...writing,
      step(by) {
        const { view } = studio.read();
        const at = entryAtCursor(view.entries, studio.session.read()) ?? 0;
        writing.select(step(now.current.groups, at, by));
      },
      nextWithoutClue() {
        const { view } = studio.read();
        const at = entryAtCursor(view.entries, studio.session.read()) ?? 0;
        const { groups: list, states: all } = now.current;
        const to = nextWithoutClue(list, all, at);
        if (to !== null) writing.select(to);
        return to !== null;
      },
      setOrder,
      removeSaved: (letters, index) => clueBook.remove(letters, index),
      wantDefinitions: (letters) => definitions.want(letters),
      setShowDefinitions: (on) =>
        services.preferences.set({ showDefinitions: on }),
      undo: () => studio.undo(),
      redo: () => studio.redo(),
    }),
    [writing, studio, clueBook, definitions, services.preferences],
  );

  // A clue left by moving the cursor in the grid, or by closing the screen, is tidied too.
  useEffect(() => () => act.leave(), [act, editingLetters]);

  return {
    entries,
    answers,
    numbers,
    editable,
    current,
    clue,
    startingDraft,
    warnings,
    states,
    counts,
    order,
    groups,
    known,
    book,
    preferences,
    rest,
    stars,
    ask: entryAsk(studio),
    act,
  };
}

const DeskContext = createContext<ClueDesk | null>(null);
export const ClueDeskProvider = DeskContext.Provider;

export function useClueDesk(): ClueDesk {
  const desk = useContext(DeskContext);
  if (desk === null)
    throw new Error("Clue screens belong inside a ClueDeskProvider");
  return desk;
}
