// The clue checks: what a proofreader would notice without judging whether a clue is good. Each
// warning is a code with its facts, and every one can be ignored. warningText.ts words them. Pure:
// definitions and the width of print are passed in.
import { formOf, senses, wordsOf } from "../definitions/meaning";
import type { Definition, DefinitionSourceId } from "../definitions/types";
import { recordOf, shownClue, writtenForm } from "./answers";
import {
  isReference,
  numberLookup,
  placeKey,
  plainText,
  unlinkedReferences,
} from "./clueText";
import type { Answers, Clue, Dir, EntryView, Letters } from "./model";
import { restIn, seeIn } from "./splits";
import { namesStarred, starsIn } from "./stars";

/** `entry` and `entries` are indexes into the puzzle's entries. */
export type ClueWarning =
  | {
      code: "containsAnswer";
      word: string;
      how: "answer" | "part" | "form" | "inside" | "spelled";
    }
  | { code: "sameClue"; entries: number[] }
  | { code: "repeatedWord"; word: string; entries: number[]; crosses: boolean }
  | {
      code: "namesAnswer";
      letters: Letters;
      word: string;
      part: boolean;
      entry: number;
      crosses: boolean;
    }
  | { code: "notPlural"; letters: Letters }
  | { code: "notPast"; letters: Letters }
  | { code: "abbreviation"; letters: Letters }
  | { code: "long"; lines: number }
  | { code: "referenceGone"; place: string }
  | { code: "referenceSelf" }
  | { code: "referenceChanged"; entry: number; was: Letters }
  | { code: "referenceMissing"; number: number; dir: Dir }
  /** The clue only says "See 17-Across", and the clue there says nothing of this entry. */
  | { code: "seeUnanswered"; entry: number }
  /** The clue speaks of the starred clues. `count` theme clues have no star, or no clue has one. */
  | { code: "starsMissing"; count: number; none: boolean }
  | { code: "endsWithPeriod" }
  | { code: "startsLowerCase" }
  | { code: "themeMark"; missing: boolean }
  /** `count` words in a row, or null when the clue only shares the definition's words. */
  | {
      code: "copiesDefinition";
      count: number | null;
      words: string;
      source: DefinitionSourceId;
    };

/** What an ignored warning is kept as (`Clue.ignoredWarnings`): its code and what it is about, so
 * the same code about something else still shows. */
export function warningId(warning: ClueWarning): string {
  switch (warning.code) {
    case "containsAnswer":
    case "repeatedWord":
      return `${warning.code}:${warning.word}`;
    case "namesAnswer":
      return `${warning.code}:${warning.letters}`;
    case "notPlural":
    case "notPast":
    case "abbreviation":
      return `${warning.code}:${warning.letters}`;
    case "referenceGone":
      return `${warning.code}:${warning.place}`;
    case "referenceChanged":
      return `${warning.code}:${warning.was}`;
    case "referenceMissing":
      return `${warning.code}:${warning.number}-${warning.dir}`;
    case "copiesDefinition":
      return `${warning.code}:${warning.words}`;
    default:
      return warning.code;
  }
}

/** Lines a clue may take in a print column before it is called long. */
export const PRINT_LINES = 3;

export interface ClueCheckInput {
  readonly entries: readonly EntryView[];
  readonly answers: Answers;
  readonly definitionOf: (letters: Letters) => Definition | null | undefined;
  /** Lines this text takes in a print column. */
  readonly printedLines: (text: string) => number;
  /** The clue in the field, checked in place of the one its entry shows. */
  readonly editing?: { readonly letters: Letters; readonly clueId: string };
}

const setOf = (words: string): ReadonlySet<string> =>
  new Set(words.split(/\s+/));

// Small words that every set of clues repeats. Any other word used in two clues is worth a look.
const COMMON = setOf(`
  a an and are as at be been but by can could do does did for from had has have he her hers him his
  how i if in into is it its just like may me might more most much my no nor not of off on one ones
  or other our out over own say says she so some such than that the their them then there these they
  this those to too under up upon us very was we were what when where which who whom whose why will
  with without would you your about above after again all also always any around away back before
  being below between both each either else ever every few first here kind last less many maybe near
  never next now often only perhaps piece quite rather really same second short since small sort
  still thing things through time times type used using way ways well word words yet eg ie etc abbr
  var see across down clue answer old new big bit lot end use get got`);

