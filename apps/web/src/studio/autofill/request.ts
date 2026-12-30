// A puzzle, as the filler is asked about it. Pure.
import { fromFill } from "@crossy/protocol/studio";
import { partnersOf, standingGrid } from "@crossy/studio";
import type {
  BuildAroundRequest,
  CannotBuild,
  FillRequest,
  OwnWords,
  StudioDocument,
  StudioState,
  Symmetry,
  WordsRequest,
} from "../contracts";
import { DEFAULT_LISTS } from "../fill/lists";

/** What the maker decided about words for every puzzle. */
export interface WordRules {
  readonly own: OwnWords;
  readonly crude: boolean;
}
export const EVERY_WORD: WordRules = {
  own: { excluded: [], revision: 0 },
  crude: false,
};
const wordsOf = (
  autofill: StudioDocument["autofill"],
  { own, crude }: WordRules,
) => ({
  wordLists: listsOf(autofill),
  minScore: autofill.minScore,
  excluded: [...new Set([...autofill.excluded, ...own.excluded])],
  crude,
  ownWords: own.revision,
});

export type Asked = Omit<FillRequest, "requestId">;

export const rowsOf = (squares: readonly string[], cols: number): string[] =>
  Array.from({ length: squares.length / cols }, (_, r) =>
    squares.slice(r * cols, (r + 1) * cols).join(""),
  );

/** The grid as rows, with `blank` squares left empty and the letters of `put` in it. A void is a black square the filler may not
 * take out (contracts/fill.ts). */
export function gridRequest(
  { grid, autofill }: StudioDocument,
  blank: ReadonlySet<number> = new Set(),
  rules: WordRules = EVERY_WORD,
  put: ReadonlyMap<number, string> = new Map(),
): Asked {
  const rebus: [number, string][] = [];
  const locked: number[] = [];
  const drawn = grid.squares.map((square, i) => {
    if (square.kind === "void") locked.push(i);
    if (square.kind !== "open") return "#";
    if (square.locked) locked.push(i);
    const letters =
      put.get(i) ??
      (square.fill === undefined || blank.has(i)
        ? undefined
        : fromFill(square.fill));
    if (letters === undefined) return ".";
    if (letters.length > 1) rebus.push([i, letters]);
    return letters.charAt(0);
  });
  return {
    pattern: rowsOf(drawn, grid.cols),
    ...(rebus.length > 0 && { rebus }),
    locked,
    ...wordsOf(autofill, rules),
  };
}

/** An autofill: what the maker put in stands, and suggestions are free, all of them or those among some
 * squares. */
export const autofillRequest = (
  document: StudioDocument,
  among: readonly number[] | undefined,
  rules: WordRules,
): Asked => ({
  ...standingGrid(document, among && { among }),
  ...wordsOf(document.autofill, rules),
});

export function wordsRequest(
  { autofill }: StudioDocument,
  pattern: string,
  limit: number,
  rules: WordRules,
): Omit<WordsRequest, "requestId"> {
  const { minScore, excluded, crude } = wordsOf(autofill, rules);
  return { pattern, limit, minScore, excluded, crude };
}

export const listsOf = ({
  wordLists,
}: StudioDocument["autofill"]): FillRequest["wordLists"] =>
  wordLists.length > 0 ? wordLists : DEFAULT_LISTS;

/** Suggested squares, all of them or those among some: letters autofill may replace. */
export function suggestedIn(
  { view }: Pick<StudioState, "view">,
  squares?: readonly number[],
): ReadonlySet<number> {
  const { suggested } = view.slices;
  return squares === undefined
    ? suggested
    : new Set(squares.filter((square) => suggested.has(square)));
}

export const themeEntriesOf = ({ answers }: StudioDocument): string[] =>
  Object.keys(answers).filter(
    (letters) => answers[letters]!.themeEntry || answers[letters]!.revealer,
  );

/** Theme entries a grid must hold: every one but those only to be placed if they fit. */
const requiredThemeEntries = (document: StudioDocument): string[] =>
  themeEntriesOf(document).filter(
    (letters) => document.answers[letters]!.required !== false,
  );

