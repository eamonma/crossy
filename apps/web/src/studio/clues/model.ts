// The document's types as the clue screens use them, in one place. They stand in for the Studio's
// shared contracts (ARCHITECTURE.md, sections 3 and 11) and become a re-export when those land.

/** An answer's letters: A to Z and 0 to 9, ASCII upper case. */
export type Letters = string;
export type Dir = "across" | "down";
export interface Place {
  dir: Dir;
  row: number;
  col: number;
}

export type TextStyle = "b" | "i" | "sub" | "sup";
export type TextPart = { t: string; s?: TextStyle[] };
/** "53-Across", read with today's number. `short` leaves the direction to the next one: the first
 * half of "20- and 53-Across". */
export type ReferencePart = { ref: Place; was?: Letters; short?: true };
export type CluePart = TextPart | ReferencePart;

export type ClueSource =
  "maker" | "clueBook" | "dictionary" | "suggested" | "import";
export interface Clue {
  id: string;
  parts: CluePart[];
  source: ClueSource;
  accepted: boolean;
  from?: { name: string; version?: string; at?: string };
  edited?: true;
  difficulty?: 1 | 2 | 3;
  ignoredWarnings?: string[];
}
export interface AnswerRecord {
  answer?: string;
  enumeration?: string;
  clues: Clue[];
  final?: string;
  themeEntry?: true;
  revealer?: true;
  required?: boolean;
  explanation?: string;
  note?: string;
  lastEntry?: Place;
}
export type Answers = Readonly<Record<Letters, AnswerRecord>>;

export interface EntryView {
  readonly dir: Dir;
  readonly row: number;
  readonly col: number;
  readonly number: number;
  readonly squares: readonly number[];
  readonly letters: Letters | null;
  readonly pattern: string;
  readonly crossings: readonly number[];
  readonly locked: boolean;
  readonly themeEntry: boolean;
  readonly revealer: boolean;
  readonly clue: {
    readonly text: string;
    readonly state: "none" | "draft" | "final";
    readonly accepted: boolean;
  } | null;
  readonly offers: readonly Letters[];
}
