// How a result and a fix go into the puzzle, as commands. Run together they are one undo step.
import type {
  AutofillRun,
  BuildAroundRequest,
  BuildResult,
  Command,
  FilledSquares,
  Fix,
  StudioState,
} from "../contracts";
import { rowsOf, suggestedIn } from "./request";
import type { Asked } from "./request";

const split = (letters: FilledSquares) => ({
  squares: letters.map(([square]) => square),
  values: letters.map(([, value]) => value),
});

/** The letters of a fill that the grid can take: never over one the maker put in or accepted. */
export const takes = (
  { view }: Pick<StudioState, "view">,
  letters: FilledSquares,
): FilledSquares =>
  letters.filter(
    ([square]) =>
      !view.slices.letters.has(square) || view.slices.suggested.has(square),
  );

/** A fill. Suggestions it was free to replace and did not are taken out, since they belong to a
 * fill that is gone. */
export function placeFill(
  state: Pick<StudioState, "view">,
  letters: FilledSquares,
  run: AutofillRun,
  area?: readonly number[],
): Command[] {
  return [
    {
      type: "suggest",
      ...split(letters),
      run,
      replacing: [...suggestedIn(state, area)],
    },
  ];
}

export interface BuiltGrid {
  blocks: ReadonlySet<number>;
  letters: FilledSquares;
  /** Squares of theme entries it found places for. */
  theme: ReadonlySet<number>;
}

export function builtGrid(
  { pattern, places }: Pick<BuildResult, "pattern" | "places">,
  themeEntries: readonly string[],
): BuiltGrid | null {
  if (pattern === null) return null;
  const cols = pattern[0]!.length;
  const squares = [...pattern.join("")];
  const theme = new Set<number>();
  places?.forEach(({ dir, row, col }, i) => {
    const step = dir === "across" ? 1 : cols;
    for (let n = 0; n < themeEntries[i]!.length; n += 1)
      theme.add(row * cols + col + n * step);
  });
  return {
    blocks: new Set(squares.flatMap((s, i) => (s === "#" ? [i] : []))),
    letters: squares.flatMap((s, i) => (s === "#" ? [] : [[i, s] as const])),
    theme,
  };
}

/** The fill of a grid autofill made: what was there and the theme entries in their places, and every
 * other square empty. */
export function madeRequest(
  { blocks, letters, theme }: BuiltGrid,
  asked: Omit<BuildAroundRequest, "requestId" | "budgetMs" | "seed">,
): Asked & { readonly themeEntries: readonly string[] } {
  const { size, themeEntries, wordLists, minScore, excluded, ownWords } = asked;
  const fixed = [...(asked.pattern ?? []).join("")];
  const drawn = Array.from({ length: size * size }, (_, i): string =>
    blocks.has(i) ? "#" : (fixed[i] ?? "."),
  );
  for (const [square, letter] of letters)
    if (theme.has(square)) drawn[square] = letter;
  const pattern = rowsOf(drawn, size);
  const columns = pattern.map((_, c) => pattern.map((row) => row[c]).join(""));
  // Words that were there whole stood as the theme entries did, whatever they score.
  const whole = [...pattern, ...columns]
    .flatMap((line) => line.split("#"))
    .filter((word) => /^[A-Z]{3,}$/.test(word));
  return {
    themeEntries: [...new Set([...themeEntries, ...whole])],
    wordLists,
    minScore,
    excluded,
    crude: asked.crude ?? false,
    ownWords,
    locked: [],
    pattern,
  };
}

/** A built grid, all of it as suggestions: the Studio chose the places of the theme entries too. It
 * comes in with the last one's suggestions out first, and can change nothing else (`suggest`). */
export const placeGrid = (
  { view }: Pick<StudioState, "view">,
  { blocks, letters }: BuiltGrid,
  run: AutofillRun,
): Command[] => [
  {
    type: "suggest",
    ...split(letters),
    blocks: [...blocks],
    replacing: [...view.slices.suggested, ...view.slices.suggestedBlocks],
    run,
  },
];

export function fixCommand(fix: Fix): Command {
  switch (fix.change) {
    case "clearEntry":
    case "clearSquare":
    case "clearArea":
    case "clearSuggestions":
      return { type: "clear", squares: fix.squares };
    case "addBlackSquares":
      return { type: "addBlock", squares: fix.squares };
    case "removeBlackSquares":
      return { type: "removeBlock", squares: fix.squares };
    case "lowerMinScore":
      return { type: "setAutofill", settings: { minScore: fix.minScore! } };
  }
}
