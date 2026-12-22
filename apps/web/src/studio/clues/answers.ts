// What the maker has written about an answer: which clue an entry shows, what state it is in, how
// the answer is written, and what counts as done. Pure readings of the document.
import { spell, wordsOf } from "../definitions/meaning";
import type { Definition } from "../definitions/types";
import { isReference, tidyParts } from "./clueText";
import type { AnswerRecord, Answers, Clue, EntryView, Letters } from "./model";

export const hasText = (clue: Clue): boolean =>
  clue.parts.some((part) => isReference(part) || /\S/.test(part.t));

export const isFinal = (
  record: AnswerRecord | undefined,
  clue: Clue,
): boolean => record?.final === clue.id;

/** A clue can be final when it has text and the maker has accepted it (INV-S12). */
export const canBeFinal = (clue: Clue): boolean =>
  clue.accepted && hasText(clue);

/** The clue an entry shows: the final one, else the first the maker has accepted, else the first. */
export function shownClue(record: AnswerRecord | undefined): Clue | null {
  const written = record?.clues.filter(hasText) ?? [];
  return (
    written.find((clue) => clue.id === record?.final) ??
    written.find((clue) => clue.accepted) ??
    written[0] ??
    null
  );
}

/** One state for each entry, so the counts add up to the number of entries. */
export type ClueState =
  "notFilled" | "noClue" | "suggested" | "warning" | "draft" | "final";

export function clueState(
  letters: Letters | null,
  record: AnswerRecord | undefined,
  warnings: number,
): ClueState {
  if (letters === null) return "notFilled";
  const clue = shownClue(record);
  if (clue === null) return "noClue";
  if (!clue.accepted) return "suggested";
  if (warnings > 0) return "warning";
  return isFinal(record, clue) ? "final" : "draft";
}

export const recordOf = (
  answers: Answers,
  entry: Pick<EntryView, "letters">,
): AnswerRecord | undefined =>
  entry.letters !== null && Object.hasOwn(answers, entry.letters)
    ? answers[entry.letters]
    : undefined;

/** An answer whose clue waits for it: the entry used to be TOES, and TOES had a clue. */
export function offeredClue(
  answers: Answers,
  entry: EntryView,
): { letters: Letters; clue: Clue } | null {
  if (recordOf(answers, entry)?.clues.some(hasText)) return null;
  for (const letters of entry.offers) {
    const clue = shownClue(answers[letters]);
    if (clue !== null) return { letters, clue };
  }
  return null;
}

/** Where the spaces in an answer come from. A guess is shown as one and never stored. */
export interface WrittenForm {
  readonly text: string;
  readonly words: readonly Letters[];
  readonly from: "maker" | "wordList" | "dictionary" | "guess";
}

/** ICECREAM as "ice cream": the maker's own form first, then the word list's, then a dictionary's,
 * then a guess (section 3.4). A form that does not spell the letters is passed over (INV-S14). */
export function writtenForm(
  letters: Letters,
  sources: {
    readonly record?: AnswerRecord | undefined;
    readonly wordList?: string | undefined;
    readonly definition?: Definition | null | undefined;
  },
): WrittenForm | null {
  const reading = sources.definition?.reading;
  const forms: readonly (readonly [string | undefined, WrittenForm["from"]])[] =
    [
      [sources.record?.answer, "maker"],
      [sources.wordList, "wordList"],
      [reading?.text, reading?.from ?? "guess"],
    ];
  for (const [text, from] of forms)
    if (text !== undefined && spell(text) === letters)
      return { text, words: wordsOf(text), from };
  return null;
}

/** The numbers after a clue: "(3,5)". One word has none to give. */
export function wordLengths(form: WrittenForm | null): number[] | null {
  return form === null || form.words.length < 2
    ? null
    : form.words.map((word) => word.length);
}

/** What the maker's typing in the "written as" field is worth. */
export function readWrittenForm(
  letters: Letters,
  typed: string,
): { readonly ok: true; readonly answer: string | null } | { ok: false } {
  const text = typed.trim().replace(/\s+/g, " ");
  if (text === "") return { ok: true, answer: null };
  return spell(text) === letters ? { ok: true, answer: text } : { ok: false };
}

export const sameText = (a: Clue["parts"], b: Clue["parts"]): boolean =>
  JSON.stringify(tidyParts(a)) === JSON.stringify(tidyParts(b));
