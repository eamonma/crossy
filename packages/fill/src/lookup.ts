// The word list by itself: words that match a pattern, and what a word scores.
import { firstBit, members } from "./bits";
import { indexOf, wordAt, type Lexicon, type WordTable } from "./lexicon";
import { narrow } from "./problem";
import type { FoundWords, WordsRequest } from "./types";

const A = 65;
const ANY = 63; // ?
const SOME = 42; // *

/** Whether word `id` matches a pattern with a * in it. The usual two-pointer match: on a miss, let
 * the last * take one letter more. */
function matches(t: WordTable, id: number, pattern: string): boolean {
  const { L, letters } = t;
  const at = id * L;
  let w = 0;
  let p = 0;
  let star = -1;
  let from = 0;
  while (w < L) {
    const c = pattern.charCodeAt(p);
    if (c === SOME) {
      star = p++;
      from = w;
    } else if (c === ANY || c - A === letters[at + w]) {
      p++;
      w++;
    } else if (star >= 0) {
      p = star + 1;
      w = ++from;
    } else return false;
  }
  while (pattern.charCodeAt(p) === SOME) p++;
  return p === pattern.length;
}

export function findWords(lex: Lexicon, req: WordsRequest): FoundWords {
  const { requestId, pattern, minScore, excluded, limit } = req;
  if (!/^[A-Z?*]+$/.test(pattern))
    throw new Error("A pattern is letters, ? and *.");
  const open = pattern.includes("*");
  const least = pattern.replaceAll("*", "").length;
  const found: { t: WordTable; id: number }[] = [];
  let total = 0;
  for (const t of [...lex.tables.values()].sort((a, b) => a.L - b.L)) {
    if (open ? t.L < least : t.L !== pattern.length) continue;
    const set = t.all.slice();
    if (!req.crude) t.crude.forEach((crude, k) => (set[k]! &= ~crude));
    for (const word of excluded) {
      const id = word.length === t.L ? indexOf(t, word) : -1;
      if (id >= 0) set[id >>> 5]! &= ~(1 << (id & 31));
    }
    if (!open) narrow(set, t, pattern.replaceAll("?", "."));
    // Best score first, so no more than `limit` of one length can be among the best.
    let kept = 0;
    if (firstBit(set) >= 0)
      for (const id of members(set)) {
        if (t.scores[id]! < minScore) break;
        if (open && !matches(t, id, pattern)) continue;
        total++;
        if (kept++ < limit) found.push({ t, id });
      }
  }
  found.sort(
    (a, b) =>
      b.t.scores[b.id]! - a.t.scores[a.id]! || a.t.L - b.t.L || a.id - b.id,
  );
  return {
    requestId,
    total,
    words: found
      .slice(0, limit)
      .map(({ t, id }) => ({ word: wordAt(t, id), score: t.scores[id]! })),
  };
}

/** Each word's score, or null when the list does not have it. A crude word has one. */
export const scoresOf = (
  lex: Lexicon,
  words: readonly string[],
): (number | null)[] => words.map((word) => lex.scoreOf(word));
