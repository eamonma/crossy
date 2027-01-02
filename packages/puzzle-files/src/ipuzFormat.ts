// What the reader and the writer of ipuz files share: the fields that a PuzzleFile holds, and how a program's own
// fields are told from the format's (https://libipuz.org/ipuz-spec.html, "Extensions").

export const VERSION = "http://ipuz.org/v2";
export const CROSSWORD = "http://ipuz.org/crossword#1";

/** How Crossy dresses the puzzle, in a field of our own, in the domain it is made under. */
export const LOOK_FIELD = "party.crossy:look";

/** Read into a PuzzleFile and written from one. Every other field is kept as it is. */
export const HELD: ReadonlySet<string> = new Set([
  "version",
  "title",
  "author",
  "editor",
  "publisher",
  "date",
  "copyright",
  "intro",
  "notes",
  "dimensions",
  "empty",
  "block",
  "styles",
  "showenumerations",
  "puzzle",
  "solution",
  "clues",
  "volatile",
]);

/** A field with a colon in its name is one program's own. */
export const isExtension = (name: string): boolean => name.includes(":");
