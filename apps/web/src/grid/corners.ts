// The corner rule (design/studio/GRID.md section 7). A square has four corners, and each answers one
// question, the same on every board:
//
//   number   top left       Where am I?                    The number, and nothing else.
//   signal   top right      What does this square need?    An error, a teammate's arrow, a count.
//   tip      its very tip   Is there a note?               A notch, as a spreadsheet marks a comment.
//   people   bottom right   Who is here?                   A puck, a photo, a badge.
//   hand     bottom left    What has the maker fixed?      A lock.
//
// Features hand in claims. Inside a corner the highest rank is drawn and the rest are not; a claim
// that loses is still spoken and still in its panel. A mark that has no corner here is a ground, an
// edge or a ring. The rule is shared; the glyphs are each board's own table, so the solve board
// never learns the Studio's marks. Pure: React's types only.
import type { ReactNode } from "react";

const CORNERS = ["number", "signal", "tip", "people", "hand"] as const;
export type Corner = (typeof CORNERS)[number];

/** One feature's bid for one square's corner. */
export interface Claim<Kind extends string = string> {
  readonly square: number;
  /** A row of the board's glyph table. */
  readonly kind: Kind;
  /** Digits or an initial. */
  readonly text?: string;
  /** A token reference, or an identity colour. */
  readonly paint?: string;
}

/** One kind of glyph: where it stands, what it outranks, and how it draws. */
export interface GlyphDef<Kind extends string = string> {
  readonly corner: Corner;
  /** Higher wins inside a corner. */
  readonly rank: number;
  /** The type size in units, for a glyph that is type and so has a smallest size worth drawing.
   * Omitted for shapes, and for the number, which draws at any size as on every crossword. */
  readonly type?: number;
  /** The kind to draw instead when the type is too small; undefined draws nothing. */
  readonly fallback?: (claim: Claim<Kind>) => Kind | undefined;
  /** Draw at a square whose corner is `x`, `y`. */
  draw(x: number, y: number, claim: Claim<Kind>): ReactNode;
}

export type Glyphs<Kind extends string = string> = Readonly<
  Record<Kind, GlyphDef<Kind>>
>;

/** The smallest type, in CSS pixels, a person is asked to read as data. */
export const TYPE_FLOOR_PX = 8;

/** At most one claim a corner a square, by square and then by corner. `scale` is screen pixels a
 * unit, which decides whether type can be read. Equal ranks go to the first claim. */
export function resolveCorners<Kind extends string>(
  claims: Iterable<Claim<Kind>>,
  glyphs: Glyphs<Kind>,
  scale: number,
): readonly Claim<Kind>[] {
  const legible = ({ type }: GlyphDef<Kind>) =>
    type === undefined || type * scale >= TYPE_FLOOR_PX;
  /** Keyed so that the keys' order is the drawing order. */
  const held = new Map<number, Claim<Kind>>();
  for (const claim of claims) {
    let settled = claim;
    let glyph = glyphs[claim.kind];
    if (!legible(glyph)) {
      const kind = glyph.fallback?.(claim);
      if (kind === undefined || !legible(glyphs[kind])) continue;
      settled = { ...claim, kind };
      glyph = glyphs[kind];
    }
    const key = claim.square * CORNERS.length + CORNERS.indexOf(glyph.corner);
    const rival = held.get(key);
    if (rival !== undefined && glyphs[rival.kind].rank >= glyph.rank) continue;
    held.set(key, settled);
  }
  return [...held].sort(([a], [b]) => a - b).map(([, claim]) => claim);
}

/** The squares whose people corner is taken, where the letter steps aside. */
export function crowded<Kind extends string>(
  settled: Iterable<Claim<Kind>>,
  glyphs: Glyphs<Kind>,
): ReadonlySet<number> {
  const squares = new Set<number>();
  for (const { kind, square } of settled)
    if (glyphs[kind].corner === "people") squares.add(square);
  return squares;
}

/** Where the marks every board shares stand, in the square's own units: DESIGN.md section 10's
 * numbers. A board's own marks keep their places in its own glyph table. */
export const PLACE = {
  number: { x: 2, y: 10, size: 10, weight: 700 },
  /** A teammate's direction, a triangle drawn in a 12-unit box. */
  arrow: {
    x: 27,
    y: 3,
    scale: 7 / 12,
    across: "M0 0 L12 6 L0 12 Z",
    down: "M0 0 L6 12 L12 0 Z",
  },
  /** One teammate, by their initial. */
  puck: { center: 30, radius: 5, size: 8 },
  /** One teammate, by their photo: at the puck's size a face is a smudge on a phone. The ring keeps
   * their colour, since colour is identity and a photo is not. */
  photo: { center: 29, radius: 7, ring: 1 },
  /** How many teammates, when there is more than one. */
  badge: { center: 29, radius: 7, size: 9 },
  /** A square a solver picked, on the endgame's board. */
  pick: { x: 29.5, y: 6.5, radius: 2 },
} as const;

/** How far a single letter steps left for the people corner: clear of the puck, and further for a
 * photo, whose circle a wide capital's right stem would touch. */
export const LETTER_STEP = { puck: -3, photo: -5 } as const;
