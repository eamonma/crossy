// Bit arithmetic for word sets. A set of words is a Uint32Array with one bit per word of its
// length's table (lexicon.ts), so "words that fit" is an AND and a count is a popcount.

export function popcount(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function countBits(set: Uint32Array): number {
  let n = 0;
  for (let k = 0; k < set.length; k++) if (set[k]) n += popcount(set[k]!);
  return n;
}

/** The position of the lowest set bit of a non-zero word. */
export function lowestBit(x: number): number {
  return 31 - Math.clz32(x & -x);
}

/** The lowest member of a set, or -1 when it is empty. */
export function firstBit(set: Uint32Array): number {
  for (let k = 0; k < set.length; k++)
    if (set[k]) return (k << 5) + lowestBit(set[k]!);
  return -1;
}

/** Every member, lowest first. */
export function members(set: Uint32Array): number[] {
  const out: number[] = [];
  for (let k = 0; k < set.length; k++) {
    let m = set[k]!;
    while (m) {
      const b = m & -m;
      out.push((k << 5) + (31 - Math.clz32(b)));
      m ^= b;
    }
  }
  return out;
}

export function hasBit(set: Uint32Array, id: number): boolean {
  return ((set[id >>> 5]! >>> (id & 31)) & 1) === 1;
}
