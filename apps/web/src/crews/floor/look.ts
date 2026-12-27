// What the floor is made of. The ground, the squares and the people are the app's own tokens (floor.css), so
// every palette's floor is that palette's and changes with it. The clay and its glaze are one white thing under
// whatever light there is, the same in all of them. And the pictures drawn on a 2D canvas: the top of the
// crew's table, and the words pressed into the back of a slab.
import type { Rgb } from "./bake";
import { NO_SLOT } from "./bake";
import { IDENTITY_ROSTER } from "../../ui/identityRoster";

export interface Look {
  readonly dark: boolean;
  readonly ground: Rgb;
  readonly far: Rgb;
  readonly paper: Rgb;
  readonly block: Rgb;
  readonly clay: Rgb;
  readonly deep: Rgb;
  readonly ring: Rgb;
  readonly shade: Rgb;
  /** Each roster slot on this ground, and last the colour of somebody nobody remembers. */
  readonly people: readonly Rgb[];
  /** The face names are set in. */
  readonly serif: string;
}

const NAMES = [
  "ground",
  "far",
  "paper",
  "block",
  "clay",
  "deep",
  "ring",
  "shade",
  "nobody",
] as const;

const hex = (h: string): Rgb => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const css = (c: Rgb, alpha = 1): string =>
  `rgb(${c.map((v) => Math.round(v * 255)).join(" ")} / ${alpha})`;

/** The light on the lower edge of a cut. */
const GLINT: Rgb = [1, 1, 1];

function square(size: number): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return canvas.getContext("2d", { willReadFrequently: size === 1 })!;
}

/** Read the colours as this page paints them now, whatever way the tokens are written. */
export function readLook(host: HTMLElement, dark: boolean): Look {
  const probe = document.createElement("i");
  host.append(probe);
  const pixel = square(1);
  const read = (name: string): Rgb => {
    probe.style.color = `var(--floor-${name})`;
    pixel.fillStyle = getComputedStyle(probe).color;
    pixel.fillRect(0, 0, 1, 1);
    const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data;
    return [r! / 255, g! / 255, b! / 255];
  };
  const read_ = Object.fromEntries(
    NAMES.map((name) => [name, read(name)]),
  ) as Record<(typeof NAMES)[number], Rgb>;
  const serif = getComputedStyle(host).getPropertyValue("--font-display");
  probe.remove();
  const { nobody, ...colours } = read_;
  const people = IDENTITY_ROSTER.map((slot) =>
    hex(dark ? slot.dark : slot.light),
  );
  people[NO_SLOT] = nobody;
  return { dark, ...colours, people, serif };
}

/** The clay under a light: by day in the sun, and by night in the crystal's. Not from the page's tokens. */
export interface Clay {
  readonly glaze: Rgb;
  /** A blank slab's top, and a black square in it. */
  readonly paper: Rgb;
  readonly block: Rgb;
  /** Clay with no glaze on it: a slab's sides and its back. */
  readonly bare: Rgb;
  /** The bell, and today's stop on the table. */
  readonly brass: Rgb;
  /** What is cut into the clay: the seam round the table's top, the arrow on its rim, the mark on the bell's foot. */
  readonly cuts: {
    readonly seam: Rgb;
    readonly arrow: Rgb;
    readonly mark: Rgb;
  };
  /** The ground, in the middle and far off. */
  readonly ground: readonly [Rgb, Rgb];
}
export const clayOf = ({ dark, paper, block, ground, far }: Look): Clay =>
  dark
    ? {
        glaze: [0.82, 0.85, 0.93],
        paper: [0.36, 0.39, 0.47],
        block: [0.035, 0.035, 0.05],
        bare: [0.5, 0.53, 0.62],
        brass: [0.86, 0.74, 0.52],
        cuts: {
          seam: [0.471, 0.502, 0.596],
          arrow: [0.455, 0.486, 0.588],
          mark: [0.18, 0.2, 0.275],
        },
        // By lamplight the ground is what the lamp finds there, and not the dark itself.
        ground: [
          [0.25, 0.26, 0.31],
          [0.2, 0.21, 0.26],
        ],
      }
    : {
        glaze: [0.985, 0.98, 0.965],
        paper,
        block,
        bare: [0.84, 0.815, 0.76],
        brass: [0.84, 0.7, 0.45],
        cuts: {
          seam: [0.69, 0.659, 0.588],
          arrow: [0.62, 0.573, 0.471],
          mark: [0.376, 0.337, 0.259],
        },
        ground: [ground, far],
      };

// The table

/** A chair at the table on the floor. */
export interface FloorChair {
  readonly slot: number;
  /** Radians round from the table's right, the way the floor's own `x` and `y` go. */
  readonly turn: number;
  /** Pulled up, or standing back from it. */
  readonly up: boolean;
  /** Asked and not in the crew: seen through. */
  readonly asked: boolean;
}

const TOP = 512;

/** On the table's top, in its radii: where the seat's ring ends and the rim that turns begins. */
export const COLLAR = 0.565;
/** The place for a thumb: how far out its middle is, toward the reader until it is turned, and its radius. */
export const DIMPLE = { at: 0.725, r: 0.148 } as const;

/**
 * Its top. In the middle is the seat the crystal stands in, glazed with the crew's own colours, each from the
 * side its person sits on: the crystal is clear, so this is what is seen in it while it is in its place. On the
 * rim, beside the dimple, the way back is cut: an arrow that goes round with it. The shader does the rest.
 */
