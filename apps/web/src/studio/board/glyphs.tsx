// The Studio's corner glyphs (design/studio/GRID.md section 7): what may stand in each corner of a
// square here, what outranks what, and how each is drawn, in the square's own 36 units. The rule
// that settles them is the shared one.
import type { GlyphDef } from "../../grid/corners";
import { PLACE } from "../../grid/corners";

export type StudioGlyph =
  | "number"
  | "error"
  | "wrong"
  | "unfinished"
  | "warning"
  | "count"
  | "note"
  | "lock";

/** At this many letters or fewer, a count is a warning. */
const FEW = 3;
const isFew = (text: string | undefined) => Number(text) <= FEW;
const COUNT = { x: 33.5, y: 9.5, size: 8.5 } as const;

const cross = (x: number, y: number, paint: string) => (
  <path
    d={`M${x + 26} ${y + 4}l6 6m0-6l-6 6`}
    fill="none"
    stroke={paint}
    strokeWidth={1.8}
    strokeLinecap="round"
  />
);

export const studioGlyphs: Readonly<
  Record<StudioGlyph, GlyphDef<StudioGlyph>>
> = {
  number: {
    corner: "number",
    rank: 1,
    draw: (x, y, { text }) => (
      <text
        x={x + PLACE.number.x}
        y={y + PLACE.number.y}
        fontSize={PLACE.number.size}
        fontWeight={PLACE.number.weight}
        fill="var(--clue-number)"
      >
        {text}
      </text>
    ),
  },
  error: {
    corner: "signal",
    rank: 5,
    draw: (x, y) => cross(x, y, "var(--error-ink)"),
  },
  /** An error in Review. Its colour reads on the cursor too, which has no error ground under it. */
  wrong: {
    corner: "signal",
    rank: 4,
    draw: (x, y) => cross(x, y, "var(--color-danger-border)"),
  },
  /** The ring the clue list has beside an entry with no clue. */
  unfinished: {
    corner: "signal",
    rank: 3,
    draw: (x, y) => (
      <circle
        cx={x + 30}
        cy={y + 6.5}
        r={2.6}
        fill="none"
        stroke="var(--letter)"
        strokeWidth={1}
      />
    ),
  },
  warning: {
    corner: "signal",
    rank: 2,
    draw: (x, y) => (
      <circle cx={x + 30} cy={y + 6.5} r={2.8} fill="var(--warning)" />
    ),
  },
  count: {
    corner: "signal",
    rank: 1,
    type: COUNT.size,
    fallback: ({ text }) => (isFew(text) ? "warning" : undefined),
    draw: (x, y, { text }) => (
      <text
        x={x + COUNT.x}
        y={y + COUNT.y}
        fontSize={COUNT.size}
        fontWeight={isFew(text) ? 700 : 500}
        textAnchor="end"
        fill={isFew(text) ? "var(--warning-ink)" : "var(--clue-number)"}
      >
        {text}
      </text>
    ),
  },
  /** The notch a spreadsheet marks a comment with, in the very corner. */
  note: {
    corner: "tip",
    rank: 1,
    draw: (x, y) => (
      <path d={`M${x + 30} ${y}H${x + 36}V${y + 6}Z`} fill="var(--note)" />
    ),
  },
  lock: {
    corner: "hand",
    rank: 1,
    draw: (x, y) => (
      <path
        d={`M${x + 3} ${y + 27}V${y + 33}H${x + 9}`}
        fill="none"
        stroke="var(--lock)"
        strokeWidth={1.8}
        strokeLinecap="square"
      />
    ),
  },
};