// Short forms an editor would expect a hint for. A hand-made list; an answer with no vowel counts
// too.
const SHORT_FORMS = setOf(
  `ABS ACCT ADMIN ADS AKA AMP AMPS APP APPS APT ASAP ASST ATM ATTN AVE BBQ BIO BLVD BRO CAPT CEO CHEM
  CIG COL CORP DEPT DEMO DIY DOC DOCS ECON EST ETA ETC EXAM EXEC FAQ FAX FRIG FYI GOVT GRAD GYM HWY
  IDS IMO INC INFO INTRO IOU LAB LABS LIMO LIT LTD MAG MAGS MATH MAX MEMO MIC MIN MISC MPG MPH MSG
  MTG NEG OBIT OPS ORG PED PEP PHOTO PIC PICS PJS POS PREP PRO PROF PROM PROS PST RECAP REF REFS REP
  REPS REV RSVP SEC SECS SGT SIS SPEC SPECS STAT STATS SUB SUBS SYNC TECH TEL TEMP TBA TBD TLC TNT
  TRIG TSP TUX TYPO UFO VET VETS VIP`.trim(),
);
const SHORT_HINT =
  /\b(for short|in brief|briefly|abbr|initially|initials|shortly|casually|informally|familiarly|in texts?|in ads|on a (sign|map|schedule|form|label)|e\.g\.)\b|\b[A-Za-z]{1,6}\.(?=\s|,|$)(?!\s*$)|\b[A-Z]{2,5}\b|\b[A-Za-z]+\.\s+[a-z]/;

const PLURAL_WORDS = setOf(
  `some many several few two three four five six seven eight nine ten dozen both they them these those
  couple group bunch lots people folk children men women feet teeth mice geese`.trim(),
);
const NOT_PLURAL_ENDING = /(ss|us|is|ous|ics)$/;
const NOT_PLURAL_WORDS = setOf(
  `as was is its his this thus plus less yes perhaps always across towards sometimes gas bus lens`,
);
const PAST_WORDS = setOf(
  `was were did had went got made ran took gave came said saw left kept held told sold built sent
  spent lost won ate drank fell felt found grew knew led met paid put read rode rose sang sat stood
  struck taught thought threw wore wrote cut hit set shut bent broke chose drew drove flew forgot
  froze hid hung laid lit rang shook shot slept slid spoke stole swam swept swore tore woke bore bit
  blew bought brought caught dug fed fled fought heard hurt meant sank sought spun stuck stung swung
  wept wound once formerly`.trim(),
);

/** The words of a clue, ASCII lower case, without apostrophes. */
function words(text: string): string[] {
  const plain = text.replace(/[’']s\b/g, "").replace(/[’']/g, "");
  return (plain.match(/[A-Za-z]+/g) ?? []).map((word) => word.toLowerCase());
}

/** A plural as its singular, so "decks" and "deck" count as one word. */
function fold(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(ches|shes|sses|xes|zes)$/.test(word))
    return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !NOT_PLURAL_ENDING.test(word))
    return word.slice(0, -1);
  return word;
}

const distinctive = (list: readonly string[]): Set<string> =>
  new Set(list.filter((w) => w.length >= 3 && !COMMON.has(w)).map(fold));

/** The forms a plain word takes: bake, bakes, baked, baking. Spelled by rule, so some are not
 * words, which costs nothing: a clue has to use one to match it. */
function formsOf(word: string): string[] {
  if (word.length < 3) return [];
  if (word.endsWith("e"))
    return [`${word}s`, `${word}d`, `${word.slice(0, -1)}ing`];
  if (/[^aeiou]y$/.test(word))
    return [`${word.slice(0, -1)}ies`, `${word.slice(0, -1)}ied`, `${word}ing`];
  // rat, ratted: one vowel then one consonant doubles it
  const stem = /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(word)
    ? word + word.at(-1)!
    : word;
  return [
    /(s|x|z|ch|sh)$/.test(word) ? `${word}es` : `${word}s`,
    `${stem}ed`,
    `${stem}ing`,
  ];
}

