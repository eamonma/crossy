// A clue's text (ARCHITECTURE.md, section 3): styled runs, and references that name an entry's
// place, so "53-Across" follows its entry when the numbers move. The field edits plain styled runs;
// linkReferences turns the names typed in them into references again on every edit. Pure.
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

// Clues are content, not interface: the names in them are the ones crosswords print, in English
// whatever language Crossy is in.
const DIRECTION: Record<Dir, string> = { across: "Across", down: "Down" };
/** Stands for the number of an entry that is no longer in the grid. */
const NO_NUMBER = "?";

function referenceText(part: ReferencePart, numbers: NumberLookup): string {
  const number = numbers(part.ref) ?? NO_NUMBER;
  return part.short === true
    ? `${number}-`
    : `${number}-${DIRECTION[part.ref.dir]}`;
}

/** The clue as styled text, with today's numbers. */
export function runsOf(
  parts: readonly CluePart[],
  numbers: NumberLookup,
): TextPart[] {
  return mergeRuns(
    parts.map((part) =>
      isReference(part) ? { t: referenceText(part, numbers) } : part,
    ),
  );
}

export function plainText(
  parts: readonly CluePart[],
  numbers: NumberLookup,
): string {
  return parts
    .map((part) => (isReference(part) ? referenceText(part, numbers) : part.t))
    .join("");
}

const STYLE_ORDER: readonly TextStyle[] = ["b", "i", "sub", "sup"];
const styled = (t: string, styles: readonly TextStyle[]): TextPart => {
  const s = STYLE_ORDER.filter((x) => styles.includes(x));
  return s.length === 0 ? { t } : { t, s };
};
const sameStyles = (a: TextPart, b: TextPart): boolean =>
  STYLE_ORDER.every((x) => (a.s ?? []).includes(x) === (b.s ?? []).includes(x));

/** The shortest list of runs with the same text and styles (PROTOCOL.md section 12, laws 3 to 5). */
export function mergeRuns(runs: readonly TextPart[]): TextPart[] {
  const out: TextPart[] = [];
  for (const run of runs) {
    if (run.t === "") continue;
    const last = out.at(-1);
    if (last !== undefined && sameStyles(last, run))
      out[out.length - 1] = styled(last.t + run.t, last.s ?? []);
    else out.push(styled(run.t, run.s ?? []));
  }
  return out;
}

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
  const off = middle.length > 0 && middle.every((r) => r.s?.includes(style));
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

/** Where text was typed: from its start to the caret. Null when nothing was added. */
export function insertedRange(
  before: string,
  after: string,
  caret: number,
): readonly [number, number] | null {
  const added = after.length - before.length;
  return added <= 0 ? null : [caret - added, caret];
}

// "53-Across", or the "20-" before another. Three digits at most, and none before them, so a year
// never reads as one.
const NAME = /(?<![0-9])([0-9]{1,3}|\?)-(across|down)\b/gi;
const SHORT = /(?<![0-9])([0-9]{1,3})-(?=\s*(?:,|and\b|&|or\b))/gi;
/** What may stand between "20-" and the name it takes its direction from. */
const JOINER = /^[\s,&]*(?:and|or)?[\s,&]*$/i;

const dirOf = (word: string): Dir => (/^a/i.test(word) ? "across" : "down");

interface Found {
  readonly at: number;
  readonly end: number;
  readonly number: string;
  readonly dir: Dir;
  readonly short: boolean;
}

function namesIn(text: string): Found[] {
  const full = [...text.matchAll(NAME)].map((m) => ({
    at: m.index,
    end: m.index + m[0].length,
    number: m[1]!,
    dir: dirOf(m[2]!),
    short: false,
  }));
  const all: Found[] = [...full];
  const shorts = [...text.matchAll(SHORT)].reverse();
  for (const m of shorts) {
    const at = m.index;
    const end = at + m[0].length;
    const next = all.filter((f) => f.at >= end).sort((a, b) => a.at - b.at)[0];
    if (next === undefined || !JOINER.test(text.slice(end, next.at))) continue;
    all.push({ at, end, number: m[1]!, dir: next.dir, short: true });
  }
  return all.sort((a, b) => a.at - b.at);
}

/** Styled text from the field, as clue parts. `previous` is the clue before the edit: a reference
 * to an entry that has gone reads "?-Down" in the field and cannot be found by number again. */
export function linkReferences(
  runs: readonly TextPart[],
  entries: readonly EntryView[],
  previous: readonly CluePart[],
): CluePart[] {
  const text = runs.map((r) => r.t).join("");
  const numbers = numberLookup(entries);
  const gone = previous
    .filter(isReference)
    .filter((part) => numbers(part.ref) === undefined);
  const out: CluePart[] = [];
  let at = 0;
  for (const name of namesIn(text)) {
    let part: ReferencePart | undefined;
    if (name.number === NO_NUMBER) {
      const i = gone.findIndex((g) => g.ref.dir === name.dir);
      if (i !== -1) [part] = gone.splice(i, 1);
    } else {
      const entry = entries.find(
        (e) => e.dir === name.dir && e.number === Number(name.number),
      );
      if (entry !== undefined)
        part = {
          ref: { dir: entry.dir, row: entry.row, col: entry.col },
          ...(entry.letters === null ? {} : { was: entry.letters }),
          ...(name.short ? { short: true as const } : {}),
        };
      // The one already there keeps the answer it was written for, so a change still shows.
      const kept = previous
        .filter(isReference)
        .find(
          (p) => part !== undefined && placeKey(p.ref) === placeKey(part.ref),
        );
      if (part !== undefined && kept?.was !== undefined)
        part = { ...part, was: kept.was };
    }
    if (part === undefined) continue;
    out.push(...slice(runs, at, name.at), part);
    at = name.end;
  }
  out.push(...slice(runs, at, text.length));
  return joinText(out);
}

/** Merge neighbouring runs of text, leaving references where they are. */
function joinText(parts: readonly CluePart[]): CluePart[] {
  const out: CluePart[] = [];
  let text: TextPart[] = [];
  const flush = (): void => {
    out.push(...mergeRuns(text));
    text = [];
  };
  for (const part of parts)
    if (isReference(part)) {
      flush();
      out.push(part);
    } else text.push(part);
  flush();
  return out;
}

/** Names left as text because no entry in the grid has them. */
export function unlinkedReferences(
  parts: readonly CluePart[],
): { number: number; dir: Dir }[] {
  return parts
    .filter((part): part is TextPart => !isReference(part))
    .flatMap((part) => namesIn(part.t))
    .filter((name) => !name.short && name.number !== NO_NUMBER)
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
  return joinText(out);
}
