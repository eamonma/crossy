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
  type SessionState,
  type StudioPreferences,
  type StudioServices,
  type StudioStore,
} from "../contracts";
import {
  useKnownDefinitions,
  type KnownDefinitions,
} from "../definitions/definitionStore";
import {
  canBeFinal,
  hasText,
  offeredClue,
  recordOf,
  shownClue,
  type ClueState,
} from "./answers";
import { warningId, type ClueWarning } from "./checks";
import { clueChecks } from "./clueWarnings";
import {
  offersFrom,
  type ClueBook,
  type ClueBookState,
  type SavedClue,
} from "./clueBook";
import {
  linkReferences,
  numberLookup,
  PRINTED,
  referenceTo,
  runsOf,
  tidyParts,
  type NumberLookup,
} from "./clueText";
import type {
  AnswerRecord,
  Answers,
  Clue,
  CluePart,
  EntryView,
  Letters,
  Place,
  TextPart,
} from "./model";
import {
  countStates,
  groupEntries,
  nextWithoutClue,
  statesOf,
  step,
  type ClueCounts,
  type ClueOrder,
  type EntryGroup,
} from "./order";
import { entryAsk } from "../board";
import type { EntryAsk } from "../board";
import { NO_REST, restOf, writeSee } from "./splits";
import type { Rest } from "./splits";
import { setStars, starsIn } from "./stars";
import type { Stars } from "./stars";
import type { ClueView } from "./view";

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
  readonly printedLines: (text: string) => number;
  /** The rest of this answer, going by the clue in the field. */
  readonly rest: Rest;
  readonly stars: Stars;
  /** The grid, to ask for an entry. */
  readonly ask: EntryAsk;
  readonly act: ClueActions;
}

export interface ClueActions {
  /** Go to an entry. */
  select(index: number): void;
  step(by: 1 | -1): void;
  /** Go to the next entry that needs a clue. False when there is none. */
  nextWithoutClue(): boolean;
  setOrder(order: ClueOrder): void;
  /** The field's text changed. The first letters start the clue. `step`: an undo step of its own. */
  write(runs: readonly TextPart[], step?: string): void;
  /** The maker left the field: tidy the spaces, and drop a draft with no words. */
  leave(): void;
  useDraft(clueId: string): void;
  startDraft(): void;
  removeDraft(clueId: string): void;
  /** Put a draft one place up or down among the answer's clues. */
  moveDraft(clueId: string, by: 1 | -1): void;
  accept(): void;
  /** Only an accepted clue with words can be final (INV-S12). Saves it to the clue book. */
  markFinal(): boolean;
  changeToDraft(): void;
  setDifficulty(difficulty: 1 | 2 | 3 | null): void;
  ignore(warning: ClueWarning): void;
  /** Bring a saved clue to this entry, for the maker to accept. */
  addSaved(saved: SavedClue): void;
  /** The same for every entry without a clue. */
  addAllSaved(): void;
  removeSaved(letters: Letters, index: number): void;
  /** Copy the clue of the answer this entry had before. That answer keeps its own. */
  copyOffered(): void;
  setWritten(answer: string | null): void;
  setNote(note: string): void;
  setThemeEntry(on: boolean): void;
  setRevealer(on: boolean): void;
  /** Add the theme entries' names to the end of the clue: "20-, 35- and 53-Across". */
  addThemeReferences(): void;
  /** Write "See 17-Across" for the rest of this answer, where there is no clue. */
  writeSee(): void;
  /** Star every theme clue, or take every star off. */
  setStars(on: boolean): void;
  wantDefinitions(letters: readonly string[]): void;
  setShowDefinitions(on: boolean): void;
  undo(): void;
  redo(): void;
}

const NEW = "new";

/** The entry through the cursor: the one in its direction, else the other. */
export function entryAtCursor(
  entries: readonly EntryView[],
  { cursor, direction }: Pick<SessionState, "cursor" | "direction">,
): number | null {
  let other: number | null = null;
  for (const [i, entry] of entries.entries()) {
    if (!entry.squares.includes(cursor)) continue;
    if (entry.dir === direction) return i;
    other = i;
  }
  return other;
}

