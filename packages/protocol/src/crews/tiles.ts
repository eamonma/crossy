// A crew's solved puzzles laid out round its table (PROTOCOL.md section 12d, "Puzzles laid out"): where
// the next one goes, the order they are counted in, and a puzzle as colours. Pinned by
// vectors/crews/places.json, numbers.json and painting.json.
//
// INV-6: a painting is read by people who were not in the room. It takes who placed which square and
// gives numbers for them, and there is no letter in either.

import { hash } from "./hash";
import { at, compareIds } from "./order";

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

/**
 * A crew's laid puzzles in the order they were solved, which is how they are counted, whenever each was laid:
 * the first is `number` 1.
 */
export function inOrderSolved<
  T extends { readonly gameId: string; readonly completedAt: string },
>(laid: readonly T[]): readonly T[] {
  return [...laid].sort(
    (a, b) =>
      at(a.completedAt) - at(b.completedAt) || compareIds(a.gameId, b.gameId),
  );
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
  const index = new Map<string, number>();
  const by = new Array<number | null>(squares).fill(null);
  for (const { cell, userId } of placed) {
    if (!index.has(userId)) index.set(userId, index.size);
    by[cell] = index.get(userId)!;
  }
  return {
    people: [...index.keys()].map((userId) => ({
      userId,
      slot: slots[userId] ?? null,
    })),
    squares: by,
    order: placed.map(({ cell }) => cell),
  };
}

/** The rarest title of a room, for whoever sees its tile. No line and no clue: those are for people who
 * were there (INV-6). */
export interface CrewLead {
  /** A title's kind. A string, since an app may be older than the kind. */
  readonly kind: string;
  /** Who it is for, as indexes into the tile's `people`. Empty for a moment of the whole room. */
  readonly by: readonly number[];
  /** The last square of what they did. Null for a title with no squares. */
  readonly cell: number | null;
}

/** A title beside a painting: whoever it is for who placed no square joins the painting's people. */
export function withLead(
  painting: Painting,
  title: {
    readonly kind: string;
    readonly userIds: readonly string[];
    readonly cells: readonly number[];
  } | null,
): { readonly painting: Painting; readonly lead: CrewLead | null } {
  if (title === null) return { painting, lead: null };
  const ids = [
    ...new Set([
      ...painting.people.map((person) => person.userId),
      ...title.userIds,
    ]),
  ];
  return {
    painting: {
      ...painting,
      people: ids.map(
        (userId, i) => painting.people[i] ?? { userId, slot: null },
      ),
    },
    lead: {
      kind: title.kind,
      by: title.userIds.map((userId) => ids.indexOf(userId)),
      cell: title.cells.at(-1) ?? null,
    },
  };
}

/**
 * Which laid puzzle each kind of animal stands on: one of each, on the last of the first `shown` that leads
 * with it. `leads` are the kinds in the order the puzzles are counted in. By kind, the puzzle's number.
 */
export function standingOn(
  leads: readonly (string | null)[],
  shown: number = leads.length,
): ReadonlyMap<string, number> {
  const on = new Map<string, number>();
  leads.slice(0, shown).forEach((kind, i) => {
    if (kind !== null) on.set(kind, i + 1);
  });
  return on;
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
