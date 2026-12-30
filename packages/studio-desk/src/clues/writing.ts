// Writing clues: which of an answer's clues is in the field, and every edit to one. The screens read the
// open puzzle and call these; nothing else changes a clue.
import {
  canBeFinal,
  hasText,
  linkReferences,
  numberLookup,
  offeredClue,
  PRINTED,
  recordOf,
  referenceTo,
  runsOf,
  shownClue,
  tidyParts,
  warningId,
} from "@crossy/clues";
import type {
  AnswerRecord,
  Answers,
  Clue,
  CluePart,
  ClueWarning,
  EntryView,
  Letters,
  Place,
  TextPart,
} from "@crossy/clues";
import type { SessionState, StudioStore } from "../contracts";
import { createSource } from "../source";
import type { Source } from "../source";
import { offersFrom } from "./book";
import type { ClueBook, SavedClue } from "./book";
import { writeSee } from "./splits";
import { setStars } from "./stars";

/** By letters: the clue the maker put in the field, or that they are starting another. */
export type Chosen = Readonly<Record<Letters, string>>;

export interface ClueWriting {
  readonly chosen: Source<Chosen>;
  /** The clue in the field of the entry the cursor is in. */
  current(): Clue | null;
  /** Go to an entry. */
  select(index: number): void;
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
}

/** In `chosen`: another draft is being started. */
export const NEW_DRAFT = "new";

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

export function createClueWriting(
  studio: StudioStore,
  {
    book,
    newId,
    today,
  }: {
    readonly book: ClueBook;
    readonly newId: () => string;
    /** The day, as an ISO date. */
    readonly today: () => string;
  },
): ClueWriting {
  const chosen = createSource<Chosen>({});
  /** The clue being typed in, until it is tidied. */
  let typing: { letters: Letters; clueId: string } | null = null;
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
    if (index === null || at === undefined || at.letters === null) return null;
    return {
      entries: view.entries,
      index,
      entry: at,
      letters: at.letters,
      record: recordOf(document.answers, at),
      clue: clueInField(document.answers, at, chosen.read()),
    };
  };
  const choose = (letters: Letters, clueId: string | null): void => {
    const next = { ...chosen.read() };
    if (clueId === null) delete next[letters];
    else next[letters] = clueId;
    chosen.set(next);
  };
  const add = (
    at: EntryView,
    letters: Letters,
    from: Pick<Clue, "parts" | "source"> & { from?: Clue["from"] },
    join?: string,
  ): string => {
    const id = newId();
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

  const actions: ClueWriting = {
    chosen,
    current: () => here()?.clue ?? null,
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
      typing = { letters, clueId };
    },
    leave() {
      const last = typing;
      typing = null;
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
      choose(at.letters, NEW_DRAFT);
    },
    removeDraft(clueId) {
      const at = here();
      if (at === null) return;
      typing = null;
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
      if (at === null || at.clue === null || !canBeFinal(at.clue)) return false;
      const { document, view, editable: may } = studio.read();
      if (!may) return false;
      if (at.record?.final !== at.clue.id)
        studio.run({
          type: "setFinalClue",
          letters: at.letters,
          clueId: at.clue.id,
        });
      choose(at.letters, null);
      book.save(at.letters, {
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
          ...new Set([...(at.clue.ignoredWarnings ?? []), warningId(warning)]),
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
      const join = `saved:${newId()}`;
      for (const at of view.entries) {
        if (at.letters === null) continue;
        const record = recordOf(document.answers, at);
        if (record?.clues.some(hasText)) continue;
        for (const saved of offersFrom(book.read(), at.letters, record))
          add(at, at.letters, savedParts(saved), join);
      }
    },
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
      if (at?.clue != null) writeSee(studio, at.entry, at.clue.parts, newId);
    },
    setStars(on) {
      actions.leave();
      setStars(studio, on, newId);
    },
  };
  return actions;
}

/** The clue in an entry's field. Null when it has none, or a new draft is being started. */
export function clueInField(
  answers: Answers,
  entry: EntryView,
  chosen: Chosen,
): Clue | null {
  const record = recordOf(answers, entry);
  if (entry.letters === null || record === undefined) return null;
  const id = chosen[entry.letters];
  if (id === NEW_DRAFT) return null;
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
