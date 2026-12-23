// A clue's text (ARCHITECTURE.md, section 3): styled runs, and references that name an entry's
// place, so a number follows its entry when the numbers move. The field edits plain styled runs;
// linkReferences turns the numbers typed in them into references again on every edit. A reference
// is the number alone, and "-Across" stays the maker's own text, however they write it. Pure.
import { clueText, normalParts } from "@crossy/studio";
import type {
  CluePart,
  Dir,
  EntryView,
  Place,
  ReferencePart,
  TextPart,
  TextStyle,
} from "./model";

/** An entry's place as a string, for maps and keys. */
export const placeKey = ({ dir, row, col }: Place): string =>
  `${dir}-${row}-${col}`;

export type NumberLookup = (place: Place) => number | undefined;

export function numberLookup(entries: readonly EntryView[]): NumberLookup {
  const numbers = new Map(entries.map((e) => [placeKey(e), e.number]));
  return (place) => numbers.get(placeKey(place));
}

export const isReference = (part: CluePart): part is ReferencePart =>
  "ref" in part;

/** The clue as plain text, with today's numbers. A number that has gone is a "?". */
export const plainText: (
  parts: readonly CluePart[],
  numbers: NumberLookup,
) => string = clueText;

/** The clue as styled text, with today's numbers. */
export const runsOf = (
  parts: readonly CluePart[],
  numbers: NumberLookup,
): TextPart[] =>
  mergeRuns(
    parts.map((part) =>
      isReference(part) ? { t: clueText([part], numbers) } : part,
    ),
  );

const styled = (t: string, styles: readonly TextStyle[]): TextPart =>
  styles.length === 0 ? { t } : { t, s: [...styles] };

/** Styled text in its one form: no empty run, styles in order, like neighbours joined. */
export const mergeRuns = (runs: readonly TextPart[]): TextPart[] =>
  normalParts(runs) as TextPart[];

/** The part of the runs from `from` to `to`, by character. */
function slice(
  runs: readonly TextPart[],
  from: number,
  to: number,
): TextPart[] {
  const out: TextPart[] = [];
  let at = 0;
  for (const run of runs) {
    const t = run.t.slice(Math.max(0, from - at), Math.max(0, to - at));
    if (t !== "") out.push(styled(t, run.s ?? []));
    at += run.t.length;
  }
  return out;
}

const lengthOf = (runs: readonly TextPart[]): number =>
  runs.reduce((n, run) => n + run.t.length, 0);

/** Put a style on a range, or take it off when the whole range has it. */
export function setStyle(
  runs: readonly TextPart[],
  from: number,
  to: number,
  style: TextStyle,
): TextPart[] {
  const middle = slice(runs, from, to);
  const off = hasStyle(runs, from, to, style);
  return mergeRuns([
    ...slice(runs, 0, from),
    ...middle.map((r) =>
      styled(
        r.t,
        off ? (r.s ?? []).filter((s) => s !== style) : [...(r.s ?? []), style],
      ),
    ),
    ...slice(runs, to, lengthOf(runs)),
  ]);
}

/** Put runs in place of a range. */
export function replaceRange(
  runs: readonly TextPart[],
  from: number,
  to: number,
  put: readonly TextPart[],
): TextPart[] {
  return mergeRuns([
    ...slice(runs, 0, from),
    ...put,
    ...slice(runs, to, lengthOf(runs)),
  ]);
}

/** Whether a whole range has a style. Never true of an empty one. */
export function hasStyle(
  runs: readonly TextPart[],
  from: number,
  to: number,
  style: TextStyle,
): boolean {
  const middle = slice(runs, from, to);
  return middle.length > 0 && middle.every((run) => run.s?.includes(style));
}

/** Where text was typed: from its start to the caret. Null when nothing was added. */
export function insertedRange(
  before: string,
  after: string,
  caret: number,
): readonly [number, number] | null {
  const added = after.length - before.length;
  return added <= 0 ? null : [caret - added, caret];
}

// The number in "53-Across", "53 Across" or the "20-" before another; "?" is one that has gone.
// Three digits at most and none before them, so a year never reads as one. With a space the
// direction needs its capital, so "1 down, 2 to go" is only text.
const NUMBER = String.raw`(?<![0-9])([0-9]{1,3}|\?)`;
const NAME = new RegExp(
  `${NUMBER}(?=-([Aa]cross|[Dd]own)\\b|\\s(Across|Down)\\b)`,
  "g",
);
const SHORT = new RegExp(`${NUMBER}(?=-\\s*(?:,|and\\b|&|or\\b))`, "gi");
/** What may stand between "20-" and the name it takes its direction from. */
const JOINER = /^-[\s,&]*(?:and|or)?[\s,&]*$/i;
/** Stands for the number of an entry that is no longer in the grid. */
const GONE = "?";

