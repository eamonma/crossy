// The words a puzzle file carries beside its clues, as plain text (PROTOCOL.md section 12, "The maker's
// note and the copyright line"). The file is a stranger's, so how much of it is read is bounded before
// anything is done to it. Pinned by vectors/puzzle-files/note.json.
import { parseClueRuns } from "./clue-runs";

const NOTE_MAX = 5_000;
const COPYRIGHT_MAX = 500;
const NAME_MAX = 200;
/** How much markup is read for each character that may be kept. */
const MARKUP_ALLOWANCE = 8;

export interface Words {
  readonly text: string | null;
  /** Some of the words were left out. */
  readonly cut: boolean;
}

/** The first `max` characters, never half of one. */
function first(text: string, max: number): string {
  const end = text.codePointAt(max - 1)! > 0xffff ? max - 1 : max;
  return text.slice(0, end);
}

function bounded(
  raw: string,
  max: number,
  read: (raw: string) => string,
): Words {
  const bound = max * MARKUP_ALLOWANCE;
  const text = read(raw.length > bound ? first(raw, bound) : raw);
  if (text === "") return { text: null, cut: false };
  return text.length > max
    ? { text: first(text, max).trimEnd(), cut: true }
    : { text, cut: raw.length > bound };
}

const oneLine = (raw: string): string => parseClueRuns(raw).text;

/** Tags and entities as in a clue, but that a line of the file is a line here. */
export const readNote = (raw: string): Words =>
  bounded(raw, NOTE_MAX, (some) =>
    some
      .replace(/<(?:br|\/p|\/div|\/li)\b[^<>]*>/gi, "\n")
      .split(/\r\n?|\n/)
      .map(oneLine)
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  );

export const readCopyright = (raw: string): Words =>
  bounded(raw, COPYRIGHT_MAX, oneLine);

/** A title, a byline, a publisher or an editor, cut to what the library shows. */
export const readName = (raw: string): string | null =>
  bounded(raw, NAME_MAX, oneLine).text;

/** The two as fields of a puzzle, each absent where there are no words, and whether either was cut. */
export function wordsOf(
  note: string,
  copyright: string,
): {
  readonly fields: { readonly note?: string; readonly copyright?: string };
  readonly cut: boolean;
} {
  const said = readNote(note);
  const line = readCopyright(copyright);
  return {
    fields: {
      ...(said.text !== null && { note: said.text }),
      ...(line.text !== null && { copyright: line.text }),
    },
    cut: said.cut || line.cut,
  };
}
