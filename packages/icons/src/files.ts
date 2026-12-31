// The phones' copies of the shapes in squares.ts: an SF Symbol for the iPhone, so the system weighs,
// tints and scales a drawing as it does its own, and a vector drawable for Android. Only the
// drawings a phone shows are written for it.
import { SQUARES, type SquareName } from "./squares";

export const IOS_DIR = "apps/ios/Sources/CrossyUI/Resources/Squares.xcassets";
export const ANDROID_DIR = "apps/android/app/src/main/res/drawable";

const IOS: readonly SquareName[] = ["new", "puzzles", "rooms", "studio"];
const ANDROID: readonly SquareName[] = ["puzzles", "rooms"];

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const info = { author: "xcode", version: 1 };

/** Apple's symbol template draws at 100 points, in the three sizes the system asks for, each on its own
 * baseline with a capital 70.459 high over it. `unit` is one of the drawing's sixteenths, set so the board
 * on Puzzles is as large as the system's own `square` in that size; `half` is half the width a line of
 * text gives it, the system's `square` again. */
const SIZES = [
  { size: "S", baseline: 696, unit: 5.35, half: 45.75 },
  { size: "M", baseline: 1126, unit: 6.8, half: 57.5 },
  { size: "L", baseline: 1556, unit: 8.75, half: 73.75 },
];
const CAPITAL = 70.459;
const CENTER = 1450;

function symbol(name: SquareName): string {
  const n = (value: number): number => Number(value.toFixed(3));
  const guide = (
    id: string,
    [x1, x2]: [number, number],
    [y1, y2]: [number, number],
  ) =>
    `<line id="${id}" style="fill:none;stroke:#27AAE1;stroke-width:0.5" x1="${x1}" x2="${x2}" y1="${n(y1)}" y2="${n(y2)}"/>`;
  const guides = SIZES.flatMap(({ size, baseline, half }) => {
    const wide: [number, number] = [263, 3036];
    const capline = baseline - CAPITAL;
    const tall: [number, number] = [capline - 25, baseline + 25];
    const [left, right] = [CENTER - half, CENTER + half];
    return [
      guide(`Baseline-${size}`, wide, [baseline, baseline]),
      guide(`Capline-${size}`, wide, [capline, capline]),
      guide(`left-margin-Regular-${size}`, [left, left], tall),
      guide(`right-margin-Regular-${size}`, [right, right], tall),
    ];
  });
  const drawings = SIZES.map(({ size, baseline, unit }) => {
    const x = n(CENTER - 8 * unit);
    const y = n(baseline - CAPITAL / 2 - 8 * unit);
    return `<g id="Regular-${size}" transform="matrix(${unit} 0 0 ${unit} ${x} ${y})">
<path class="monochrome-0 multicolor-0:tintColor hierarchical-0:primary" d="${SQUARES[name]}"/>
</g>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Written by packages/icons (pnpm icons:gen). Change the shape there. -->
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="3300" height="2200">
<g id="Notes">
<rect id="artboard" style="fill:white;opacity:1" width="3300" height="2200" x="0" y="0"/>
<text id="template-version" style="stroke:none;fill:black;font-size:13" transform="matrix(1 0 0 1 263 1933)">Template v.3.0</text>
</g>
<g id="Guides">
${guides.join("\n")}
</g>
<g id="Symbols">
${drawings.join("\n")}
</g>
</svg>
`;
}

const drawable = (name: SquareName): string =>
  `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by packages/icons (pnpm icons:gen). Change the shape there. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="16"
    android:viewportHeight="16">
    <path
        android:fillColor="#FF000000"
        android:pathData="${SQUARES[name]}" />
</vector>
`;

/** Every file the phones hold, by its path from the root of the repo. */
export function files(): ReadonlyMap<string, string> {
  const out = new Map([[`${IOS_DIR}/Contents.json`, json({ info })]]);
  for (const name of IOS) {
    const file = `squares.${name}`;
    const dir = `${IOS_DIR}/${file}.symbolset`;
    out.set(`${dir}/${file}.svg`, symbol(name));
    out.set(
      `${dir}/Contents.json`,
      json({
        info,
        symbols: [{ filename: `${file}.svg`, idiom: "universal" }],
      }),
    );
  }
  for (const name of ANDROID)
    out.set(`${ANDROID_DIR}/squares_${name}.xml`, drawable(name));
  return out;
}