export function drawTop(
  look: Look,
  chairs: readonly FloorChair[],
): HTMLCanvasElement {
  const g = square(TOP);
  const mid = TOP / 2;
  const disc = (r: number, colour: string | CanvasGradient): void => {
    g.beginPath();
    g.arc(mid, mid, r * mid, 0, 7);
    g.fillStyle = colour;
    g.fill();
  };
  const { glaze, cuts } = clayOf(look);
  disc(0.99, css(glaze));

  disc(0.535, css(cuts.seam));

  disc(0.512, css(glaze));
  g.save();
  g.beginPath();
  g.arc(mid, mid, 0.512 * mid, 0, 7);
  g.clip();
  const sit = chairs.filter((chair) => !chair.asked);
  // Each colour runs in from its own side and into the next, as they do on a board.
  const wide = mid * mix1(0.55, 0.3, Math.min(1, (sit.length - 1) / 7));
  for (const { slot, turn } of sit) {
    const [x, y] = [
      mid + Math.cos(turn) * mid * 0.36,
      mid + Math.sin(turn) * mid * 0.36,
    ];
    const colour = look.people[slot] ?? look.people[NO_SLOT]!;
    const run = g.createRadialGradient(x, y, 0, x, y, wide);
    run.addColorStop(0, css(colour));
    run.addColorStop(0.45, css(colour, 0.92));
    run.addColorStop(1, css(colour, 0));
    g.fillStyle = run;
    g.fillRect(0, 0, TOP, TOP);
  }
  g.restore();
  // The glaze pools darker in a cut, and its lower edge catches the light.
  const r = DIMPLE.at * mid;
  const [from, to] = [0.37, 0.98].map((a) => Math.PI / 2 - a) as [
    number,
    number,
  ];
  const arrow = (by: number, colour: string): void => {
    g.save();
    g.translate(by, by);
    g.strokeStyle = colour;
    g.lineWidth = mid * 0.026;
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    g.arc(mid, mid, r, from, to, true);
    g.stroke();
    const [x, y] = [mid + Math.cos(to) * r, mid + Math.sin(to) * r];
    // Back along the way it came, to either side.
    const way = to + Math.PI / 2;
    g.beginPath();
    for (const side of [-0.62, 0.62]) {
      g.moveTo(x, y);
      g.lineTo(
        x + Math.cos(way + side) * mid * 0.085,
        y + Math.sin(way + side) * mid * 0.085,
      );
    }
    g.stroke();
    g.restore();
  };
  arrow(mid * 0.008, css(GLINT, 0.85));
  arrow(0, css(cuts.arrow));
  return g.canvas;
}
/** The mark on the bell's foot: a small loudspeaker cut into it, with a stroke through that while there is no sound. */
export function drawBellMark(look: Look, sounds: boolean): HTMLCanvasElement {
  const g = square(PICTURE);
  const s = PICTURE / 19;
  const cut = (
    by: number,
    colour: string,
    wide: number,
    lines: string,
  ): void => {
    g.setTransform(s, 0, 0, s, PICTURE / 2 + by, PICTURE * 0.5 + by);
    g.lineCap = g.lineJoin = "round";
    g.strokeStyle = g.fillStyle = colour;
    g.lineWidth = wide;
    g.stroke(new Path2D(lines));
  };
  const horn = "M-6.6 -2H-4.3L-0.8 -5V5L-4.3 2H-6.6Z";
  const waves = "M2.2 -2.6A3.6 3.6 0 0 1 2.2 2.6M4.5 -4.9A7 7 0 0 1 4.5 4.9";

  const ink = css(clayOf(look).cuts.mark);
  for (const [by, colour] of [
    [3, css(GLINT, 0.9)],
    [0, ink],
  ] as const) {
    cut(by, colour, 1.5, horn);
    g.fill(new Path2D(horn));
    if (sounds) cut(by, colour, 1.6, waves);
  }
  if (!sounds) {
    // The stroke has a clear edge, or it would be lost in the mark.
    cut(0, css(clayOf(look).glaze), 4.6, "M-7 -6L6 6");
    cut(0, ink, 1.8, "M-7 -6L6 6");
  }

  return g.canvas;
}
const PICTURE = 256;
const mix1 = (a: number, b: number, t: number): number => a + (b - a) * t;

// An underside

/** What is pressed into the underside of a slab. */
export interface Pressed {
  readonly date: string;
  readonly names: readonly string[];
  readonly foot: string;
}

export const UNDERSIDE = 512;

/** The date and who was there, pressed into the clay while it was soft. */
export function drawUnderside(look: Look, { date, names, foot }: Pressed) {
  const g = square(UNDERSIDE);
  g.textAlign = "center";
  const deep = css(mix(look.deep, look.block, 0.45));
  const light = css(mix(look.clay, [1, 1, 1], look.dark ? 0.14 : 0.6));
  const press = (text: string, y: number, size: number): void => {
    let px = size;
    do {
      g.font = `500 ${px}px ${look.serif}`;
      px -= 2;
    } while (g.measureText(text).width > 400 && px > 16);
    g.fillStyle = light;
    g.fillText(text, UNDERSIDE / 2 + 1.5, y + 2);
    g.fillStyle = deep;
    g.fillText(text, UNDERSIDE / 2, y);
  };
  press(date, 98, 36);
  const size = Math.min(70, 270 / Math.max(1, names.length));
  const top = 262 - ((names.length - 1) * size * 1.05) / 2;
  names.forEach((name, i) =>
    press(name, top + i * size * 1.05 + size * 0.28, size),
  );
  press(foot, 440, 34);
  return g.canvas;
}
