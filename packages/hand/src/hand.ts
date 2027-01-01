// What a hand is, its limits, and its bytes (../HAND.md, "The bytes").

export interface HandPoint {
  /** In squares from the top left corner of the letter's own square, y downward. */
  readonly x: number;
  readonly y: number;
  /** How wide the line is here, in squares. */
  readonly width: number;
  /** Seconds since the writing began. */
  readonly time: number;
}

/** One letter as somebody wrote it: lines, each of one point or more. */
export interface Hand {
  readonly lines: readonly (readonly HandPoint[])[];
}

/** Why something is not a hand. */
export type HandRefusal =
  "version" | "none" | "lines" | "points" | "short" | "over" | "long" | "text";

export type HandRead =
  { readonly hand: Hand } | { readonly refused: HandRefusal };

export const VERSION = 1;
export const MOST_LINES = 12;
export const MOST_POINTS = 64;
export const LONGEST_BYTES = 2 + MOST_LINES + 4 * MOST_POINTS;

/** How long it took to write. */
export const handSeconds = (hand: Hand): number =>
  hand.lines.at(-1)?.at(-1)?.time ?? 0;

/** The nearest whole number from 0 to `most`, a half going up. What is no number is 0. */
function whole(value: number, most: number): number {
  if (!(value > 0)) return 0;
  return value < most ? Math.floor(value + 0.5) : most;
}

/** Null for no lines, a line of no points, or more than there may be. */
export function handBytes({ lines }: Hand): Uint8Array | null {
  const points = lines.reduce((sum, line) => sum + line.length, 0);
  if (lines.length === 0 || lines.some((line) => line.length === 0))
    return null;
  if (lines.length > MOST_LINES || points > MOST_POINTS) return null;
  const bytes = [VERSION, lines.length];
  let before = 0;
  for (const line of lines) {
    bytes.push(line.length);
    for (const { x, y, width, time } of line) {
      const now = whole(time * 64, 2 ** 30);
      const bits =
        (whole((x + 0.5) * 1024, 2047) << 21) |
        (whole((y + 0.5) * 1024, 2047) << 10) |
        (whole(width * 128 - 1, 15) << 6) |
        whole(now - before, 63);
      before = now;
      bytes.push(bits >>> 24, (bits >>> 16) & 255, (bits >>> 8) & 255);
      bytes.push(bits & 255);
    }
  }
  return Uint8Array.from(bytes);
}

export function readHand(bytes: ArrayLike<number>): HandRead {
  let at = 0;
  const next = () => bytes[at++] ?? null;
  const version = next();
  if (version === null) return { refused: "short" };
  if (version !== VERSION) return { refused: "version" };
  const count = next();
  if (count === null) return { refused: "short" };
  if (count === 0) return { refused: "none" };
  if (count > MOST_LINES) return { refused: "lines" };

  const lines: HandPoint[][] = [];
  let left = MOST_POINTS;
  let ticks = 0;
  while (lines.length < count) {
    const many = next();
    if (many === null) return { refused: "short" };
    if (many === 0) return { refused: "none" };
    if (many > left) return { refused: "points" };
    if (at + 4 * many > bytes.length) return { refused: "short" };
    left -= many;
    const line: HandPoint[] = [];
    for (let k = 0; k < many; k++) {
      let bits = 0;
      for (let b = 0; b < 4; b++) bits = (bits << 8) | bytes[at++]!;
      ticks += bits & 63;
      line.push({
        x: (bits >>> 21) / 1024 - 0.5,
        y: ((bits >>> 10) & 2047) / 1024 - 0.5,
        width: (((bits >>> 6) & 15) + 1) / 128,
        time: ticks / 64,
      });
    }
    lines.push(line);
  }
  return at === bytes.length ? { hand: { lines } } : { refused: "over" };
}
