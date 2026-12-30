// Undo and Redo take the cursor to what they changed, or a maker would not see it happen.
import type { Change, PuzzleView, SessionState } from "../contracts";

/** Where to go for these changes; null to stay, when the cursor is there already or the change is
 * nowhere in the grid. */
export function whereChanged(
  changes: readonly Change[],
  { slices, entries }: PuzzleView,
  { cursor, direction }: SessionState,
): Pick<SessionState, "cursor" | "direction" | "area"> | null {
  const { cols, rows } = slices.shape;
  const squares = new Set<number>();
  const answers = new Set<string>();
  for (const { path } of changes) {
    const [part, a, b] = path.split("/");
    if (part === "sq" && Number(a) < rows && Number(b) < cols)
      squares.add(Number(a) * cols + Number(b));
    else if (part === "ans" && a !== undefined) answers.add(a);
  }
  if (squares.size > 0) {
    const { blocks } = slices.pattern;
    if (squares.has(cursor) && !blocks.has(cursor)) return null;
    const changed = [...squares].sort((a, b) => a - b);
    const open = changed.filter((square) => !blocks.has(square));
    // Where only black squares changed, the next open square shows them.
    const all = open.length > 0 ? open : [besideOf(slices, changed[0]!)];
    const holding = entries.filter((entry) =>
      all.every((square) => entry.squares.includes(square)),
    );
    const facing =
      holding.length === 0 || holding.some(({ dir }) => dir === direction)
        ? direction
        : holding[0]!.dir;
    return { cursor: all[0]!, direction: facing, area: null };
  }
  const spelling = entries.filter(
    ({ letters }) => letters !== null && answers.has(letters),
  );
  const [entry] = spelling;
  if (entry === undefined || spelling.some((e) => e.squares.includes(cursor)))
    return null;
  return { cursor: entry.squares[0]!, direction: entry.dir, area: null };
}

/** The open square nearest after this one, or before it when there is none after. */
function besideOf(
  { pattern: { cols, rows, blocks, voids } }: PuzzleView["slices"],
  square: number,
): number {
  const isOpen = (s: number): boolean => !blocks.has(s) && !voids?.has(s);
  for (let s = square + 1; s < cols * rows; s += 1) if (isOpen(s)) return s;
  for (let s = square - 1; s >= 0; s -= 1) if (isOpen(s)) return s;
  return square;
}
