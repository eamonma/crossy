// The word list file. Words in ASCII order, each written as how much it shares with the word
// before it and the letters that differ, then one byte of score a word:
//
//   CRWL1\n
//   {"id":...,"version":...,"words":...,"minScore":...,"notice":...}\n
//   per word: one byte, 1 + letters shared with the word before; then the other letters, A to Z
//   one byte a word: its score
//
// A shared-count byte is at most 64 and a letter is at least 65, so no length is written. The
// whole is gzipped on disk. The licence notice travels inside the file (WordListHeader.notice).
import { Lexicon } from "./lexicon";

const MAGIC = "CRWL1\n";
const NEWLINE = 10;
const A = 65;

export interface WordListHeader {
  id: string;
  version: string;
  words: number;
  /** The lowest score in the file. */
  minScore: number;
  /** Where the crude words are, counting from 0 in ASCII order: each as how far it is past the one
   * before. They are left out of a fill unless a request allows them. */
  crude?: readonly number[];
  /** The list's copyright and licence text, which must stay with every copy. */
  notice: string;
}

export interface WordListFile {
  header: WordListHeader;
  lexicon: Lexicon;
}

export function encodeWordList(
  header: Omit<WordListHeader, "words" | "crude">,
  entries: Iterable<readonly [string, number]>,
  isCrude: (word: string) => boolean = () => false,
): Uint8Array {
  const sorted = [...entries].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const bytes: number[] = [];
  let last = 0;
  const crude = sorted.flatMap(([word], i) => {
    if (!isCrude(word)) return [];
    const step = i - last;
    last = i;
    return [step];
  });
  const line = JSON.stringify({
    ...header,
    words: sorted.length,
    ...(crude.length > 0 && { crude }),
  });
  // ASCII only, so a byte is a character and the header needs no text decoder.
  for (const ch of MAGIC + line + "\n") {
    const c = ch.codePointAt(0)!;
    if (c > 126) throw new Error("A word list header must be ASCII.");
    bytes.push(c);
  }
  let before = "";
  for (const [w, s] of sorted) {
    if (!/^[A-Z]{1,63}$/.test(w) || !Number.isInteger(s) || s < 0 || s > 255)
      throw new Error(`Not a word and a score: ${w};${s}`);
    let k = 0;
    while (k < before.length && k < w.length && before[k] === w[k]) k++;
    if (k === w.length) throw new Error(`Listed twice: ${w}`);
    bytes.push(k + 1);
    for (let p = k; p < w.length; p++) bytes.push(w.charCodeAt(p));
    before = w;
  }
  for (const [, s] of sorted) bytes.push(s);
  return Uint8Array.from(bytes);
}

/** Read an unzipped word list file. Throws when it is not one, or is cut short. */
export function decodeWordList(bytes: Uint8Array): WordListFile {
  const line = (from: number) => {
    const end = bytes.indexOf(NEWLINE, from);
    if (end < 0) throw new Error("Not a word list file.");
    let s = "";
    for (let i = from; i < end; i++) s += String.fromCharCode(bytes[i]!);
    return { s, next: end + 1 };
  };
  const magic = line(0);
  if (magic.s + "\n" !== MAGIC) throw new Error("Not a word list file.");
  const head = line(magic.next);
  const header = JSON.parse(head.s) as WordListHeader;
  const n = header.words;
  const lengths = new Uint8Array(n);
  const scoresAt = bytes.length - n;
  // First the lengths, so the letters can go in one array of the right size.
  let word = -1;
  let total = 0;
  for (let i = head.next; i < scoresAt; i++) {
    const b = bytes[i]!;
    if (b < A) {
      if (word >= 0) total += lengths[word]!;
      word++;
      lengths[word] = b - 1;
    } else lengths[word]!++;
  }
  if (word >= 0) total += lengths[word]!;
  if (word !== n - 1) throw new Error("The word list file is cut short.");
  const letters = new Uint8Array(total);
  let start = 0;
  let to = 0;
  for (let i = head.next; i < scoresAt; i++) {
    const b = bytes[i]!;
    if (b < A) {
      const shared = b - 1;
      letters.copyWithin(to, start, start + shared);
      start = to;
      to += shared;
    } else letters[to++] = b - A;
  }
  const crude = new Uint8Array(n);
  let at = 0;
  for (const step of header.crude ?? []) crude[(at += step)] = 1;
  return {
    header,
    lexicon: Lexicon.fromSorted(
      letters,
      lengths,
      bytes.subarray(scoresAt),
      crude,
    ),
  };
}
