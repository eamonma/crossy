import type { Symmetry } from "@crossy/protocol/studio";

/**
 * The other squares a black square goes in, under a symmetry: ascending, and never the square
 * itself. A turn or a diagonal needs a square grid. On any other, a quarter turn is a half turn
 * and a diagonal has no partners.
 */
export function partnersOf(
  { rows, cols }: { readonly rows: number; readonly cols: number },
  symmetry: Symmetry,
  square: number,
): readonly number[] {
  const row = Math.floor(square / cols);
  const col = square % cols;
  const at = (r: number, c: number): number => r * cols + c;
  const halfTurn = at(rows - 1 - row, cols - 1 - col);
  const isSquare = rows === cols;
  const partners = (): number[] => {
    switch (symmetry) {
      case "none":
        return [];
      case "rotational":
        return [halfTurn];
      case "quarterTurn":
        return isSquare
          ? [at(col, rows - 1 - row), halfTurn, at(cols - 1 - col, row)]
          : [halfTurn];
      case "leftRight":
        return [at(row, cols - 1 - col)];
      case "upDown":
        return [at(rows - 1 - row, col)];
      case "diagonal":
        return isSquare ? [at(col, row)] : [];
      case "antiDiagonal":
        return isSquare ? [at(cols - 1 - col, rows - 1 - row)] : [];
    }
  };
  return [...new Set(partners())]
    .filter((partner) => partner !== square)
    .sort((a, b) => a - b);
}
