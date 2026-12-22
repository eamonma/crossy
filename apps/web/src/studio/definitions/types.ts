// What the Studio knows about the meaning of an entry, as data. A Definition holds codes and the
// dictionary's own text; definitionText.ts words the codes. Every definition is copied from a
// source and names it. Nothing here writes one.

export type DefinitionSourceId = "wordnet" | "wiktionary" | "wikidata";

export type WordKind =
  | "noun"
  | "verb"
  | "adjective"
  | "adverb"
  | "name"
  | "phrase"
  | "exclamation"
  | "number"
  | "word"
  | "contraction"
  | "affix"
  | "symbol";

/** How an entry relates to its headword: TOES is the plural of toe. */
export type WordForm =
  | "plural"
  | "verbS"
  | "ing"
  | "past"
  | "pastParticiple"
  | "comparative"
  | "superlative"
  | "spelling"
  | "other";

/** The labels that ask for care. Strongest first. */
export type Caution = "slur" | "offensive" | "derogatory" | "vulgar";

export interface Sense {
  readonly text: string;
  /** The dictionary's own labels: "slang", "UK", "archaic". */
  readonly labels: readonly string[];
  readonly cautions: readonly Caution[];
}

/** One headword as one kind of word, from one source. */
export interface DefinitionGroup {
  readonly headword: string;
  readonly kind: WordKind;
  /** What the entry is a form of, or null when it is the headword itself. */
  readonly form: WordForm | null;
  readonly source: DefinitionSourceId;
  readonly senses: readonly Sense[];
}

/** A person, place or work the letters name. */
export interface NameMeaning {
  readonly title: string;
  readonly text: string;
  /** Its Wikidata item. */
  readonly item: string;
}

/** The entry with its spaces: ICECREAM is "ice cream". A guess comes from splitting the letters
 * and is never stored or published (ARCHITECTURE.md 3.4). */
export interface Reading {
  readonly text: string;
  readonly from: "dictionary" | "guess";
}

export interface Definition {
  readonly letters: string;
  readonly groups: readonly DefinitionGroup[];
  readonly names: readonly NameMeaning[];
  readonly reading: Reading | null;
  /** Whether any source defines it. False when only the reading is known. */
  readonly found: boolean;
  /** Set when every sense carries a warning, so the word itself needs care. */
  readonly caution: Caution | null;
}

/** Where definitions come from. The files on this site today; a service could stand here later. */
export interface DefinitionSource {
  /** What the letters mean, or null when no source knows them. Rejects when loading failed. */
  lookup(letters: string): Promise<Definition | null>;
  /** Whether the source covers the whole word list, or a sample of `words` entries. */
  coverage(): Promise<DefinitionCoverage>;
}

export interface DefinitionCoverage {
  readonly complete: boolean;
  readonly words: number;
}
