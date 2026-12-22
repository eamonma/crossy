// The word list, indexed for search. Each length has one table: its words best score first, then
// alphabetical, and for each position and letter the set of words with that letter there.
//
// The words are kept as bytes, not strings: 248,000 strings and a map of them cost a phone well
// over 100 MB, and the byte form costs about 12.
import { firstBit, hasBit } from "./bits";

const A = 65;

export interface WordTable {
  /** Word length. */
  readonly L: number;
  /** Words in the table. */
  readonly n: number;
  /** Uint32 words in a set of this table. */
  readonly nw: number;
  /** By word: 0 to 25 per letter, L bytes a word. */
  readonly letters: Uint8Array;
  readonly scores: Uint8Array;
  /** Sets by position and letter: the set for (p, l) starts at (p * 26 + l) * nw. */
  readonly bits: Uint32Array;
  readonly all: Uint32Array;
  /** The crude words: left out unless a request allows them. */
  readonly crude: Uint32Array;
}

function table(
  L: number,
  letters: Uint8Array,
  scores: Uint8Array,
  marks: Uint8Array,
): WordTable {
  const n = scores.length;
  const nw = Math.ceil(n / 32);
  const bits = new Uint32Array(L * 26 * nw);
  const all = new Uint32Array(nw);
  const crude = new Uint32Array(nw);
  for (let i = 0; i < n; i++) {
    const k = i >>> 5;
    const b = 1 << (i & 31);
    all[k]! |= b;
    if (marks[i]) crude[k]! |= b;
    for (let p = 0; p < L; p++)
      bits[(p * 26 + letters[i * L + p]!) * nw + k]! |= b;
  }
  return { L, n, nw, letters, scores, bits, all, crude };
}

export function wordAt(t: WordTable, id: number): string {
  let w = "";
  for (let p = 0; p < t.L; p++)
    w += String.fromCharCode(A + t.letters[id * t.L + p]!);
  return w;
}

/** The word's place in its table, or -1. */
export function indexOf(t: WordTable, word: string): number {
  if (word.length !== t.L) return -1;
  const d = t.all.slice();
  for (let p = 0; p < t.L; p++) {
    const l = word.charCodeAt(p) - A;
    if (l < 0 || l > 25) return -1;
    const at = (p * 26 + l) * t.nw;
    for (let k = 0; k < t.nw; k++) d[k]! &= t.bits[at + k]!;
  }
  return firstBit(d);
}

/** A word is usable when it is ASCII A to Z (INV-1: no other casing is ever applied). */
export const isWord = (w: string): boolean => /^[A-Z]+$/.test(w);

const KEPT_VIEWS = 8;

export class Lexicon {
  /** Views made by withWords, most recent last: a puzzle's own words change rarely. */
  private readonly views = new Map<string, Lexicon>();

  private constructor(readonly tables: ReadonlyMap<number, WordTable>) {}

  /**
   * From words in ascending ASCII order, as the word list file holds them. `letters` is every
   * word's letters end to end (0 to 25), `lengths`, `scores` and `crude` one byte a word: not zero
   * for a crude one.
   */
  static fromSorted(
    letters: Uint8Array,
    lengths: Uint8Array,
    scores: Uint8Array,
    crude: Uint8Array = new Uint8Array(lengths.length),
  ): Lexicon {
    // One counting pass per length and score puts each table best score first and leaves equal
    // scores in the order they came, which is alphabetical.
    const counts = new Map<number, Int32Array>();
    for (let i = 0; i < lengths.length; i++) {
      let c = counts.get(lengths[i]!);
      if (!c) counts.set(lengths[i]!, (c = new Int32Array(257)));
      c[256 - scores[i]!]!++; // slot s+1 for score 255 - s
    }
    const parts = new Map<
      number,
      { l: Uint8Array; s: Uint8Array; c: Uint8Array }
    >();
    for (const [L, c] of counts) {
      let n = 0;
      for (let k = 0; k <= 256; k++) n += c[k]!;
      parts.set(L, {
        l: new Uint8Array(n * L),
        s: new Uint8Array(n),
        c: new Uint8Array(n),
      });
      for (let k = 1; k <= 256; k++) c[k]! += c[k - 1]!;
    }
    let at = 0;
    for (let i = 0; i < lengths.length; i++) {
      const L = lengths[i]!;
      const c = counts.get(L)!;
      const part = parts.get(L)!;
      const id = c[255 - scores[i]!]!++;
      part.s[id] = scores[i]!;
      part.c[id] = crude[i]!;
      for (let p = 0; p < L; p++) part.l[id * L + p] = letters[at + p]!;
      at += L;
    }
    const tables = new Map<number, WordTable>();
    for (const [L, part] of parts)
      tables.set(L, table(L, part.l, part.s, part.c));
    return new Lexicon(tables);
  }

