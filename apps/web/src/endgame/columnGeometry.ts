// The column's one frame. Paper (the log of moments) and Story (one word) are the same column, so
// they read every place from here and nothing here knows which is open: opening a word changes
// what the column holds, never where anything stands.
//
//   0  tick   time column   |margin   content ...                      inset
//   ┌──────────────────────────────────────────────────────────────────┐
//   │ header: Paper's name, or Story's ‹ 6 Down › and its ×            │  header.height
//   │                          slot: Paper's caption, or Story's clue  │  slot (reserved)
//   │                 4:39     |  rows                                 │
//   ├─ (the line)     4:57     |  the row on the line                  │  line
//   │                 6:33     |  rows                                 │
//   │ (react) [ the capsule: Paper's transport, or Story's tape ]      │  foot
//   └──────────────────────────────────────────────────────────────────┘
//
// The times hang right-aligned in the margin, as on iOS Paper; the line is a short ink tick out
// of the column's edge, clear of them.

export interface ColumnGeometry {
  /** The column's width, whole. */
  readonly width: number;
  readonly header: { readonly height: number; readonly baseline: number };
  readonly tick: { readonly x: number; readonly width: number };
  /** The time column: times are set right-aligned against `right`. */
  readonly time: { readonly left: number; readonly right: number };
  /** The margin rule's x. */
  readonly margin: number;
  /** Where a row's content, the slot and the header's name start. */
  readonly content: number;
  /** The trailing inset. */
  readonly inset: number;
  /** A row's height: Paper's word rows and Story's goes alike. */
  readonly pitch: number;
  /** The room the slot keeps above the line, from the header's foot. */
  readonly slot: number;
  /** The line's y, from the column's top. */
  readonly line: number;
  /** Paper's caption room, in the page's coordinates (from the header's foot): fixed for a size,
   * clear of the row on the line. Two at a time it is two fixed halves (collision.ts `slot`), so
   * a second caption pushes nothing: not the board, not the column, not the first. */
  readonly caption: { readonly top: number; readonly height: number };
  /** The foot's height: the react circle and the capsule, with their air. */
  readonly foot: number;
}

const DESKTOP = {
  header: 40,
  tick: 10,
  timeLeft: 20,
  timeWidth: 56,
  gap: 12,
  margin: 14,
  inset: 24,
  pitch: 52,
  slot: 176,
  foot: 76,
} as const;

const PHONE = {
  header: 36,
  tick: 8,
  timeLeft: 16,
  timeWidth: 52,
  gap: 10,
  margin: 12,
  inset: 16,
  pitch: 48,
  slot: 104,
  foot: 68,
} as const;

/** The caption room's top, under the header's foot. */
const CAPTION_TOP = 14;
/** The least caption room: two halves of a line each, and the gap. */
const CAPTION_FLOOR = 50;

export function columnGeometry(
  size: { readonly width: number; readonly height: number },
  phone: boolean,
): ColumnGeometry {
  const n = phone ? PHONE : DESKTOP;
  const timeRight = n.timeLeft + n.timeWidth;
  const margin = timeRight + n.gap;
  const page = Math.round(size.height) - n.header - n.foot;
  const lowest = Math.max(n.slot, page - 2 * n.pitch);
  const line =
    n.header + Math.min(lowest, Math.max(n.slot, Math.round(page * 0.5)));
  // The caption room ends clear of the row on the line, as iOS's does (0.62 of a row above it).
  const captionHeight = Math.max(
    CAPTION_FLOOR,
    line - n.header - CAPTION_TOP - Math.round(n.pitch * 0.62),
  );
  return {
    width: Math.round(size.width),
    header: { height: n.header, baseline: Math.round(n.header / 2 + 4) },
    tick: { x: 0, width: n.tick },
    time: { left: n.timeLeft, right: timeRight },
    margin,
    content: margin + n.margin,
    inset: n.inset,
    pitch: n.pitch,
    slot: n.slot,
    line,
    caption: { top: CAPTION_TOP, height: captionHeight },
    foot: n.foot,
  };
}
