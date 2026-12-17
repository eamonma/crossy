// Prototype only (`?demo=reveal`). How light moves over a reveal's squares, from the step's own
// clock: the deed's squares replay one after another in neutral ink, the name's colour floods
// them in the same order, quicker. Reduce Motion lights them all at once. Pure.

/** 0 to 1 eased: slow out, slow in. */
export const easeInOut = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
};

/** 0 to 1 eased out: quick to arrive, settling. */
export const easeOut = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return 1 - (1 - c) ** 3;
};

/** A fade from `at` over `over` seconds, 0 to 1; a cut under Reduce Motion. */
export const fade = (
  since: number,
  at: number,
  over: number,
  reduced: boolean,
): number => (reduced ? (since >= at ? 1 : 0) : easeOut((since - at) / over));

/** Each square's light, 0 to 1, `since` seconds into a run over `cells` in order: one square
 * after another `step` apart (at most `most` for the whole run), each lighting over `rise`. */
export function sweep(
  cells: readonly number[],
  since: number,
  reduced: boolean,
  { step, most, rise }: { step: number; most: number; rise: number },
): Map<number, number> {
  const out = new Map<number, number>();
  const gap = cells.length <= 1 ? 0 : Math.min(step, most / (cells.length - 1));
  cells.forEach((cell, i) => {
    out.set(
      cell,
      reduced ? (since >= 0 ? 1 : 0) : easeOut((since - i * gap) / rise),
    );
  });
  return out;
}

/** The deed's replay: the squares light in the title's order, about a second for the run. */
export const replay = (
  cells: readonly number[],
  since: number,
  reduced: boolean,
) => sweep(cells, since, reduced, { step: 0.12, most: 0.9, rise: 0.22 });

/** The name's flood: the same order, a third of a second for the run. */
export const flood = (
  cells: readonly number[],
  since: number,
  reduced: boolean,
) => sweep(cells, since, reduced, { step: 0.05, most: 0.32, rise: 0.18 });

/** The centre of a set of squares, in squares from the board's top left. */
export function centreOf(
  cells: readonly number[],
  cols: number,
): { x: number; y: number } {
  if (cells.length === 0) return { x: cols / 2, y: cols / 2 };
  let x = 0;
  let y = 0;
  for (const c of cells) {
    x += (c % cols) + 0.5;
    y += Math.floor(c / cols) + 0.5;
  }
  return { x: x / cells.length, y: y / cells.length };
}

/** The top edge of a set of squares, in squares: where a name sits above them. */
export function topOf(cells: readonly number[], cols: number): number {
  return cells.reduce((m, c) => Math.min(m, Math.floor(c / cols)), Infinity);
}

/** A box between two others, `x` of the way, eased. */
export function between<B extends { x: number; y: number; w: number }>(
  a: B,
  b: B,
  x: number,
): B {
  const e = easeInOut(x);
  return {
    ...a,
    x: a.x + (b.x - a.x) * e,
    y: a.y + (b.y - a.y) * e,
    w: a.w + (b.w - a.w) * e,
  };
}
