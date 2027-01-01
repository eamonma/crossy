/** The same letters in the same squares. */
export const sameLetters = (
  a: ReadonlyMap<number, string>,
  b: ReadonlyMap<number, string>,
): boolean =>
  a.size === b.size && [...a].every(([cell, value]) => b.get(cell) === value);
