// From a definition file's record to a Definition, and the rules for showing one: which senses come
// first and what the entry is a form of. Pure: staticSource.ts fetches, definitionText.ts words.
import { plain } from "@crossy/protocol";
import { lettersOf } from "@crossy/studio";
import type {
  Caution,
  Definition,
  DefinitionGroup,
  DefinitionSourceId,
  NameMeaning,
  Reading,
  Sense,
  WordForm,
  WordKind,
} from "./types";

/** [headword, kind, form, [[text, ...labels], ...]] */
export type GroupRecord = [string, string, string, string[][]];
/** One entry in a dictionary's file. */
export interface EntryRecord {
  /** The entry with its spaces. */
  readonly r?: string;
  readonly g?: readonly GroupRecord[];
}
/** What each of the four files says about one entry. */
export interface DefinitionParts {
  /** Open English WordNet. */
  readonly o?: EntryRecord;
  /** Wiktionary. */
  readonly w?: EntryRecord;
  /** Wikidata names: [title, description, item]. */
  readonly n?: readonly (readonly [string, string, string])[];
  /** A guess at the spaces. */
  readonly r?: string;
}

const KINDS: Readonly<Record<string, WordKind>> = {
  n: "noun",
  v: "verb",
  a: "adjective",
  r: "adverb",
  e: "name",
  p: "phrase",
  i: "exclamation",
  m: "number",
  o: "word",
  c: "contraction",
  x: "affix",
  y: "symbol",
};
const FORMS: Readonly<Record<string, WordForm>> = {
  "plural of": "plural",
  "-s form of": "verbS",
  "-ing form of": "ing",
  "past of": "past",
  "past participle of": "pastParticiple",
  "comparative of": "comparative",
  "superlative of": "superlative",
  "another spelling of": "spelling",
  "another form of": "other",
};
const CAUTIONS: readonly Caution[] = [
  "slur",
  "offensive",
  "derogatory",
  "vulgar",
];

/** The letters a written form spells: A to Z and 0 to 9, accents dropped, ASCII casing (INV-1). */
export function spell(written: string): string {
  return lettersOf(plain(written));
}

/** The letters of each word in a written form. An apostrophe does not end a word. */
export function wordsOf(written: string): string[] {
  return written
    .split(/[\s\-‐-―/&]+/)
    .map(spell)
    .filter((word) => word !== "");
}

function sense([text = "", ...tags]: readonly string[]): Sense {
  return {
    text,
    labels: tags.filter((t) => !CAUTIONS.includes(t as Caution)),
    cautions: CAUTIONS.filter((c) => tags.includes(c)),
  };
}

function groupsOf(
  source: DefinitionSourceId,
  record: EntryRecord | undefined,
): DefinitionGroup[] {
  return (record?.g ?? []).map(([headword, kind, form, glosses]) => ({
    headword,
    kind: KINDS[kind] ?? "word",
    form: form === "" ? null : (FORMS[form] ?? "other"),
    source,
    senses: glosses.map(sense),
  }));
}

function readingOf(
  letters: string,
  parts: DefinitionParts,
  names: readonly NameMeaning[],
): Reading | null {
  const known = parts.o?.r ?? parts.w?.r;
  const sourced = [known, names[0]?.title].find(
    (text) => text !== undefined && spell(text) === letters,
  );
  if (sourced !== undefined) return { text: sourced, from: "dictionary" };
  if (parts.r === undefined || spell(parts.r) !== letters) return null;
  return { text: parts.r, from: "guess" };
}

/** What the files say about `letters`, or null when they say nothing. */
export function buildDefinition(
  letters: string,
  parts: DefinitionParts,
): Definition | null {
  // Wiktionary first: it is asked only where WordNet has a gap, the small words such as HIS.
  const groups = [
    ...groupsOf("wiktionary", parts.w),
    ...groupsOf("wordnet", parts.o),
  ];
  const names = (parts.n ?? []).map(([title, text, item]) => ({
    title,
    text,
    item,
  }));
  const reading = readingOf(letters, parts, names);
  const found = groups.length > 0 || names.length > 0;
  if (!found && reading === null) return null;
  const all = groups.flatMap((group) => group.senses);
  const careful =
    names.length === 0 &&
    all.length > 0 &&
    all.every((s) => s.cautions.length > 0);
  return {
    letters,
    groups,
    names,
    reading,
    found,
    caution: careful
      ? (CAUTIONS.find((c) => all.some((s) => s.cautions.includes(c))) ?? null)
      : null,
  };
}

/** A sense as a line in a list. */
export interface SenseLine extends Sense {
  readonly kind: WordKind;
  /** The headword where a capital sets it apart from the entry (Moor beside moor). */
  readonly headword: string | null;
  readonly source: DefinitionSourceId;
}

function setApart(group: DefinitionGroup): string | null {
  const { headword, form } = group;
  const capital = /^[A-Z]/.test(headword) && !/^[A-Z0-9]+$/.test(headword);
  return capital && form === null ? headword : null;
}

/** Every sense, widest first: one from each kind of word, then the seconds. A clue plays on range,
 * so the first three lines should not be three shades of one noun. */
export function senses(definition: Definition): SenseLine[] {
  const columns = definition.groups.map((group) =>
    group.senses.map((s) => ({
      ...s,
      kind: group.kind,
      headword: setApart(group),
      source: group.source,
    })),
  );
  const depth = Math.max(0, ...columns.map((c) => c.length));
  const lines: SenseLine[] = [];
  for (let i = 0; i < depth; i += 1)
    for (const column of columns) {
      const line = column[i];
      if (line !== undefined) lines.push(line);
    }
  for (const name of definition.names)
    lines.push({
      text: name.text,
      labels: [],
      cautions: [],
      kind: "name",
      headword: null,
      source: "wikidata",
    });
  return lines;
}

export interface FormLine {
  readonly form: WordForm;
  readonly headword: string;
  /** A second reading: TOES is the plural of toe, or a form of the verb. */
  readonly also: { readonly form: WordForm; readonly headword: string } | null;
}

/** What the entry is a form of, or null when its first meaning is the word itself. */
export function formOf(definition: Definition): FormLine | null {
  const first = definition.groups[0];
  if (first === undefined || first.form === null) return null;
  const other = definition.groups.find(
    (g) => g.form !== null && g.form !== first.form,
  );
  return {
    form: first.form,
    headword: first.headword,
    also:
      other === undefined || other.form === null
        ? null
        : { form: other.form, headword: other.headword },
  };
}
