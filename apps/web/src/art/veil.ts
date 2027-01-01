// How much of a picture is held back under the letters (PROTOCOL.md section 12, "A picture on the board").
// A picture may be as dark as the letters by day, or as bright as they are by night. The open squares get
// one veil of their own plain colour over it, only as strong as the letters need: none over a pale tint by
// day, and none anywhere on the black squares, which hold no letter. A number and a pencilled letter are
// fainter than ink by design, and would ask for so much that no picture was left. They stand on a rim of the
// square's own colour instead, as every letter does (styles.css, data-over-art), and keep there what they
// have on a plain square. Pure: colours in, a strength out.

export type Rgb = readonly [r: number, g: number, b: number];

/** The contrast a letter keeps over any picture (WCAG 1.4.3). */
const LETTER = 4.5;

const linear = (value: number): number => {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgb): number =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** `top` at a strength over `under`, as the browser lays one over the other. */
export const over = (top: Rgb, strength: number, under: Rgb): Rgb =>
  under.map((value, i) =>
    Math.round(top[i]! * strength + value * (1 - strength)),
  ) as unknown as Rgb;

/** Before a picture is measured, or where it cannot be: enough over any picture, by day and by night. */
export const FULL_VEIL = 0.76;
const STEP = 0.02;

/** The least veil of `square` under which a letter keeps its contrast on every one of these colours. */
export function veilFor(
  colours: readonly Rgb[],
  square: Rgb,
  letter: Rgb,
): number {
  for (let veil = 0; veil < 1; veil += STEP)
    if (
      colours.every(
        (under) => contrast(letter, over(square, veil, under)) >= LETTER,
      )
    )
      return Number(veil.toFixed(2));
  return 1;
}

/** The same for one colour, and quick: over a drawing it is asked for every point of every square. */
export function needOf(under: Rgb, square: Rgb, letter: Rgb): number {
  const holds = (veil: number): boolean =>
    contrast(letter, over(square, veil, under)) >= LETTER;
  if (holds(0)) return 0;
  let [low, high] = [0, 1];
  for (let step = 0; step < 7; step += 1) {
    const middle = (low + high) / 2;
    if (holds(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/** How much of the open squares a colour, with every rarer one, must cover to count. The stars of a night
 * sky are no reason to hide the sky: a letter that meets one has its rim. */
const RARE = 0.02;

/** Each colour once, near ones as one, so that a photograph is as quick as a flat tint. */
export function coloursOf(
  pixels: Uint8ClampedArray,
  wanted: (at: number) => boolean,
): readonly Rgb[] {
  const seen = new Map<number, { readonly colour: Rgb; times: number }>();
  let points = 0;
  for (let at = 0; at * 4 < pixels.length; at += 1) {
    if (!wanted(at)) continue;
    points += 1;
    const [r, g, b] = pixels.subarray(at * 4, at * 4 + 3) as unknown as Rgb;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const found = seen.get(key);
    if (found === undefined) seen.set(key, { colour: [r, g, b], times: 1 });
    else found.times += 1;
  }
  let covered = 0;
  return [...seen.values()]
    .sort((a, b) => a.times - b.times)
    .filter(({ times }) => (covered += times) > points * RARE)
    .map(({ colour }) => colour);
}
