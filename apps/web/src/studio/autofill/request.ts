// A puzzle, as the filler is asked about it. Pure.
import { fromFill } from "@crossy/protocol/studio";
import type {
  BuildAroundRequest,
  CannotBuild,
  FillRequest,
  StudioDocument,
  StudioState,
} from "../contracts";
import { DEFAULT_LISTS } from "../fill/lists";

type Asked = Omit<FillRequest, "requestId">;

/** The grid as rows, with `blank` squares left empty. A void is a black square the filler may not
 * take out (contracts/fill.ts). */
export function gridRequest(
  { grid, autofill }: StudioDocument,
  blank: ReadonlySet<number> = new Set(),
): Asked {
  const rebus: [number, string][] = [];
  const locked: number[] = [];
  const drawn = grid.squares.map((square, i) => {
    if (square.kind === "void") locked.push(i);
    if (square.kind !== "open") return "#";
    if (square.locked) locked.push(i);
    if (square.fill === undefined || blank.has(i)) return ".";
    const letters = fromFill(square.fill);
    if (letters.length > 1) rebus.push([i, letters]);
    return letters.charAt(0);
  });
  return {
    pattern: Array.from({ length: grid.rows }, (_, r) =>
      drawn.slice(r * grid.cols, (r + 1) * grid.cols).join(""),
    ),
    ...(rebus.length > 0 && { rebus }),
    locked,
    wordLists: listsOf(autofill),
    minScore: autofill.minScore,
    excluded: autofill.excluded,
    ownWords: 0,
  };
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

/** Theme entries a new grid must hold: every one but those only to be placed if they fit. */
export const requiredThemeEntries = (document: StudioDocument): string[] =>
  Object.entries(document.answers)
    .filter(
      ([, { themeEntry, revealer, required }]) =>
        (themeEntry || revealer) && required !== false,
    )
    .map(([letters]) => letters);

export function cannotBuild(document: StudioDocument): CannotBuild | null {
  const { rows, cols, squares } = document.grid;
  if (rows !== cols || rows < 3) return "notSquare";
  const { symmetry } = document.rules;
  if (symmetry !== "none" && symmetry !== "rotational") return "symmetry";
  const plain = squares.every(
    (square) =>
      square.kind === "block" ||
      (square.kind === "open" && !square.barRight && !square.barBelow),
  );
  if (!plain) return "shape";
  const fits = requiredThemeEntries(document).every(
    (letters) => /^[A-Z]{3,}$/.test(letters) && letters.length <= cols,
  );
  return fits ? null : "themeEntries";
}

export function buildRequest(
  document: StudioDocument,
): Omit<BuildAroundRequest, "requestId" | "budgetMs" | "seed"> {
  const { autofill, grid, rules } = document;
  return {
    size: grid.rows,
    themeEntries: requiredThemeEntries(document),
    symmetry: rules.symmetry === "rotational" ? "rotational" : "none",
    wordLists: listsOf(autofill),
    minScore: autofill.minScore,
    excluded: autofill.excluded,
    ownWords: 0,
  };
}
