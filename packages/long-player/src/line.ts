// The pieces of the line, a new one each time another hand takes over (vectors/long-player/line.json). INV-6:
// numbers for people and for squares, and no letter. Pure.

export interface Piece {
  /** Null for a colour nobody remembers. */
  readonly slot: number | null;
  /** Its first square's place in the order, and the place after its last. */
  readonly from: number;
  readonly to: number;
}

export function lineOf({
  people,
  squares,
  order,
  white,
}: {
  /** The slot each wore. */
  readonly people: readonly (number | null)[];
  readonly squares: readonly (number | null)[];
  readonly order: readonly number[];
  /** How many squares are not black. */
  readonly white: number;
}): { readonly pieces: readonly Piece[]; readonly unknown: number } {
  const pieces: Piece[] = [];
  let hand: number | null | undefined;
  order.forEach((cell, i) => {
    const who = squares[cell] ?? null;
    if (who === hand) pieces.push({ ...pieces.pop()!, to: i + 1 });
    else {
      const slot = who === null ? null : (people[who] ?? null);
      pieces.push({ slot, from: i, to: i + 1 });
    }
    hand = who;
  });
  return { pieces, unknown: Math.max(0, white - order.length) };
}