export function cannotBuild(document: StudioDocument): CannotBuild | null {
  const { rows, cols, squares } = document.grid;
  if (rows !== cols || rows < 3) return "notSquare";
  const plain = squares.every(
    (square) =>
      square.kind === "block" ||
      (square.kind === "open" && !square.barRight && !square.barBelow),
  );
  if (!plain) return "shape";
  const letters = [...ownLetters(document).values()];
  if (!letters.every((value) => /^[A-Z]$/.test(value))) return "letters";
  const fits = requiredThemeEntries(document).every(
    (letters) => /^[A-Z]{3,}$/.test(letters) && letters.length <= cols,
  );
  return fits ? null : "themeEntries";
}

/** Which symmetry to name when the theme entries don't fit the puzzle's own: the usual ones first.
 * Never a quarter turn: whatever has that has a half turn too. */
const OFFERED: readonly Symmetry[] = [
  "rotational",
  "leftRight",
  "upDown",
  "diagonal",
  "antiDiagonal",
  "none",
];

/** By square: the letters that stay whatever autofill does. Suggestions are the ones that need not. */
export const ownLetters = ({
  grid,
}: StudioDocument): ReadonlyMap<number, string> =>
  new Map(
    grid.squares.flatMap((square, i) =>
      square.kind === "open" && square.fill !== undefined && !square.suggested
        ? [[i, fromFill(square.fill)] as const]
        : [],
    ),
  );

interface Written {
  readonly letters: string;
  /** The square before it and the one after it, where the grid has them. */
  readonly ends: readonly number[];
}

/** Theme entries that are in the grid: their letters in a row, with none beside them. A black square
 * may not have closed them yet, and then the grid that is built does. */
function themeEntriesInGrid(document: StudioDocument): Written[] {
  const { rows, cols } = document.grid;
  const own = ownLetters(document);
  const theme = new Set(themeEntriesOf(document));
  const out: Written[] = [];
  const look = (length: number, at: (i: number) => number): void => {
    for (let from = 0; from < length; from += 1) {
      let to = from;
      let letters = "";
      for (; to < length && own.has(at(to)); to += 1)
        letters += own.get(at(to))!;
      if (theme.has(letters))
        out.push({
          letters,
          ends: [from - 1, to].filter((i) => i >= 0 && i < length).map(at),
        });
      from = to;
    }
  };
  for (let r = 0; r < rows; r += 1) look(cols, (c) => r * cols + c);
  for (let c = 0; c < cols; c += 1) look(rows, (r) => r * cols + c);
  return out;
}

/**
 * The black squares that stay when a grid is built: those that end a theme entry, and their partners.
 * The document can't tell a black square the maker drew from one autofill put in, so every other one
 * may be moved. Once it can, this is the one place to say which stay.
 */
const blackSquaresThatStay = (
  { grid, rules }: StudioDocument,
  inGrid: readonly Written[],
): ReadonlySet<number> =>
  new Set(
    inGrid
      .flatMap(({ ends }) => ends)
      .flatMap((q) => [q, ...partnersOf(grid, rules.symmetry, q)]),
  );

export function buildRequest(
  document: StudioDocument,
  words: WordRules = EVERY_WORD,
): Omit<BuildAroundRequest, "requestId" | "budgetMs" | "seed"> {
  const { autofill, grid, rules } = document;
  const own = ownLetters(document);
  const inGrid = themeEntriesInGrid(document);
  const black = blackSquaresThatStay(document, inGrid);
  const drawn = grid.squares.map(
    (_, q) => own.get(q) ?? (black.has(q) ? "#" : "."),
  );
  return {
    size: grid.rows,
    pattern: rowsOf(drawn, grid.cols),
    themeEntries: requiredThemeEntries(document).filter(
      (letters) => !inGrid.some((entry) => entry.letters === letters),
    ),
    symmetry: rules.symmetry,
    otherSymmetries: OFFERED.filter((s) => s !== rules.symmetry),
    ...wordsOf(autofill, words),
  };
}
