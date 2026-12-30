// What a person decided for every puzzle of theirs, and where it is kept. Never in a puzzle (INV-S13).

/** A place that keeps text by name, as a browser's storage does. It may refuse. */
export interface KeyValues {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
/** Which words may be used at all. */
export interface WordChoices {
  /** Suggest crude words and let autofill use them. */
  readonly crudeWords: boolean;
}
export interface WordChoiceStore {
  read(): WordChoices;
  subscribe(listener: () => void): () => void;
}
/** Words the maker decided on for every puzzle, on this device. A puzzle's own are in its document
 * (`autofill.excluded`). */
export interface OwnWords {
  /** Words autofill never uses, sorted. */
  readonly excluded: readonly string[];
  /** Goes up with each change. An autofill run records it. */
  readonly revision: number;
}
export interface OwnWordsStore {
  read(): OwnWords;
  subscribe(listener: () => void): () => void;
  exclude(word: string): void;
  allow(word: string): void;
}
/** Warnings the maker chose not to see, puzzle by puzzle, on this device. A warning is named by what it
 * says, so one that comes to say something else is shown again. */
export interface IgnoredWarnings {
  /** The same set until it changes. */
  read(puzzleId: string): ReadonlySet<string>;
  subscribe(listener: () => void): () => void;
  set(puzzleId: string, name: string, ignored: boolean): void;
}
