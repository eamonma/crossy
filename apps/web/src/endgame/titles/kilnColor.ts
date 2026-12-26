// The kiln's colours (design/post-game/ENDGAME.md 5.9, rulings 56 and 57). Pure: every colour the
// canvas glazes with is a person's identity colour resolved to sRGB, and these rules turn it into
// the glaze the porcelain wears.
//
//   the deep glaze   a figure's shading runs toward a darker glaze of its own hue, not toward
//                    black (Fable's post.deep: OKLCH lightness halved, hue turned 12 degrees
//                    warmer, chroma drawn in until it fits sRGB), so a round figure half in
//                    shade never reads as mud
//   the amber guard  the gold player's colour fires deeper, toward umber, so a glaze never reads as the house gold,
//                    which is only ever the cell Crosstopher watches
//   the thin glaze   the board's own wave glaze: a person's colour thinned over the bone body,
//                    so a title's full glaze still stands out at rest
export type Rgb = readonly [number, number, number];

/* eslint-disable shadcn/no-raw-colors -- the porcelain's own materials and the identity palette's
   gold: rendered brand values (docs/design/brand.md), not UI tokens. */

/** Crosstopher's ink, the blocks' glaze. */
export const INK = "#17161a";
/** The brand's bone, the body a thin glaze shows through. */
export const BONE = "#edeae2";
/** What the gold player's colour fires toward. */
export const UMBER = "#5a2e0e";
/** The satin's light: the warm body showing through where the glaze breaks thin. */
export const SATIN: Rgb = [1, 0.975, 0.94];

/** The identity palette's gold, light and dark (ui/identityRoster.ts). */
const GOLD = ["#c29c0c", "#e9b12c"];
/* eslint-enable shadcn/no-raw-colors */
const AMBER_KEEP = 0.68;
const THIN_KEEP = 0.6;

/** `#rrggbb` or the `rgb()`/`rgba()` a computed style gives, as 0 to 1; null for anything else. */
export function parseRgb(css: string): Rgb | null {
  const s = css.trim().toLowerCase();
  const hex = /^#([0-9a-f]{6})$/.exec(s);
  if (hex !== null) {
    const h = hex[1]!;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [
      number,
      number,
      number,
    ];
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(s);
  if (fn === null) return null;
  return [Number(fn[1]) / 255, Number(fn[2]) / 255, Number(fn[3]) / 255];
}

const byte = (x: number): string =>
  Math.round(Math.min(1, Math.max(0, x)) * 255)
    .toString(16)
    .padStart(2, "0");

export const hexOf = (c: Rgb): string =>
  `#${byte(c[0])}${byte(c[1])}${byte(c[2])}`;

const toLinear = (x: number): number =>
  x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
const toGamma = (x: number): number =>
  x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;

function toOklab(c: Rgb): Rgb {
  const [r, g, b] = c.map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab to linear sRGB, unclamped. */
function fromOklab([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (c: Rgb): boolean =>
  Math.min(...c) >= -1e-4 && Math.max(...c) <= 1 + 1e-4;

/** OKLCH to sRGB, chroma drawn in until it fits, as a browser maps a colour out of gamut. */
function fromOklch(L: number, C: number, H: number): Rgb {
  let lin = fromOklab([L, C * Math.cos(H), C * Math.sin(H)]);
  for (let i = 0; i < 60 && !inGamut(lin); i++) {
    C *= 0.96;
    lin = fromOklab([L, C * Math.cos(H), C * Math.sin(H)]);
  }
  return lin.map((x) => toGamma(Math.min(1, Math.max(0, x)))) as unknown as Rgb;
}

function toOklch(c: Rgb): { L: number; C: number; H: number } {
  const [L, a, b] = toOklab(c);
  return { L, C: Math.hypot(a, b), H: Math.atan2(b, a) };
}

/** The deep glaze of a colour: CSS's oklch(from C calc(l * 0.5) c calc(h - 12)). */
export function deepOf(c: Rgb): Rgb {
  const { L, C, H } = toOklch(c);
  return fromOklch(L * 0.5, C, H - (12 * Math.PI) / 180);
}

/** CSS's color-mix(in oklch, a w, b), the hue the shorter way round. */
export function mixOklch(a: Rgb, b: Rgb, w: number): Rgb {
  const p = toOklch(a);
  const q = toOklch(b);
  // A grey has no hue: it takes the other's, as CSS's missing hue does.
  const grey = 2e-4;
  let ha = p.C < grey ? q.H : p.H;
  const hb = q.C < grey ? ha : q.H;
  if (p.C < grey && q.C < grey) ha = 0;
  let dh = hb - ha;
  if (dh > Math.PI) dh -= 2 * Math.PI;
  if (dh < -Math.PI) dh += 2 * Math.PI;
  return fromOklch(
    p.L * w + q.L * (1 - w),
    p.C * w + q.C * (1 - w),
    ha + dh * (1 - w),
  );
}

/** The gold player's colour fired toward umber; every other colour as it is. */
export function guardOf(c: Rgb): Rgb {
  return GOLD.includes(hexOf(c)) ? mixOklch(c, UMBER_RGB, AMBER_KEEP) : c;
}

/** The board's wave glaze: the colour thinned over the bone body. */
export function thinOf(c: Rgb): Rgb {
  return mixOklch(c, BONE_RGB, THIN_KEEP);
}

const UMBER_RGB = parseRgb(UMBER)!;
const BONE_RGB = parseRgb(BONE)!;
