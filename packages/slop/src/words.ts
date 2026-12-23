// Step 1: what the model made of what was typed, held to the rules, and which of its answers could stand
// in a grid together.
import { spell } from "@crossy/definitions";
import { answersGiven, linePasses } from "@crossy/protocol";
import type { SlopSize } from "@crossy/protocol";
import { isObject, listOf, textOf } from "./reply";
import type { Reply } from "./reply";
import type { Asked, Reading, ThemeWord } from "./work";

/** The fewest letters of a theme answer. The most is the grid's side. */
export const LEAST: Readonly<Record<SlopSize, number>> = { 9: 4, 15: 6 };

/** Said of words that were turned, when the model's own line cannot be shown. */
const TURNED = "Slop took the kinder side of that one.";

const isWord = (letters: string): boolean => /^[A-Z]+$/.test(letters);

/** The words in an answer that are long enough to be what it is about. */
const mainWords = (written: string): string[] =>
  written
    .split(/[^\p{L}\p{N}'’]+/u)
    .map(spell)
    .filter((word) => word.length > 3);

function takeWords(
  offered: readonly unknown[],
  before: readonly ThemeWord[],
  size: SlopSize,
  refused: (letters: string) => string | null,
): { words: ThemeWord[]; leftOut: string[] } {
  const words = [...before];
  const leftOut: string[] = [];
  for (const row of offered) {
    const written = textOf(isObject(row) ? row.written : row);
    const letters = spell(written);
    if (written === "" || words.some((w) => w.letters === letters)) continue;
    const shares = words.find(
      (w) =>
        w.letters.includes(letters) ||
        letters.includes(w.letters) ||
        mainWords(w.written).some((part) => mainWords(written).includes(part)),
    );
    const why = !isWord(letters)
      ? "letters A to Z only"
      : letters.length > size
        ? `${letters.length} letters, and the most is ${size}`
        : letters.length < LEAST[size]
          ? `${letters.length} letters, and the least is ${LEAST[size]}`
          : shares !== undefined
            ? `shares a word with ${shares.written}`
            : refused(letters);
    if (why === null) words.push({ written, letters });
    else leftOut.push(`${written}: ${why}`);
  }
  return { words, leftOut };
}

const VERDICTS = ["make", "turn", "refuse", "nothing"] as const;
const NOTHING = {
  names: [],
  title: null,
  idea: null,
  turned: null,
  words: [],
  leftOut: [],
};

/** A reply to the words step, less all that may not be used. `before` is what an earlier round kept. */
export function readWords(
  asked: Asked,
  reply: Reply | null,
  before: Reading | null,
  unwanted: readonly string[],
): Reading {
  const verdict = VERDICTS.find((v) => v === reply?.verdict) ?? null;
  if (reply === null || verdict === null)
    return before ?? { ...NOTHING, verdict: null };
  if (verdict === "refuse") return { ...NOTHING, verdict };
  if (verdict === "nothing" && before === null) return { ...NOTHING, verdict };

  // The names are kept from the title as answers are, so one the words do not hold changes nothing.
  const names = before?.names ?? [
    ...new Set(
      listOf(reply.names)
        .map(textOf)
        .filter((name) => answersGiven(asked.words, [spell(name)]).length > 0),
    ),
  ];
  const kept = names.flatMap((name) => [spell(name), ...mainWords(name)]);
  const line = (as: "title" | "idea" | "turned"): string | null => {
    const text = textOf(reply[as]);
    return linePasses(as, text, kept) ? text : null;
  };
  const title = before?.title ?? line("title");
  const idea = before === null ? line("idea") : before.idea;

  const shown = [title, idea].filter((text) => text !== null);
  const { words, leftOut } = takeWords(
    listOf(reply.words),
    before?.words ?? [],
    asked.size,
    (letters) =>
      unwanted.includes(letters)
        ? "not that one"
        : shown.some((text) => answersGiven(text, [letters]).length > 0)
          ? "the title or the idea gives it away"
          : null,
  );
  const turn = before?.verdict === "turn" || verdict === "turn";
  const said = before?.turned ?? line("turned");
  const answers = [...kept, ...words.map((w) => w.letters)];
  return {
    verdict: turn ? "turn" : "make",
    names,
    title,
    idea,
    turned: !turn
      ? null
      : said !== null && linePasses("turned", said, answers)
        ? said
        : TURNED,
    words,
    leftOut,
  };
}

/** What one more theme answer in a set is worth, against places down the model's list. */
const MORE: Readonly<Record<SlopSize, number>> = { 9: 2.5, 15: 2 };

/** How many theme answers a grid takes, and how many letters they come to. */
const FITS: Readonly<
  Record<
    SlopSize,
    { count: readonly [number, number]; letters: readonly [number, number] }
  >
> = {
  9: { count: [2, 3], letters: [10, 22] },
  15: { count: [3, 4], letters: [26, 46] },
};
/** What a long answer costs a big grid. One of 13 or 14 leaves a row nothing but black squares. */
const LONG: Readonly<Record<number, number>> = {
  11: 0.2,
  12: 0.4,
  13: 2,
  14: 3,
  15: 0.4,
};
const MOST_SETS: Readonly<Record<SlopSize, number>> = { 9: 12, 15: 10 };

/**
 * Sets of answers worth building round, best first: high on the model's own list, and of lengths that pair
 * up, since an answer sits opposite another of its length. One of an odd length may lie across the middle.
 * No answer is in more than a few of them. A later `search` gets the next ones down.
 */
export function chooseSets(
  words: readonly ThemeWord[],
  asked: Asked,
  search = 0,
): ThemeWord[][] {
  const { count, letters } = FITS[asked.size];
  const found: { set: ThemeWord[]; score: number }[] = [];
  const consider = (set: ThemeWord[]): void => {
    const lengths = set.map((w) => w.letters.length);
    const total = lengths.reduce((a, b) => a + b, 0);
    if (total < letters[0] || total > letters[1]) return;
    const single = [...new Set(lengths)].filter(
      (length) => lengths.filter((l) => l === length).length % 2 === 1,
    );
    const alone = Math.max(
      0,
      single.length - (single.some((l) => l % 2 === 1) ? 1 : 0),
    );
    // The words asked for are shown beside the puzzle, so they may give one answer and no more (INV-6).
    if (
      !linePasses(
        "words",
        asked.words,
        set.map((w) => w.letters),
      )
    )
      return;
    const rank = set.reduce((sum, w) => sum + words.indexOf(w), 0) / set.length;
    const heavy =
      asked.size === 15
        ? Math.max(0, total - 34) * 0.12 +
          lengths.reduce((sum, length) => sum + (LONG[length] ?? 0), 0)
        : 0;
    found.push({
      set,
      score: set.length * MORE[asked.size] - rank * 0.5 - alone * 2.2 - heavy,
    });
  };
  const grow = (from: number, set: ThemeWord[]): void => {
    if (set.length >= count[0]) consider(set);
    if (set.length === count[1]) return;
    for (let i = from; i < words.length; i += 1)
      grow(i + 1, [...set, words[i]!]);
  };
  grow(0, []);
  const most = MOST_SETS[asked.size];
  let left = found.sort((a, b) => b.score - a.score).map(({ set }) => set);
  let sets: ThemeWord[][] = [];
  for (let n = 0; n <= search && left.length > 0; n += 1) {
    sets = spread(left, most);
    left = left.filter((set) => !sets.includes(set));
  }
  return sets;
}

/** The first `most` of `sets` that do not all lean on one word, made up with the next best. */
function spread(sets: readonly ThemeWord[][], most: number): ThemeWord[][] {
  const used = new Map<ThemeWord, number>();
  const kept: ThemeWord[][] = [];
  for (const set of sets) {
    if (kept.length === most) return kept;
    if (set.some((w) => (used.get(w) ?? 0) >= Math.ceil(most * 0.4))) continue;
    for (const w of set) used.set(w, (used.get(w) ?? 0) + 1);
    kept.push(set);
  }
  return [...kept, ...sets.filter((set) => !kept.includes(set))].slice(0, most);
}

/** A word and the plain forms of it, spelled by rule. One that is no word costs nothing. */
function formsOf(word: string): string[] {
  return [
    word,
    `${word}S`,
    `${word}ES`,
    `${word}ED`,
    `${word}D`,
    `${word}ING`,
    word.replace(/IES$/, "Y"),
    word.replace(/ES$/, ""),
    word.replace(/S$/, ""),
    word.replace(/Y$/, "IES"),
  ];
}

/**
 * Words the builder may not use: those of every line people see before the puzzle, alone and side by side,
 * and the parts of its theme answers. Short ones are left, since any line has them.
 */
export function keptOut(
  lines: readonly string[],
  theme: readonly ThemeWord[],
): string[] {
  const out = new Set<string>();
  for (const line of lines) {
    const words = line
      .split(/[^\p{L}\p{N}'’]+/u)
      .map(spell)
      .filter((w) => w !== "");
    words.forEach((_, from) => {
      for (let n = 1; n <= 3; n += 1) {
        const run = words.slice(from, from + n).join("");
        if (run.length > 3) for (const form of formsOf(run)) out.add(form);
      }
    });
  }
  for (const { written } of theme)
    for (const part of mainWords(written))
      for (const form of formsOf(part)) out.add(form);
  for (const { letters } of theme) out.delete(letters);
  return [...out].filter((word) => word.length >= 3 && isWord(word)).sort();
}
