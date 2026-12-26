// A crew's solved puzzles laid out round its table (PROTOCOL.md section 12d, "Puzzles laid out"): where
// the next one goes, and a puzzle as colours. Pinned by vectors/crews/places.json and painting.json.
//
// INV-6: a painting is read by people who were not in the room. It takes who placed which square and
// gives numbers for them, and there is no letter in either.

/** A square of the floor. The table has 0, 0; `x` grows to the right and `y` toward the reader. */
export interface TilePlace {
  readonly x: number;
  readonly y: number;
}

const BESIDE = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
/** The most the edge wanders, and the most a crew's middle is off the table's, in thousandths. */
const RAGGED = 950;
const SKEW = 250;

/** FNV-1a over ASCII, 32 bits. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1)
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * Where a crew's next puzzle lies: the free square nearest the table that touches what is there, by the
 * crew's own ragged idea of near. Whole numbers only, so it comes out the same everywhere.
 */
export function nextPlace(
  crewId: string,
  laid: readonly TilePlace[],
): TilePlace {
  // The first goes at the foot of the table, where the reader sits.
  if (laid.length === 0) return { x: 0, y: 1 };
  const skew = (axis: "x" | "y"): number =>
    (hash(`${crewId}:${axis}`) % (2 * SKEW + 1)) - SKEW;
  const [skewX, skewY] = [skew("x"), skew("y")];
  const score = (x: number, y: number): number =>
    Math.floor(Math.sqrt((1000 * x - skewX) ** 2 + (1000 * y - skewY) ** 2)) +
    (hash(`${crewId}:${x},${y}`) % RAGGED);
  const key = (x: number, y: number): string => `${x},${y}`;
  const full = [{ x: 0, y: 0 }, ...laid];
  const seen = new Set(full.map(({ x, y }) => key(x, y)));
  let best: (TilePlace & { score: number }) | null = null;
  for (const from of full)
    for (const [dx, dy] of BESIDE) {
      const [x, y] = [from.x + dx, from.y + dy];
      if (seen.has(key(x, y))) continue;
      seen.add(key(x, y));
      const one = { x, y, score: score(x, y) };
      if (
        best === null ||
        (one.score - best.score || y - best.y || x - best.x) < 0
      )
        best = one;
    }
  return { x: best!.x, y: best!.y };
}

/** A solved puzzle as colours, with everyone in it by id, as it is kept. */
export interface Painting {
  /** Who first placed a square, in the order of their first one, and the colour each wore. */
  readonly people: readonly {
    readonly userId: string;
    readonly slot: number | null;
  }[];
  /** Row by row, an index into `people`, or null. */
  readonly squares: readonly (number | null)[];
  /** The squares in the order they were placed. */
  readonly order: readonly number[];
}

/** The same as a crew reads it. */
export interface CrewPainting extends Omit<Painting, "people"> {
  readonly people: readonly {
    /** Null for someone with no chair in the crew. They are not named. */
    readonly userId: string | null;
    /** The colour they wore in that room, or null when nothing says. */
    readonly slot: number | null;
  }[];
}

/** `squares` is how many squares the grid has; `placed` who was first right in each, in order. */
export function paintingOf(
  squares: number,
  placed: readonly { readonly cell: number; readonly userId: string }[],
  slots: Readonly<Record<string, number>>,
): Painting {
  const at = new Map<string, number>();
  const by = new Array<number | null>(squares).fill(null);
  for (const { cell, userId } of placed) {
    if (!at.has(userId)) at.set(userId, at.size);
    by[cell] = at.get(userId)!;
  }
  return {
    people: [...at.keys()].map((userId) => ({
      userId,
      slot: slots[userId] ?? null,
    })),
    squares: by,
    order: placed.map(({ cell }) => cell),
  };
}

/** A painting for the people of a crew, who are the only ones it names. */
export function paintingFor(
  painting: Painting,
  crew: readonly string[],
): CrewPainting {
  return {
    ...painting,
    people: painting.people.map(({ userId, slot }) => ({
      userId: crew.includes(userId) ? userId : null,
      slot,
    })),
  };
}