interface Found {
  readonly at: number;
  readonly end: number;
  readonly number: string;
  readonly dir: Dir;
}

function namesIn(text: string): Found[] {
  const all: Found[] = [...text.matchAll(NAME)].map((m) => ({
    at: m.index,
    end: m.index + m[0].length,
    number: m[1]!,
    dir: /^a/i.test(m[2] ?? m[3]!) ? "across" : "down",
  }));
  for (const m of [...text.matchAll(SHORT)].reverse()) {
    const end = m.index + m[0].length;
    const next = all.filter((f) => f.at >= end).sort((a, b) => a.at - b.at)[0];
    if (next !== undefined && JOINER.test(text.slice(end, next.at)))
      all.push({ at: m.index, end, number: m[1]!, dir: next.dir });
  }
  return all.sort((a, b) => a.at - b.at);
}

/** Styled text from the field, as clue parts. `previous` is the clue before the edit: a reference
 * whose entry has gone reads "?" in the field and cannot be found by number again. */
export function linkReferences(
  runs: readonly TextPart[],
  entries: readonly EntryView[],
  previous: readonly CluePart[],
): CluePart[] {
  const text = runs.map((r) => r.t).join("");
  const numbers = numberLookup(entries);
  const before = previous.filter(isReference);
  const gone = before.filter((part) => numbers(part.ref) === undefined);
  const out: CluePart[] = [];
  let at = 0;
  for (const { at: from, end, number, dir } of namesIn(text)) {
    let part: ReferencePart | undefined;
    if (number === GONE) {
      const i = gone.findIndex((g) => g.ref.dir === dir);
      if (i !== -1) [part] = gone.splice(i, 1);
    } else {
      const entry = entries.find(
        (e) => e.dir === dir && e.number === Number(number),
      );
      if (entry !== undefined) part = referenceTo(entry);
      // The one already there keeps the answer it was written for, so a change still shows.
      const kept = before.find(
        (p) => part !== undefined && placeKey(p.ref) === placeKey(part.ref),
      );
      if (part !== undefined && kept?.was !== undefined)
        part = { ...part, was: kept.was };
    }
    if (part === undefined) continue;
    out.push(...slice(runs, at, from), { ...part, short: true });
    at = end;
  }
  out.push(...slice(runs, at, text.length));
  return normalParts(out);
}

/** An entry's number, as a reference. */
export const referenceTo = (entry: EntryView): ReferencePart => ({
  ref: { dir: entry.dir, row: entry.row, col: entry.col },
  ...(entry.letters === null ? {} : { was: entry.letters }),
  short: true,
});

/** After an entry's number in a clue. Print's own words, so they are English whatever language Crossy
 * is in. */
export const PRINTED = { across: "-Across", down: "-Down" } as const;
/** An entry's name as a clue has it: "122-Across". */
export const printedName = (entry: Pick<EntryView, "number" | "dir">): string =>
  `${entry.number}${PRINTED[entry.dir]}`;

/** Words that can only go on with an entry's name: "See ", "With " at the start, "17-Across and ". */
const ASKS = [
  /(?:^[\s*]*|[(,;]\s*)(?:see|with)\s$/i,
  /[0-9?](?:-|[-\s](?:across|down))\s*(?:,?\s*and|&)\s$/i,
  /[0-9?]-,\s$/,
];
/** Whether a clue, as far as the caret, waits for the name of an entry. */
export const asksForEntry = (before: string): boolean =>
  ASKS.some((words) => words.test(before));

/** Names left as text because no entry in the grid has them. */
export function unlinkedReferences(
  parts: readonly CluePart[],
): { number: number; dir: Dir }[] {
  return parts
    .filter((part): part is TextPart => !isReference(part))
    .flatMap((part) => namesIn(part.t))
    .filter((name) => name.number !== GONE)
    .map((name) => ({ number: Number(name.number), dir: name.dir }));
}

/** The clue as it is kept once the maker leaves the field: single spaces, none at the ends. */
export function tidyParts(parts: readonly CluePart[]): CluePart[] {
  const out: CluePart[] = [];
  let spaced = true; // the start counts as a space, so none leads
  for (const part of parts) {
    if (isReference(part)) {
      out.push(part);
      spaced = false;
      continue;
    }
    let t = part.t.replace(/\s+/g, " ");
    if (spaced) t = t.replace(/^ /, "");
    if (t === "") continue;
    spaced = t.endsWith(" ");
    out.push(styled(t, part.s ?? []));
  }
  const last = out.at(-1);
  if (last !== undefined && !isReference(last)) {
    const t = last.t.replace(/ $/, "");
    out.pop();
    if (t !== "") out.push(styled(t, last.s ?? []));
  }
  return normalParts(out);
}