interface Checked {
  readonly entry: EntryView;
  readonly index: number;
  readonly letters: Letters;
  readonly clue: Clue;
  readonly text: string;
  readonly words: readonly string[];
  readonly definition: Definition | null;
}

/** For each entry, in the order given, what its clue should be checked for. */
export function checkClues(input: ClueCheckInput): ClueWarning[][] {
  const { entries, answers, definitionOf, editing } = input;
  const numbers = numberLookup(entries);
  const clueFor = (entry: EntryView): Clue | null => {
    const record = recordOf(answers, entry);
    if (editing !== undefined && editing.letters === entry.letters)
      return record?.clues.find((c) => c.id === editing.clueId) ?? null;
    return shownClue(record);
  };
  const all: Checked[] = entries.flatMap((entry, index) => {
    const clue = clueFor(entry);
    if (entry.letters === null || clue === null) return [];
    const text = plainText(clue.parts, numbers);
    // A reference's words are not the clue's own.
    const own = clue.parts.map((p) => (isReference(p) ? " " : p.t)).join("");
    return [
      {
        entry,
        index,
        letters: entry.letters,
        clue,
        text,
        words: words(own),
        definition: definitionOf(entry.letters) ?? null,
      },
    ];
  });

  // Every answer in the grid, and the words of each theme entry.
  const answerNamed = new Map<string, { index: number; part: boolean }>();
  const name = (word: string, index: number, part: boolean): void => {
    const key = word.toLowerCase();
    if (key.length >= 3 && !answerNamed.has(key))
      answerNamed.set(key, { index, part });
  };
  entries.forEach((entry, i) => {
    if (entry.letters !== null) name(entry.letters, i, false);
  });
  entries.forEach((entry, i) => {
    if (entry.letters === null || !entry.themeEntry) return;
    for (const word of partsOf(entry, answers, definitionOf) ?? [])
      name(word, i, true);
  });

  const byText = new Map<string, number[]>();
  const byWord = new Map<string, number[]>();
  const push = (map: Map<string, number[]>, key: string, i: number): void => {
    const list = map.get(key);
    if (list === undefined) map.set(key, [i]);
    else list.push(i);
  };
  for (const { index, text, words: list } of all) {
    const key = text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    if (key !== "") push(byText, key, index);
    for (const word of distinctive(list)) push(byWord, word, index);
  }

  const theme = all.filter((c) => c.entry.themeEntry && !c.entry.revealer);
  const asks = (text: string): boolean => /\?\s*$/.test(text);
  const asking = theme.filter((c) => asks(c.text)).length;

  const out: ClueWarning[][] = entries.map(() => []);
  for (const checked of all) {
    const { entry, index, letters, clue, text, definition } = checked;
    const crossing = new Set(entry.crossings);
    const parts = partsOf(entry, answers, definitionOf);
    const found: ClueWarning[] = [...containsAnswer(checked, parts)];
    // "See 17-Across" says nothing of its own answer, and every part of a long one says it.
    const sends = seeIn(clue.parts);
    const says = sends.length === 0;

    const twins = (
      byText.get(
        text
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, " ")
          .trim(),
      ) ?? []
    ).filter((i) => i !== index && says);
    if (twins.length > 0) found.push({ code: "sameClue", entries: twins });

    for (const word of distinctive(checked.words)) {
      const others = (byWord.get(word) ?? [])
        .filter((i) => i !== index && !twins.includes(i))
        .sort((a, b) => Number(crossing.has(b)) - Number(crossing.has(a)));
      if (others.length > 0)
        found.push({
          code: "repeatedWord",
          word,
          entries: others,
          crosses: others.length === 1 && crossing.has(others[0]!),
        });
    }

    const named = new Set<number>();
    for (const word of new Set(checked.words)) {
      if (word.length < 3 || COMMON.has(word)) continue;
      const hit = answerNamed.get(word) ?? answerNamed.get(fold(word));
      if (hit === undefined || hit.index === index || named.has(hit.index))
        continue;
      named.add(hit.index);
      found.push({
        code: "namesAnswer",
        letters: entries[hit.index]!.letters!,
        word,
        part: hit.part,
        entry: hit.index,
        crosses: crossing.has(hit.index),
      });
    }

    // Nor is the clue for a whole answer about the part of it that is here.
    const whole = says && restIn(clue.parts).length === 0;
    const always = whole ? onlyForm(definition) : null;
    if (always === "plural" && !readsPlural(checked))
      found.push({ code: "notPlural", letters });
    if (always === "past" && !readsPast(checked))
      found.push({ code: "notPast", letters });
    if (
      whole &&
      (SHORT_FORMS.has(letters) || !/[AEIOUY]/.test(letters)) &&
      !SHORT_HINT.test(text) &&
      !/\babbr\.?\s*$/i.test(text)
    )
      found.push({ code: "abbreviation", letters });

    const lines = input.printedLines(text);
    if (lines > PRINT_LINES) found.push({ code: "long", lines });

    found.push(...referenceWarnings(checked, entries));
    for (const { ref } of sends) {
      const there = all.find((c) => placeKey(c.entry) === placeKey(ref));
      const back = there?.clue.parts.some(
        (p) => isReference(p) && placeKey(p.ref) === placeKey(entry),
      );
      if (there !== undefined && there !== checked && !back)
        found.push({ code: "seeUnanswered", entry: there.index });
    }
    if (namesStarred(clue.parts)) {
      const { without, starred } = starsIn(entries, answers);
      const count = without.filter((w) => w.letters !== letters).length;
      if (count > 0 || starred.length === 0)
        found.push({ code: "starsMissing", count, none: starred.length === 0 });
    }

    if (
      /\.\s*$/.test(text) &&
      !/(\.\.\.|…|\b(e\.g|i\.e|etc|abbr|var|inc|ltd|co|st|mr|mrs|dr|jr|sr|no|vs)\.)\s*$/i.test(
        text,
      )
    )
      found.push({ code: "endsWithPeriod" });
    if (/^\s*[a-z]/.test(text)) found.push({ code: "startsLowerCase" });

    if (theme.includes(checked) && theme.length >= 3) {
      if (!asks(text) && asking > 0 && asking >= theme.length - 1)
        found.push({ code: "themeMark", missing: true });
      if (asks(text) && asking === 1)
        found.push({ code: "themeMark", missing: false });
    }

    const copied = copiesDefinition(checked);
    if (copied !== null) found.push(copied);

    out[index] = found.filter(
      (warning) => !clue.ignoredWarnings?.includes(warningId(warning)),
    );
  }
  return out;
}

