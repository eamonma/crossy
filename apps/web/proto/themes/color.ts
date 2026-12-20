// Colour math for the theme swatches prototype. Pure, no imports, so the browser page and the
// floor runner share one implementation. Contrast is WCAG 2.x, distance OKLab Euclidean, loudness
// OKLCH chroma, and a coat composites in sRGB rounding each channel: the same definitions as
// vectors/themes/README.md and src/themeVector.test.ts.

export type Rgb = [number, number, number];

export function rgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

const lin = (c: number): number => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

const delin = (v: number): number =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;

export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(lin) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(x: string, y: string): number {
  const [a, b] = [luminance(x), luminance(y)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function oklab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(lin) as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklch(hex: string): [number, number, number] {
  const [L, a, b] = oklab(hex);
  const C = Math.hypot(a, b);
  let H = (Math.atan2(b, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return [L, C, C < 1e-4 ? 0 : H];
}

export const chroma = (hex: string): number => oklch(hex)[1];

export function distance(x: string, y: string): number {
  const [p, q] = [oklab(x), oklab(y)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** `top` at `alpha` over `under`, composited in sRGB, each channel rounded. */
export function over(top: string, alpha: number, under: string): string {
  const [t, u] = [rgb(top), rgb(under)];
  return toHex(
    [0, 1, 2].map((i) =>
      Math.round(t[i]! * alpha + u[i]! * (1 - alpha)),
    ) as Rgb,
  );
}

function toHex(c: Rgb): string {
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function linearRgb(L: number, C: number, H: number): Rgb {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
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
  c.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** oklch to sRGB hex, chroma clamped (L and H held) until the colour fits sRGB. */
export function hexOf(L: number, C: number, H: number): string {
  let c = C;
  while (c > 0 && !inGamut(linearRgb(L, c, H))) c -= 0.0005;
  const lin3 = linearRgb(L, Math.max(c, 0), H);
  return toHex(
    lin3.map((v) =>
      Math.round(
        Math.min(1, Math.max(0, delin(Math.min(1, Math.max(0, v))))) * 255,
      ),
    ) as Rgb,
  );
}

/** Mix two colours in OKLab, `t` of the way from x to y. */
export function mixOklab(x: string, y: string, t: number): string {
  const [p, q] = [oklab(x), oklab(y)];
  const L = p[0] + (q[0] - p[0]) * t;
  const a = p[1] + (q[1] - p[1]) * t;
  const b = p[2] + (q[2] - p[2]) * t;
  const C = Math.hypot(a, b);
  const H = (Math.atan2(b, a) * 180) / Math.PI;
  return hexOf(L, C, H < 0 ? H + 360 : H);
}

/** A hex as an `oklch()` string, three decimals. */
export function oklchString(hex: string): string {
  const [L, C, H] = oklch(hex);
  const f = (n: number) => Number(n.toFixed(3)).toString();
  return `oklch(${f(L)} ${f(C)} ${C < 0.002 ? 0 : Math.round(H)})`;
}
