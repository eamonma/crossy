// Squares are numbered row by row from the top left.
interface Cols {
  readonly cols: number;
}
export const colOf = ({ cols }: Cols, square: number): number => square % cols;
export const rowOf = ({ cols }: Cols, square: number): number =>
  Math.floor(square / cols);
