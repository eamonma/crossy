/** A square by its row and column, which stay its own when the grid grows or is cut. */
export const nameOfSquare = (square: number, cols: number): string =>
  `${Math.floor(square / cols)}/${square % cols}`;
