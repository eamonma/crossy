// The people's colours on the party TV. The TV paints the roster's night variants (ui/identityRoster.ts),
// and in a dark room from a sofa the darker of them (cobalt, plum, magenta, rust, slate) sink into
// the moonlit board: a wash of cobalt under a letter reads as navy. So the TV, and only the TV,
// lifts each slot to a floor of perceptual lightness (OKLCH L), keeping its hue and as much of
// its chroma as the screen can show. The lift is the roster's own colour, lighter: the same person
// on the phone and on the TV, and no two people closer than the roster's own closest pair
// (tvColor.test.ts).
//
// The cast key's resting names are the lit colour drawn toward the ground: quieter than lit, and
// never under RESTING_MIN_CONTRAST on it. Pure.
import { identityColor } from "../../ui/identityRoster";

/** tv.css `--tv-ground`, Observatory, as the channels every contrast here is measured on. tv.css
 * owns the paint; this is arithmetic, and tvColor.test.ts holds the two equal. */
const GROUND_RGB = [0x12, 0x11, 0x18] as const;
export const TV_GROUND = `#${GROUND_RGB.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
/** The lightest-but-one slots sit at about 0.72; the floor is just under them. */
export const LIGHTNESS_FLOOR = 0.7;
/** The weight of each person's wash on the TV board, over the moonlit cell. A phone's is 0.3
 * (mosaicReveal WASH_ALPHA); from a sofa that reads as grey with a cast, cobalt as dull blue, so the
 * TV's is stronger. Letters still stand at least 3.7:1 on every person's wash (tvWash.test.tsx). */
export const TV_WASH_ALPHA = 0.5;
/** A resting name's least contrast on the ground: WCAG AA for body text, read at 2.4 units. */
export const RESTING_MIN_CONTRAST = 4.5;
/** Where every resting name stands: just over that, the same quiet for everyone. */
const RESTING_CONTRAST = 4.6;

type Rgb = readonly [number, number, number];

function parse(hex: string): Rgb | null {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (m === null) return null;
  const n = parseInt(m[1] as string, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function format(rgb: Rgb): string {
  return `#${rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const toLinear = (c: number): number =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const toGamma = (c: number): number =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;

function linearToLab([r, g, b]: Rgb): { l: number; a: number; b: number } {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function labToLinear(L: number, a: number, b: number): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb: Rgb): boolean =>
  rgb.every((v) => v >= -1e-6 && v <= 1 + 1e-6);

/** A colour in OKLab. */
export function oklab(hex: string): { l: number; a: number; b: number } {
  const rgb = parse(hex) ?? [0, 0, 0];
  return linearToLab(rgb.map(toLinear) as unknown as Rgb);
}

/** A colour in OKLCH, hue in degrees. */
export function oklch(hex: string): { l: number; c: number; h: number } {
  const { l, a, b } = oklab(hex);
  return {
    l,
    c: Math.hypot(a, b),
    h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
  };
}

/** WCAG 2 contrast ratio between two colours. */
export function contrast(x: string, y: string): number {
  const lum = (hex: string): number => {
    const [r, g, b] = (parse(hex) ?? [0, 0, 0]).map(toLinear) as [
      number,
      number,
      number,
    ];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const a = lum(x);
  const b = lum(y);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** `hex` raised to the floor's lightness, its hue kept, its chroma cut only as far as the screen
 * needs. A colour at or over the floor is returned as it is. */
export function lifted(hex: string, floor: number = LIGHTNESS_FLOOR): string {
  if (parse(hex) === null) return hex;
  const { l, c, h } = oklch(hex);
  if (l >= floor) return hex;
  const rad = (h * Math.PI) / 180;
  const at = (chroma: number): Rgb =>
    labToLinear(floor, chroma * Math.cos(rad), chroma * Math.sin(rad));
  let chroma = c;
  if (!inGamut(at(c))) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 32; i += 1) {
      const mid = (lo + hi) / 2;
      if (inGamut(at(mid))) lo = mid;
      else hi = mid;
    }
    chroma = lo;
  }
  return format(at(chroma).map(toGamma) as unknown as Rgb);
}

/** A person's colour on the TV: the roster's night variant, lifted. A malformed wire colour is
 * painted as given, as identityColor paints it. */
export function tvColor(wireColor: string): string {
  return lifted(identityColor(wireColor, true));
}

/** A resting name in the cast key: the lit colour drawn toward the ground until it stands at
 * RESTING_CONTRAST, so every resting name is equally quiet. One already under it stays lit. */
export function restingName(color: string): string {
  const c = parse(color);
  const g = parse(TV_GROUND) as Rgb;
  if (c === null || contrast(color, TV_GROUND) <= RESTING_CONTRAST)
    return color;
  const mix = (keep: number): string =>
    format(
      c.map(
        (v, i) => v * keep + (g[i] as number) * (1 - keep),
      ) as unknown as Rgb,
    );
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    if (contrast(mix(mid), TV_GROUND) >= RESTING_CONTRAST) hi = mid;
    else lo = mid;
  }
  return mix(hi);
}
