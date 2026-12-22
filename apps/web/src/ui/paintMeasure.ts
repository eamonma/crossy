// Colour measuring for the paint tests (design/solve/SALIENCE.md, "How to measure"): colours composite
// in sRGB, as color-mix in srgb and opacity land, and a distance is OKLab times 100. Read by tests
// only.
import { contrastRatio } from "./checkVote/voteView";

export type RGB = readonly [number, number, number];

export const rgb = (hex: string): RGB => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`not a colour: ${hex}`);
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
};
const hexOf = (c: RGB): string =>
  `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
export const mix = (top: RGB, share: number, under: RGB): RGB =>
  [0, 1, 2].map(
    (i) => top[i]! * share + under[i]! * (1 - share),
  ) as unknown as RGB;
export const contrast = (a: RGB, b: RGB) => contrastRatio(hexOf(a), hexOf(b));

function oklab(c: RGB): RGB {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as unknown as RGB;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export const distance = (a: RGB, b: RGB): number => {
  const [x, y] = [oklab(a), oklab(b)];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
