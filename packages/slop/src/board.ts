// A filled grid as its entries, and as the Studio's document: the form the clue checks and `compile` share
// (design/slop/ARCHITECTURE.md section 5).
import { formOf, senses, spell } from "@crossy/definitions";
import type { Definition } from "@crossy/definitions";
import { FILLER, WORD_LISTS } from "@crossy/fill";
import type { StudioDocument } from "@crossy/protocol/studio";
import {
  apply,
  createDocument,
  derive,
  publishProblems,
  validate,
} from "@crossy/studio";
import type { WordsPort } from "./ports";
import type { Board, Entry, ThemeWord } from "./work";

export const BYLINE = "Slop";

const lists = WORD_LISTS.map(({ id, version }) => ({ id, version }));

/** The grid with its letters accepted. `at` and `seed` go in the record of what filled it. */
function filled(
  rows: readonly string[],
  theme: readonly ThemeWord[],
  { title, at, seed }: { title: string; at: string; seed: number },
): StudioDocument {
  const squares = [...rows.join("")];
  const black = squares.flatMap((c, i) => (c === "#" ? [i] : []));
  const open = squares.flatMap((c, i) => (c === "#" ? [] : [i]));
  let document = createDocument({
    rows: rows.length,
    cols: rows.length,
    preset: rows.length === 15 ? "american" : "custom",
    title,
    byline: BYLINE,
    themeEntries: theme.map(({ written }) => written),
    wordLists: lists,
  });
  if (black.length > 0)
    document = apply(document, {
      type: "addBlock",
      squares: black,
      alone: true,
    });
  document = apply(document, {
    type: "acceptAutofill",
    squares: open,
    values: open.map((i) => squares[i]!),
    run: {
      at,
      engine: FILLER,
      seed,
      wordLists: lists,
      minScore: 50,
      ownWords: 0,
    },
  });
  return apply(document, { type: "accept", squares: open });
}

/** The document with one clue for each entry that `texts` has one for. */
export function withClues(
  document: StudioDocument,
  entries: readonly Entry[],
  texts: Readonly<Record<string, string>>,
): StudioDocument {
  let out = document;
  for (const { id, letters, written, guess } of entries) {
    // A guess at the spaces is never kept (ARCHITECTURE.md of the Studio, 3.4).
    if (written !== null && !guess)
      out = apply(out, {
        type: "setAnswer",
        letters,
        fields: { answer: written },
      });
    const text = texts[id];
    if (text === undefined || text === "") continue;
    const clueId = `slop-${letters}`;
    out = apply(out, {
      type: "addClue",
      letters,
      clue: {
        id: clueId,
        parts: [{ t: text }],
        source: "suggested",
        from: { name: "slop" },
      },
    });
    out = apply(out, { type: "acceptClue", letters, clueId });
  }
  return out;
}

const DRAFT = { title: "", at: "1970-01-01T00:00:00.000Z", seed: 0 };

/** The board as a document, for the checks. Never kept. */
export const draftOf = (board: Pick<Board, "rows" | "theme">): StudioDocument =>
  filled(board.rows, board.theme, DRAFT);

/** The finished puzzle, or the codes of what stops it from being published. */
export function finished(
  board: Board,
  texts: Readonly<Record<string, string>>,
  facts: { title: string; at: string; seed: number },
): { document: StudioDocument | null; problems: readonly string[] } {
  const document = withClues(
    filled(board.rows, board.theme, facts),
    board.entries,
    texts,
  );
  const problems = [
    ...validate(document).map(({ rule }) => rule),
    ...publishProblems(document).errors.map(({ code }) => code),
  ];
  return { document: problems.length === 0 ? document : null, problems };
}

/** Whether the letters name somebody or something and are no ordinary word besides. */
export function isNameOnly(definition: Definition | null): boolean {
  if (definition === null) return false;
  const { groups, names } = definition;
  const capital = (headword: string): boolean => /^[A-Z]/.test(headword);
  const ordinary = groups.some(
    (g) => g.kind !== "name" && !capital(g.headword),
  );
  return !ordinary && (names.length > 0 || groups.length > 0);
}

/** How many ordinary meanings a word has, over all it can be: BEAT has a dozen, a set of initials none. */
export const turnsOf = (definition: Definition | null): number =>
  (definition?.groups ?? [])
    .filter((g) => g.source === "wordnet" && !/[A-Z]/.test(g.headword))
    .reduce((sum, g) => sum + g.senses.length, 0);

const SENSES = 3;
const SENSE_LENGTH = 110;

/** One line for whoever writes the clue: what it is a form of, then a few senses. */
function lineOf(definition: Definition): string {
  const form = formOf(definition);
  const lines = senses(definition)
    .slice(0, SENSES)
    .map(
      ({ kind, headword, text }) =>
        `${kind}${headword === null ? "" : ` ${headword}`}: ${text.slice(0, SENSE_LENGTH)}`,
    );
  const names = definition.names
    .slice(0, 1)
    .map((n) => `${n.title}: ${n.text}`);
  return [
    ...new Set([
      ...(form === null ? [] : [`${form.form} of ${form.headword}`]),
      ...lines,
      ...names,
    ]),
  ].join(" | ");
}

/** The entries of a filled grid. `few` are the answers said to be names that few would know. */
export async function readBoard(
  rows: readonly string[],
  theme: readonly ThemeWord[],
  define: WordsPort["define"],
  few: ReadonlySet<string>,
): Promise<Board> {
  const view = derive(draftOf({ rows, theme }));
  const ids = view.entries.map(
    (e) => `${e.number}${e.dir === "across" ? "A" : "D"}`,
  );
  const entries = await Promise.all(
    view.entries.map(async (e, i): Promise<Entry> => {
      const letters = e.letters!;
      const asked = theme.find((w) => w.letters === letters);
      const definition = await define(letters);
      const reading = definition?.reading ?? null;
      const name = isNameOnly(definition);
      return {
        id: ids[i]!,
        letters,
        cells: e.squares,
        crosses: e.crossings.map((other) => ids[other]!),
        written: asked?.written ?? reading?.text ?? null,
        guess: asked === undefined && reading?.from === "guess",
        means: definition === null ? "" : lineOf(definition),
        turns: turnsOf(definition),
        theme: asked !== undefined,
        name,
        // The model is asked. A word with an ordinary meaning can be clued by that, so it is never one.
        fewKnow:
          few.has(letters) &&
          (name || definition === null || !definition.found),
      };
    }),
  );
  return { rows, theme, entries };
}

/** Letters as squares hold them, for whatever a model wrote. */
export const lettersIn = (value: unknown): string =>
  typeof value === "string" ? spell(value) : "";
