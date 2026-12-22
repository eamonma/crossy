/** For tests: chance that comes out the same every time for one seed (mulberry32). */
export function randomFrom(seed: number) {
  let a = seed;
  const next = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return {
    under: (n: number): number => Math.floor(next() * n),
    chance: (p: number): boolean => next() < p,
  };
}
