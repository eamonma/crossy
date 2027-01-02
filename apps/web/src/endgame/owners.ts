// Whose each square of a finished board is. The bloom starts from who wrote in it last, which the store already
// knows; who was first right in it, the attribution everything else is painted by (design/post-game/FIRST-CORRECT.md),
// takes an answer from the server (wire.ts). User ids only, never a letter (INV-6).

/** Cell index to the person whose square it is. One nobody wrote in has no entry. */
export type Owners = ReadonlyMap<number, string>;

/** What the store says of a square's last writer. */
export interface WriterSource {
  writerOf(cell: number): string | null;
}

export function lastWriters(store: WriterSource, cellCount: number): Owners {
  const owners = new Map<number, string>();
  for (let cell = 0; cell < cellCount; cell += 1) {
    const by = store.writerOf(cell);
    if (by !== null) owners.set(cell, by);
  }
  return owners;
}