const placeOf = ({ dir, row, col }: EntryView): Place => ({ dir, row, col });
const today = (): string => new Date().toISOString().slice(0, 10);

export function useClueDeskState(
  studio: StudioStore,
  services: Pick<StudioServices, "definitions" | "preferences">,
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
  /** By letters: the clue the maker put in the field, or that they are starting another. */
  const [chosen, setChosen] = useState<Readonly<Record<Letters, string>>>({});

  const current = entryAtCursor(entries, session);
  const entry = current === null ? null : entries[current]!;
  const clue = entry === null ? null : clueInField(answers, entry, chosen);
  const startingDraft = entry?.letters != null && chosen[entry.letters] === NEW;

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
  const { definitions, printedLines } = checks;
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
  const now = useRef({ chosen, groups, states });
  useEffect(() => {
    now.current = { chosen, groups, states };
  });
  /** The clue being typed in, until it is tidied. */
  const typing = useRef<{ letters: Letters; clueId: string } | null>(null);

  const act = useMemo<ClueActions>(() => {
    interface Here {
      readonly entries: readonly EntryView[];
      readonly index: number;
      readonly entry: EntryView;
      readonly letters: Letters;
      readonly record: AnswerRecord | undefined;
      readonly clue: Clue | null;
    }
    const here = (): Here | null => {
      const { view, document } = studio.read();
      const index = entryAtCursor(view.entries, studio.session.read());
      const at = index === null ? undefined : view.entries[index];
      if (index === null || at === undefined || at.letters === null)
        return null;
      return {
        entries: view.entries,
        index,
        entry: at,
        letters: at.letters,
        record: recordOf(document.answers, at),
        clue: clueInField(document.answers, at, now.current.chosen),
      };
    };
    const choose = (letters: Letters, clueId: string | null): void => {
      const next = { ...now.current.chosen };
      if (clueId === null) delete next[letters];
      else next[letters] = clueId;
      now.current = { ...now.current, chosen: next };
      setChosen(next);
    };
    const add = (
      at: EntryView,
      letters: Letters,
      from: Pick<Clue, "parts" | "source"> & { from?: Clue["from"] },
      join?: string,
    ): string => {
      const id = crypto.randomUUID();
      studio.run(
        {
          type: "addClue",
          letters,
          clue: {
            id,
            parts: from.parts,
            source: from.source,
            ...(from.from === undefined ? {} : { from: from.from }),
          },
          at: placeOf(at),
        },
        { join: join ?? `clue:${id}` },
      );
      return id;
    };
    const savedParts = (
      saved: SavedClue,
    ): Pick<Clue, "parts" | "source"> & {
      from: NonNullable<Clue["from"]>;
    } => ({
      parts: saved.parts.map((part) => ({ ...part })),
      source: "clueBook",
      from: { name: saved.puzzle, at: saved.at },
    });

    const actions: ClueActions = {
      select(index) {
        const to = studio.read().view.entries[index];
        if (to === undefined) return;
        actions.leave();
        studio.session.set({
          cursor: to.squares[0]!,
          direction: to.dir,
          area: null,
        });
      },
      step(by) {
        const { view } = studio.read();
        const at = entryAtCursor(view.entries, studio.session.read()) ?? 0;
        actions.select(step(now.current.groups, at, by));
      },
      nextWithoutClue() {
        const { view } = studio.read();
        const at = entryAtCursor(view.entries, studio.session.read()) ?? 0;
        const { groups: list, states: all } = now.current;
        const to = nextWithoutClue(list, all, at);
        if (to !== null) actions.select(to);
        return to !== null;
      },
      setOrder,
      write(runs, step) {
        const at = here();
        if (at === null || !studio.read().editable) return;
        const { letters, clue: known } = at;
        const parts = linkReferences(runs, at.entries, known?.parts ?? []);
        let clueId = known?.id;
        if (clueId === undefined) {
          if (parts.length === 0) return;
          clueId = add(at.entry, letters, { parts, source: "maker" }, step);
          choose(letters, clueId);
        } else
          studio.run(
            {
              type: "editClue",
              letters,
              clueId,
              parts,
              at: placeOf(at.entry),
            },
            { join: step ?? `clue:${clueId}` },
          );
        typing.current = { letters, clueId };
      },
      leave() {
        const last = typing.current;
        typing.current = null;
        if (last === null) return;
        const clueNow = studio
          .read()
          .document.answers[last.letters]?.clues.find(
            (c) => c.id === last.clueId,
          );
        if (clueNow === undefined) return;
        const join = `clue:${last.clueId}`;
        if (!hasText(clueNow)) {
          studio.run({ type: "removeClue", ...last }, { join });
          choose(last.letters, null);
          return;
        }
        const parts = tidyParts(clueNow.parts);
        if (JSON.stringify(parts) !== JSON.stringify(clueNow.parts))
          studio.run({ type: "editClue", ...last, parts }, { join });
      },
      useDraft(clueId) {
        const at = here();
        if (at === null) return;
        actions.leave();
        choose(at.letters, clueId);
      },
      startDraft() {
        const at = here();
        if (at === null || at.clue === null) return;
        actions.leave();
        choose(at.letters, NEW);
      },
      removeDraft(clueId) {
        const at = here();
        if (at === null) return;
        typing.current = null;
        studio.run({ type: "removeClue", letters: at.letters, clueId });
        if (at.clue?.id === clueId) choose(at.letters, null);
      },
      moveDraft(clueId, by) {
        const at = here();
        const from = at?.record?.clues.findIndex((c) => c.id === clueId) ?? -1;
        if (at === null || from < 0) return;
        // The one in the field stays in it, whichever becomes first.
        const inField = at.clue?.id;
        actions.leave();
        const to = Math.max(0, from + by);
        studio.run({ type: "moveClue", letters: at.letters, clueId, to });
        if (inField !== undefined) choose(at.letters, inField);
      },
      accept() {
        const at = here();
        if (at?.clue == null) return;
        actions.leave();
        studio.run({
          type: "acceptClue",
          letters: at.letters,
          clueId: at.clue.id,
        });
        choose(at.letters, at.clue.id);
      },
      markFinal() {
        actions.leave();
        const at = here();
        if (at === null || at.clue === null || !canBeFinal(at.clue))
          return false;
        const { document, view, editable: may } = studio.read();
        if (!may) return false;
        if (at.record?.final !== at.clue.id)
          studio.run({
            type: "setFinalClue",
            letters: at.letters,
            clueId: at.clue.id,
          });
        choose(at.letters, null);
        clueBook.save(at.letters, {
          parts: runsOf(at.clue.parts, numberLookup(view.entries)),
          puzzle: document.meta.title,
          at: today(),
        });
        return true;
      },
      changeToDraft() {
        const at = here();
        if (at === null) return;
        const keep = at.clue?.id ?? null;
        studio.run({
          type: "setFinalClue",
          letters: at.letters,
          clueId: null,
        });
        choose(at.letters, keep);
      },
      setDifficulty(difficulty) {
        const at = here();
        if (at?.clue == null) return;
        studio.run({
          type: "editClue",
          letters: at.letters,
          clueId: at.clue.id,
          difficulty,
        });
      },
      ignore(warning) {
        const at = here();
        if (at?.clue == null) return;
        studio.run({
          type: "editClue",
          letters: at.letters,
          clueId: at.clue.id,
          ignoredWarnings: [
            ...new Set([
              ...(at.clue.ignoredWarnings ?? []),
              warningId(warning),
            ]),
          ],
        });
      },
      addSaved(saved) {
        const at = here();
        if (at === null) return;
        actions.leave();
        choose(at.letters, add(at.entry, at.letters, savedParts(saved)));
      },
      addAllSaved() {
        const { view, document } = studio.read();
        actions.leave();
        const join = `saved:${crypto.randomUUID()}`;
        for (const at of view.entries) {
          if (at.letters === null) continue;
          const record = recordOf(document.answers, at);
          if (record?.clues.some(hasText)) continue;
          for (const saved of offersFrom(clueBook.read(), at.letters, record))
            add(at, at.letters, savedParts(saved), join);
        }
      },
      removeSaved: (letters, index) => clueBook.remove(letters, index),
      copyOffered() {
        const at = here();
        if (at === null) return;
        const offered = offeredClue(studio.read().document.answers, at.entry);
        if (offered === null) return;
        const { parts, source, from } = offered.clue;
        choose(
          at.letters,
          add(at.entry, at.letters, {
            parts,
            source,
            ...(from === undefined ? {} : { from }),
          }),
        );
      },
      setWritten(answer) {
        const at = here();
        if (at === null) return;
        studio.run({
          type: "setAnswer",
          letters: at.letters,
          fields: { answer },
        });
      },
      setNote(note) {
        const at = here();
        if (at === null) return;
        studio.run(
          {
            type: "setAnswer",
            letters: at.letters,
            fields: { note: note === "" ? null : note },
          },
          { join: `note:${at.letters}` },
        );
      },
      setThemeEntry(on) {
        const at = here();
        if (at === null) return;
        const { letters } = at;
        studio.run(
          on
            ? { type: "addThemeEntry", answer: at.record?.answer ?? letters }
            : { type: "removeThemeEntry", letters },
        );
      },
      setRevealer(on) {
        const at = here();
        if (at === null) return;
        studio.run({
          type: "setAnswer",
          letters: at.letters,
          fields: { revealer: on ? true : null },
        });
      },
      addThemeReferences() {
        const at = here();
        if (at === null) return;
        const added = themeReferences(at.entries, at.index);
        if (added.length === 0) return;
        const before = at.clue?.parts ?? [];
        const parts = [
          ...tidyParts(before),
          ...(before.length > 0 ? [{ t: " " }] : []),
          ...added,
        ];
        if (at.clue === null)
          choose(
            at.letters,
            add(at.entry, at.letters, { parts, source: "maker" }),
          );
        else
          studio.run({
            type: "editClue",
            letters: at.letters,
            clueId: at.clue.id,
            parts,
            at: placeOf(at.entry),
          });
      },
      writeSee() {
        actions.leave();
        const at = here();
        if (at?.clue != null) writeSee(studio, at.entry, at.clue.parts);
      },
      setStars(on) {
        actions.leave();
        setStars(studio, on);
      },
      wantDefinitions: (letters) => definitions.want(letters),
      setShowDefinitions: (on) =>
        services.preferences.set({ showDefinitions: on }),
      undo: () => studio.undo(),
      redo: () => studio.redo(),
    };
    return actions;
  }, [studio, clueBook, definitions, services.preferences]);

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
    printedLines,
    rest,
    stars,
    ask: entryAsk(studio),
    act,
  };
}

