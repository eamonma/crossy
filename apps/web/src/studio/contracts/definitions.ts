// What a word means, for the entry's page and the clue editor.
import type { Letters } from "./document";

export interface Sense {
  /** "noun", "verb": as the source gives it. */
  partOfSpeech: string;
  text: string;
}
export interface DefinitionCredit {
  name: string;
  licence: string;
  url: string;
}
export interface Definition {
  letters: Letters;
  /** The word the senses are for: "tennis", or "geese"'s "goose". */
  headword: string;
  /** Set when the letters are another form of the headword: "plural of". */
  form?: string;
  /** A name (a person, a place) and not a word with senses. */
  name?: true;
  senses: readonly Sense[];
  credit: DefinitionCredit;
}
export interface DefinitionSource {
  /** Null when nothing is found. */
  lookup(letters: Letters): Promise<Definition | null>;
}
