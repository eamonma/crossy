// An answer that goes on in another entry. One clue is for all of it, "With 122-Across, …", and the
// rest says where that clue is: "See 17-Across". What a clue says is read from its words and its
// references, so it is the same whoever typed it. Pure, but for `writeSee`.
import type { StudioStore } from "../contracts";
import { hasText, recordOf } from "./answers";
import { isReference, placeKey, printedName, referenceTo } from "./clueText";
import type { Answers, CluePart, EntryView, ReferencePart } from "./model";

/** Stands for a reference while the words round it are read. */
const REF = "￼";
const NAME = `${REF}(?:[-\\s](?:across|down)\\b|-)?`;
const NAMES = `${NAME}(?:[\\s,&]*(?:\\band\\b)?[\\s,&]*${NAME})*`;
const WITH = [
  new RegExp(`^[\\s*]*with\\s+(${NAMES})\\s*(?:[,:;]|$)`, "i"),
  new RegExp(`[,;(]\\s*with\\s+(${NAMES})[\\s).]*$`, "i"),
];
const SEE = new RegExp(`^\\s*see\\s+(${NAMES})[\\s.]*$`, "i");

function namesIn(
  parts: readonly CluePart[],
  patterns: readonly RegExp[],
): readonly ReferencePart[] {
  const text = parts.map((p) => (isReference(p) ? REF : p.t)).join("");
  const found = patterns.map((p) => p.exec(text)).find((m) => m !== null);
  if (found == null) return [];
  const names = found[1]!;
  const count = (words: string): number => words.split(REF).length - 1;
  const from = count(text.slice(0, found.index + found[0].indexOf(names)));
  return parts.filter(isReference).slice(from, from + count(names));
}

/** The entries a clue says its answer goes on in: "With 122- and 140-Across, …". */
export const restIn = (parts: readonly CluePart[]): readonly ReferencePart[] =>
  namesIn(parts, WITH);
/** The entries a clue only sends the solver to: "See 17-Across". */
export const seeIn = (parts: readonly CluePart[]): readonly ReferencePart[] =>
  namesIn(parts, [SEE]);

export const seeClue = (to: EntryView): CluePart[] => [
  { t: "See " },
  referenceTo(to),
  { t: printedName(to).replace(/^\d+/, "") },
];

export interface Rest {
  /** Filled, with no clue yet: "See …" can be written for these. */
  readonly noClue: readonly EntryView[];
  /** With a clue of its own, which is left alone. */
  readonly clued: readonly EntryView[];
}
export const NO_REST: Rest = { noClue: [], clued: [] };

/** The rest of an entry's answer, going by its clue. */
export function restOf(
  entries: readonly EntryView[],
  answers: Answers,
  entry: EntryView,
  parts: readonly CluePart[],
): Rest {
  const named = new Set(restIn(parts).map(({ ref }) => placeKey(ref)));
  if (named.size === 0) return NO_REST;
  const rest = entries.filter(
    (e) => e.letters !== null && e !== entry && named.has(placeKey(e)),
  );
  const clueIn = (e: EntryView) => recordOf(answers, e)?.clues.find(hasText);
  return {
    noClue: rest.filter((e) => clueIn(e) === undefined),
    clued: rest.filter((e) => {
      const clue = clueIn(e);
      return clue !== undefined && seeIn(clue.parts).length === 0;
    }),
  };
}

/** Write "See 17-Across" for every part of an answer that has no clue. One step to undo. */
export function writeSee(
  studio: StudioStore,
  to: EntryView,
  parts: readonly CluePart[],
): void {
  const { view, document } = studio.read();
  const { noClue } = restOf(view.entries, document.answers, to, parts);
  const join = `see:${crypto.randomUUID()}`;
  for (const entry of noClue) {
    const { dir, row, col } = entry;
    studio.run(
      {
        type: "addClue",
        letters: entry.letters!,
        clue: {
          id: crypto.randomUUID(),
          parts: seeClue(to),
          source: "maker",
        },
        at: { dir, row, col },
      },
      { join },
    );
  }
}