function clueInField(
  answers: Answers,
  entry: EntryView,
  chosen: Readonly<Record<Letters, string>>,
): Clue | null {
  const record = recordOf(answers, entry);
  if (entry.letters === null || record === undefined) return null;
  const id = chosen[entry.letters];
  if (id === NEW) return null;
  return (
    record.clues.find((clue) => clue.id === id) ??
    shownClue(record) ??
    record.clues[0] ??
    null
  );
}

/** "20-, 35- and 53-Across", as references, for the theme entries other than this one. */
export function themeReferences(
  entries: readonly EntryView[],
  revealer: number,
): CluePart[] {
  const theme = entries.filter(
    (e, i) => e.themeEntry && !e.revealer && i !== revealer,
  );
  return theme.flatMap((entry, i): CluePart[] => {
    const next = theme[i + 1];
    const name = next?.dir === entry.dir ? "-" : PRINTED[entry.dir];
    const join =
      next === undefined ? "" : i === theme.length - 2 ? " and " : ", ";
    return [referenceTo(entry), { t: name + join }];
  });
}

const DeskContext = createContext<ClueDesk | null>(null);
export const ClueDeskProvider = DeskContext.Provider;

export function useClueDesk(): ClueDesk {
  const desk = useContext(DeskContext);
  if (desk === null)
    throw new Error("Clue screens belong inside a ClueDeskProvider");
  return desk;
}
