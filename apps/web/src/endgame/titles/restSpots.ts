// Where each title's porcelain animal stands once the board rests (design/post-game/ENDGAME.md 5.9,
// ruling 57): on the free black square nearest its deed, at four fifths size so it stays inside it
// and covers no letter; a title with no squares on the one nearest the middle; and where the board
// has no black square left, on a shelf under the board. Pure, and held to
// vectors/endgame/titles/rest-spots.json, which iOS and Android read too.

export type Spot = { readonly block: number } | { readonly shelf: number };

export interface Board {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
}

/** A board from rows of text, `#` a black square (the vectors' form). */
export function boardOf(grid: readonly string[]): Board {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const blocks = new Set<number>();
  grid.forEach((row, r) => {
    for (let c = 0; c < row.length; c++)
      if (row[c] === "#") blocks.add(r * cols + c);
  });
  return { cols, rows, blocks };
}

/** Each title's spot, in the order sent; null for a kind this device has no animal for. Titles
 * with squares stand first, in the order sent, then those with none, so a squareless title never
 * takes the black square beside someone's deed. */
export function restSpots(
  board: Board,
  titles: readonly {
    readonly kind: string;
    readonly cells: readonly number[];
  }[],
  hasAnimal: (kind: string) => boolean,
): (Spot | null)[] {
  const { cols, rows } = board;
  // Row-major, so the first of equals is the lower square.
  const blocks = [...board.blocks].sort((a, b) => a - b);
  const taken = new Set<number>();
  const out: (Spot | null)[] = titles.map(() => null);
  let shelf = 0;
  const passes = [
    ...titles.flatMap((t, i) => (t.cells.length > 0 ? [i] : [])),
    ...titles.flatMap((t, i) => (t.cells.length === 0 ? [i] : [])),
  ];
  for (const i of passes) {
    const title = titles[i]!;
    if (!hasAnimal(title.kind)) continue;
    // Doubled square units: a square's centre and the middle are both whole.
    const last = title.cells.at(-1);
    const tx = last === undefined ? cols : 2 * (last % cols) + 1;
    const ty = last === undefined ? rows : 2 * Math.floor(last / cols) + 1;
    let best = -1;
    let bestD = Infinity;
    for (const b of blocks) {
      if (taken.has(b)) continue;
      const dx = 2 * (b % cols) + 1 - tx;
      const dy = 2 * Math.floor(b / cols) + 1 - ty;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    if (best < 0) out[i] = { shelf: shelf++ };
    else {
      taken.add(best);
      out[i] = { block: best };
    }
  }
  return out;
}
