// Shuffled decks. The same number deals the same cards, so friends in one room get the same jokes in the
// same order and two waits in a row differ.

/** Mulberry32: a run of numbers from 0 to 1 that starts over the same for the same seed. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deal<Card>(deck: readonly Card[], seed: number): Card[] {
  const roll = dice(Math.imul(seed, 7919) + deck.length);
  const cards = [...deck];
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(roll() * (i + 1));
    [cards[i], cards[j]] = [cards[j]!, cards[i]!];
  }
  return cards;
}

/** The card a deck gives the `n`th time. */
export const card = <Card>(
  deck: readonly Card[],
  seed: number,
  n: number,
): Card => deal(deck, seed)[n % deck.length]!;