function partsOf(
  entry: EntryView,
  answers: Answers,
  definitionOf: ClueCheckInput["definitionOf"],
): readonly Letters[] | null {
  if (entry.letters === null) return null;
  const form = writtenForm(entry.letters, {
    record: recordOf(answers, entry),
    definition: definitionOf(entry.letters),
  });
  return form === null || form.words.length < 2 ? null : form.words;
}

function containsAnswer(
  { letters, words: mine, definition }: Checked,
  parts: readonly Letters[] | null,
): ClueWarning[] {
  const answer = letters.toLowerCase();
  const pieces = new Set((parts ?? []).map((part) => part.toLowerCase()));
  const heads = (definition?.groups ?? [])
    .filter((group) => group.form !== null)
    .flatMap((group) => wordsOf(group.headword))
    .map((word) => word.toLowerCase());
  const inflected = definition !== null && formOf(definition) !== null;
  const forms = new Set([...heads, ...(inflected ? [] : formsOf(answer))]);
  const out: ClueWarning[] = [];
  for (const word of new Set(mine)) {
    const add = (how: "answer" | "part" | "form" | "inside"): void => {
      out.push({ code: "containsAnswer", word, how });
    };
    const small = COMMON.has(word);
    if (word === answer) add("answer");
    else if (!small && (pieces.has(word) || pieces.has(fold(word))))
      add("part");
    else if (!small && (forms.has(word) || fold(word) === answer)) add("form");
    else if (word.length >= 5 && !small && answer.includes(word)) add("part");
    else if (answer.length >= 5 && word.includes(answer)) add("inside");
  }
  if (out.length === 0 && answer.length >= 6 && mine.join("").includes(answer))
    out.push({ code: "containsAnswer", word: answer, how: "spelled" });
  return out;
}