  /** From loose words and scores (0 to 255), and which are crude. A repeated word keeps its best
   * score. */
  static fromEntries(
    entries: Iterable<readonly [string, number]>,
    crude: ReadonlySet<string> = new Set(),
  ): Lexicon {
    const best = new Map<string, number>();
    for (const [w, s] of entries)
      if (isWord(w) && s > (best.get(w) ?? -1)) best.set(w, s);
    const words = [...best.keys()].sort();
    const letters: number[] = [];
    for (const w of words)
      for (let p = 0; p < w.length; p++) letters.push(w.charCodeAt(p) - A);
    return Lexicon.fromSorted(
      Uint8Array.from(letters),
      Uint8Array.from(words, (w) => w.length),
      Uint8Array.from(words, (w) => best.get(w)!),
      Uint8Array.from(words, (w) => (crude.has(w) ? 1 : 0)),
    );
  }

  get size(): number {
    let n = 0;
    for (const t of this.tables.values()) n += t.n;
    return n;
  }

  has(word: string): boolean {
    return this.scoreOf(word) !== null;
  }

  scoreOf(word: string): number | null {
    const t = this.tables.get(word.length);
    const id = t ? indexOf(t, word) : -1;
    return id < 0 ? null : t!.scores[id]!;
  }

  /**
   * This list with more words in it, at one score, where it lacks them. The list itself does not
   * change, and lengths that gain nothing share its tables.
   */
  withWords(words: Iterable<string>, score: number): Lexicon {
    const missing = [...new Set(words)]
      .filter((w) => isWord(w) && !this.has(w))
      .sort();
    if (!missing.length) return this;
    const key = `${score}:${missing.join(",")}`;
    const kept = this.views.get(key);
    if (kept) return kept;
    const tables = new Map(this.tables);
    for (const L of new Set(missing.map((w) => w.length))) {
      const add = missing.filter((w) => w.length === L);
      const t = this.tables.get(L);
      const n = t?.n ?? 0;
      const letters = new Uint8Array((n + add.length) * L);
      const scores = new Uint8Array(n + add.length);
      const marks = new Uint8Array(n + add.length);
      let from = 0;
      let to = 0;
      const copy = (upto: number) => {
        if (!t || upto <= from) return;
        letters.set(t.letters.subarray(from * L, upto * L), to * L);
        scores.set(t.scores.subarray(from, upto), to);
        for (let i = from; i < upto; i++)
          marks[to + i - from] = hasBit(t.crude, i) ? 1 : 0;
        to += upto - from;
        from = upto;
      };
      for (const w of add) {
        let i = from;
        while (
          i < n &&
          (t!.scores[i]! > score ||
            (t!.scores[i]! === score && wordAt(t!, i) < w))
        )
          i++;
        copy(i);
        for (let p = 0; p < L; p++) letters[to * L + p] = w.charCodeAt(p) - A;
        scores[to++] = score;
      }
      copy(n);
      tables.set(L, table(L, letters, scores, marks));
    }
    const view = new Lexicon(tables);
    this.views.set(key, view);
    if (this.views.size > KEPT_VIEWS)
      this.views.delete(this.views.keys().next().value!);
    return view;
  }
}
