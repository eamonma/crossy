// What the floor is made of, from the app's own tokens (floor.css), so every theme's floor is that theme's
// and changes with it. And the pictures drawn on a 2D canvas: the crew's table and chairs, and the words
// pressed into an underside.
import type { Mask } from "@crossy/protocol";
import type { Rgb } from "./bake";
import { NO_SLOT } from "./bake";
import { PER_TURN } from "./table";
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
  /** The table's top, its edge, and what is under it. */
  readonly top: Rgb;
  readonly edge: Rgb;
  readonly under: Rgb;
  readonly notch: Rgb;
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
  "top",
  "edge",
  "under",
  "notch",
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
const css = (c: Rgb): string =>
  `rgb(${c.map((v) => Math.round(v * 255)).join(" ")})`;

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

// The table

/** A chair's width, in places. */
export const CHAIR = 0.25;
/** The chairs of the crew's table (CrewTable.tsx, `ShellChair`), in a drawing 72 across. */
const SHELL =
  "M5 38C4 16 15 5 36 5s32 11 31 33c-.4 9-2 17-6 23-2 3-5 5-9 5.6-3 .4-6 .4-16 .4s-13 0-16-.4c-4-.6-7-2.6-9-5.6-4-6-5.6-14-6-23z";
const SEAT = "M13 36a23 23 0 0 1 46 0v25q0 6-6 6H19q-6 0-6-6z";

/** A chair at the table on the floor. */
export interface FloorChair {
  readonly slot: number;
  /** Radians round from the table's right, the way the floor's own `x` and `y` go. */
  readonly turn: number;
  /** Pulled up, or standing back from it. */
  readonly up: boolean;
  /** Asked and not in the crew: an outline. */
  readonly asked: boolean;
}

export const PICTURE = 256;

export function drawChair(look: Look, { slot, asked }: FloorChair) {
  const g = square(PICTURE);
  const s = PICTURE / 76;
  g.setTransform(s, 0, 0, s, 2 * s, 2 * s);
  const colour = look.people[slot] ?? look.people[NO_SLOT]!;
  if (asked) {
    g.strokeStyle = css(colour);
    g.lineWidth = 3;
    g.setLineDash([6, 5]);
    g.stroke(new Path2D(SHELL));
    return g.canvas;
  }
  g.fillStyle = css(colour);
  g.fill(new Path2D(SHELL));
  g.fillStyle = css(mix(colour, look.dark ? [0, 0, 0] : look.top, 0.3));
  g.fill(new Path2D(SEAT));
  return g.canvas;
}

/** The top, with the puzzle that is on lying on it. */
export function drawTop(look: Look, mask: Mask | null) {
  const g = square(PICTURE);
  const mid = PICTURE / 2;
  const disc = (r: number, colour: Rgb): void => {
    g.beginPath();
    g.arc(mid, mid, r, 0, 7);
    g.fillStyle = css(colour);
    g.fill();
  };
  disc(mid - 2, look.edge);
  disc(mid - 7, look.top);
  // Twelve notches, a puzzle to each, so that a turn is seen and can be counted.
  g.fillStyle = css(look.notch);
  for (let k = 0; k < PER_TURN; k += 1) {
    const a = (k / PER_TURN) * Math.PI * 2 - Math.PI / 2;
    const [x, y] = [mid + Math.cos(a) * 103, mid + Math.sin(a) * 103];
    g.beginPath();
    g.arc(x, y, k === 0 ? 8.5 : 4, 0, 7);
    g.fill();
  }
  if (mask !== null) {
    const side = Math.max(mask.length, mask[0]!.length);
    const s = 116 / side;
    const [left, top] = [
      mid - (mask[0]!.length * s) / 2,
      mid - (mask.length * s) / 2,
    ];
    g.fillStyle = css(look.edge);
    g.fillRect(left - 2, top - 2, mask[0]!.length * s + 4, mask.length * s + 4);
    g.fillStyle = css(look.paper);
    g.fillRect(left, top, mask[0]!.length * s, mask.length * s);
    g.fillStyle = css(look.block);
    mask.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c === "#") g.fillRect(left + x * s, top + y * s, s, s);
      }),
    );
  }
  return g.canvas;
}

export function drawUnderTop(look: Look) {
  const g = square(PICTURE);
  g.beginPath();
  g.arc(PICTURE / 2, PICTURE / 2, PICTURE / 2 - 2, 0, 7);
  g.fillStyle = css(look.under);
  g.fill();
  return g.canvas;
}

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