/** The form an entry always has: TOES is only ever a plural, LEFT is not only a past tense. */
function onlyForm(definition: Definition | null): "plural" | "past" | null {
  const forms = new Set((definition?.groups ?? []).map((group) => group.form));
  if (definition === null || definition.names.length > 0 || forms.has(null))
    return null;
  if (forms.has("plural")) return "plural";
  return forms.has("past") || forms.has("pastParticiple") ? "past" : null;
}

const readsPlural = ({ words: mine, text }: Checked): boolean =>
  /\b(and|or)\b/i.test(text) ||
  mine.some(
    (word) =>
      PLURAL_WORDS.has(word) ||
      (word.length > 2 &&
        word.endsWith("s") &&
        !NOT_PLURAL_ENDING.test(word) &&
        !NOT_PLURAL_WORDS.has(word)),
  );
const readsPast = ({ words: mine }: Checked): boolean =>
  mine.some(
    (word) => PAST_WORDS.has(word) || (word.length > 3 && word.endsWith("ed")),
  );

function referenceWarnings(
  { entry, clue }: Checked,
  entries: readonly EntryView[],
): ClueWarning[] {
  const out: ClueWarning[] = [];
  const seen = new Set<string>();
  for (const part of clue.parts) {
    if (!isReference(part)) continue;
    const place = placeKey(part.ref);
    if (seen.has(place)) continue;
    seen.add(place);
    const at = entries.findIndex((e) => placeKey(e) === place);
    if (at === -1) out.push({ code: "referenceGone", place });
    else if (place === placeKey(entry)) out.push({ code: "referenceSelf" });
    else if (part.was !== undefined && part.was !== entries[at]!.letters)
      out.push({ code: "referenceChanged", entry: at, was: part.was });
  }
  for (const { number, dir } of unlinkedReferences(clue.parts))
    if (!entries.some((e) => e.number === number && e.dir === dir))
      out.push({ code: "referenceMissing", number, dir });
  return out;
}

const weighty = (word: string): boolean => word.length >= 4;

/** Whether a clue leans on the dictionary's own wording: four of its words in a row, or no words
 * of its own. */
function copiesDefinition({
  words: mine,
  definition,
}: Checked): ClueWarning | null {
  if (definition === null || mine.length < 3) return null;
  const lines = senses(definition);
  let best: Extract<ClueWarning, { code: "copiesDefinition" }> | null = null;
  for (const line of lines) {
    const theirs = words(line.text);
    for (let i = 0; i < mine.length; i += 1)
      for (let j = 0; j < theirs.length; j += 1) {
        let count = 0;
        while (
          i + count < mine.length &&
          j + count < theirs.length &&
          mine[i + count] === theirs[j + count]
        )
          count += 1;
        const run = mine.slice(i, i + count);
        if (count >= 4 && run.some(weighty) && count > (best?.count ?? 0))
          best = {
            code: "copiesDefinition",
            count,
            words: run.join(" "),
            source: line.source,
          };
      }
  }
  if (best !== null) return best;
  const content = [...new Set(mine.filter(weighty).map(fold))];
  if (content.length < 3) return null;
  const whole = lines.find((line) => {
    const theirs = new Set(words(line.text).map(fold));
    return content.every((word) => theirs.has(word));
  });
  return whole === undefined
    ? null
    : {
        code: "copiesDefinition",
        count: null,
        words: content.join(" "),
        source: whole.source,
      };
}

/** Which crossing entries' clues share a distinctive word with this entry's: index to word. */
export function sharedWords(
  entries: readonly EntryView[],
  answers: Answers,
  index: number,
): ReadonlyMap<number, string> {
  const wordsAt = (i: number): Set<string> => {
    const entry = entries[i];
    const clue =
      entry === undefined ? null : shownClue(recordOf(answers, entry));
    return distinctive(
      words(
        (clue?.parts ?? []).map((p) => (isReference(p) ? " " : p.t)).join(""),
      ),
    );
  };
  const mine = wordsAt(index);
  const out = new Map<number, string>();
  if (mine.size === 0) return out;
  for (const other of entries[index]?.crossings ?? []) {
    const shared = [...wordsAt(other)].find((word) => mine.has(word));
    if (shared !== undefined) out.set(other, shared);
  }
  return out;
}
