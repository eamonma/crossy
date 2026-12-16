// Where a moment's words fit (ENDGAME-SURFACE.md 2.5 and 2.8). Pure.
//
//   desktop   one caption has the whole caption room, set at the room's one type step: the
//             largest at which a headline's line fits the room, chosen from the room alone.
//   phone     a moment is one line in a strip under the board, never half the screen: the
//             largest of STRIP_SIZES at which its line fits the width; when none does, two lines
//             at the smallest. Never clipped, and the strip stays under STRIP_MOST.

/** The caption type's steps, largest first: fractions of its own size (endgame.css). */
export const CAPTION_STEPS = [1, 0.92, 0.84, 0.76, 0.68, 0.6] as const;
const SMALLEST = 0.6;

/** A headline's line at step 1, in CSS px: a phone's 20 px at 1.28, a desktop's (48rem and
 * up) 24 px at 1.25 (endgame.css `.ec-caption .pw-headline`). */
export const HEADLINE_LINE = { phone: 25.6, desktop: 30 } as const;

/** The one type step for a caption room `room` px tall: the largest at which a headline's line
 * fits, else the smallest. Chosen from the room alone, never from a caption. */
export function captionStep(room: number, desktop: boolean): number {
  const line = HEADLINE_LINE[desktop ? "desktop" : "phone"];
  return CAPTION_STEPS.find((s) => s * line <= room + 1e-9) ?? SMALLEST;
}

/** How many headline lines the room holds at its step: at least one. */
export function captionLines(room: number, desktop: boolean): number {
  const line = HEADLINE_LINE[desktop ? "desktop" : "phone"];
  return Math.max(1, Math.floor(room / (captionStep(room, desktop) * line)));
}

/** The strip's type sizes, in CSS px, largest first. */
export const STRIP_SIZES = [17, 16, 15] as const;
/** The tallest the strip may be, in CSS px. */
export const STRIP_MOST = 56;
/** The strip's line height, as a multiple of its size, and its padding above and below. */
export const STRIP_LEADING = 1.2;
export const STRIP_PAD = 6;

export interface StripFit {
  readonly size: number;
  readonly lines: 1 | 2;
}

/** The strip's size and lines for a line `widthAt(size)` px wide set on one line, in a strip
 * `width` px wide. */
export function stripFit(
  widthAt: (size: number) => number,
  width: number,
): StripFit {
  for (const size of STRIP_SIZES)
    if (widthAt(size) <= width + 0.5) return { size, lines: 1 };
  return { size: STRIP_SIZES[STRIP_SIZES.length - 1] as number, lines: 2 };
}

/** The strip's height for a fit, in CSS px. */
export const stripHeight = (size: number, lines: number): number =>
  Math.ceil(size * STRIP_LEADING * lines + 2 * STRIP_PAD);
