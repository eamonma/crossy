// A letter can be read, by day and by night, whatever color somebody gave it for one of the two.

/** For each light. Null is the ink each app writes letters with. */
export interface Ink {
  readonly day: string | null;
  readonly night: string | null;
}
/** How light what a letter stands on is, where that is not the app's own paper. */
export interface Ground {
  readonly day: number;
  readonly night: number;
  readonly own: boolean;
}

export const GLOW = "#ffd766";
const DARK_INK = "#1c1a17";
const LIGHT_INK = "#f1eee6";
/** What is less far apart than this cannot be told apart at the size of a square on a phone. */
const APART = 0.25;

export const OWN_PAPER: Ground = { day: 1, night: 0.19, own: true };
export const IN_THE_DARK: Ground = { day: 0.05, night: 0.05, own: false };
/** A black square with no color of its own. */
export const BLACK = 0.1;
export const groundOf = (lightness: number): Ground => ({
  day: lightness,
  night: lightness,
  own: false,
});

export function lightnessOf(color: string): number {
  const [r, g, b] = [1, 3, 5].map(
    (at) => Number.parseInt(color.slice(at, at + 2), 16) / 255,
  ) as [number, number, number];
  return 0.3 * r + 0.59 * g + 0.11 * b;
}

/** On what its middle is on, with its own color where that can be read on half of the points it `reaches` or more. */
export function inkOn(
  ground: Ground,
  reaches: readonly Ground[],
  color: string | null,
): Ink {
  const light = color === null ? null : lightnessOf(color);
  const on = (when: "day" | "night"): string | null => {
    if (light !== null) {
      const reads = reaches.filter((at) => Math.abs(light - at[when]) >= APART);
      if (2 * reads.length >= reaches.length) return color;
    }
    return ground.own ? null : ground[when] > 0.5 ? DARK_INK : LIGHT_INK;
  };
  return { day: on("day"), night: on("night") };
}
