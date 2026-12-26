// How the board paints a call to the room and its duck (design/solve/FLARE.md F8, F9). The values
// are pinned by flareMarks.test.ts against every palette, mode and roster slot: a letter keeps
// 4.5:1 on the wash, on the solid square and on every ground the duck dims.

/** The called word's wash: the caller's roster colour at this share over the square (F8). */
export const FLARE_WASH = { light: 0.24, dark: 0.34 } as const;

/** How far the duck takes a ground toward the room's background (F9). */
export const DUCK_VEIL = 0.55;

/** The two inks a solid square may carry, as the board's own tokens. */
export const FLARE_INK = {
  light: "var(--presence-avatar-fg)",
  dark: "var(--cell-block)",
} as const;

/** The luminance of each ink, roughly, on each board: enough to choose between them. */
const INK_LUMINANCE = {
  light: { light: 1, dark: 0.015 },
  dark: { light: 0.74, dark: 0.002 },
} as const;
/** The floor the choice aims past, with room for the tokens' own drift from the rough values. */
const SOLID_AIM = 5.2;
const DEEPEN_STEP = 0.02;
const DEEPEN_MAX = 0.4;

function linear(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of an opaque `#rrggbb`; 0 for anything else. */
function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (m === null) return 0;
  const n = parseInt(m[1]!, 16);
  return (
    0.2126 * linear((n >> 16) & 0xff) +
    0.7152 * linear((n >> 8) & 0xff) +
    0.0722 * linear(n & 0xff)
  );
}

function ratio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** `slot` deepened by `share` toward the ink, its luminance, taking the ink as black. */
function deepened(slot: string, share: number): number {
  return luminance(slot) * (1 - share) ** 2.2;
}

/**
 * How far the called square's solid colour deepens toward the board's ink (F8): not at all for
 * most roster colours, and just enough for the mid-tones (violet, teal, pink and green on the light
 * board, blue and red by a hair) where neither ink would reach 4.5:1 on the colour as it is. The square still reads as
 * the caller's colour, a shade deeper.
 */
export function solidDeepen(slot: string, isDark: boolean): number {
  const inks = INK_LUMINANCE[isDark ? "dark" : "light"];
  for (let step = 0; step * DEEPEN_STEP <= DEEPEN_MAX; step += 1) {
    const share = step * DEEPEN_STEP;
    const l = deepened(slot, share);
    if (Math.max(ratio(l, inks.light), ratio(l, inks.dark)) >= SOLID_AIM)
      return Math.round(share * 100) / 100;
  }
  return DEEPEN_MAX;
}

/** Which ink reads on the called square's solid colour (F8): the one with more contrast. */
export function flareInk(
  slot: string,
  isDark: boolean,
): keyof typeof FLARE_INK {
  const inks = INK_LUMINANCE[isDark ? "dark" : "light"];
  const l = deepened(slot, solidDeepen(slot, isDark));
  return ratio(l, inks.light) >= ratio(l, inks.dark) ? "light" : "dark";
}

/** The called square's solid colour (F8): the caller's, deepened only where an ink needs it. */
export function solidFill(slot: string, isDark: boolean): string {
  const deepen = Math.round(solidDeepen(slot, isDark) * 100);
  return deepen === 0
    ? slot
    : `color-mix(in srgb, ${slot} ${100 - deepen}%, var(--cell-block))`;
}

/** The called word's wash over a square (F8). */
export function washFill(slot: string, isDark: boolean): string {
  const share = Math.round(FLARE_WASH[isDark ? "dark" : "light"] * 100);
  return `color-mix(in srgb, ${slot} ${share}%, var(--cell-default))`;
}

/** A ground the duck has taken back toward the room (F9). */
export function duckedFill(ground: string): string {
  return `color-mix(in srgb, var(--color-background) ${Math.round(DUCK_VEIL * 100)}%, ${ground})`;
}
