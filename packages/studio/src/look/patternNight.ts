// A pattern's colors by night, from the ones its maker chose by day. Both are kept in the puzzle, so a change here
// changes no puzzle there is.
import type { LookPattern } from "@crossy/protocol/studio";
import { patchesOf } from "@crossy/boards/looks";
import type { Patch } from "@crossy/boards/looks";
import { mixed } from "./kit";
import { OPEN_SQUARE } from "./patternOpen";

const OPEN = OPEN_SQUARE.night;

const NIGHT = "#07090f";
/** What iron is lifted toward when it would be lost in the dark. */
const MOON = "#c9d2dc";

const channels = (hex: string): readonly number[] =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const linear = (v: number): number =>
  v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
const fromLinear = (v: number): number =>
  255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(linear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** From 1 for the same to 21 for black on white. */
export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [
    number,
    number,
  ];
  return (high + 0.05) / (low + 0.05);
}
const byChannel = (a: string, b: string): number => {
  const to = channels(b);
  return channels(a).reduce((sum, v, i) => sum + Math.abs(v - to[i]!), 0);
};
/** The first of these that will do, or the last. */
const firstOf = (
  from: number,
  to: number,
  color: (t: number) => string,
  does: (color: string) => boolean,
): string => {
  for (let t = from; t < to; t += 0.05) if (does(color(t))) return color(t);
  return color(to);
};

/** How far a color is from gray, of 255. */
const strengthOf = (hex: string): number =>
  Math.max(...channels(hex)) - Math.min(...channels(hex));
/** A ground with a strong color of its own is told from an open square by that. Any other goes down until an open
 * square stands clear of it. */
const STRONG = 60;
const GROUND_CLEAR = 1.45;
const groundByNight = (day: string): string =>
  firstOf(
    0.4,
    0.95,
    (t) => mixed(day, NIGHT, t),
    (color) =>
      (strengthOf(color) >= STRONG && byChannel(color, OPEN) >= MARK_APART) ||
      (luminance(color) < luminance(OPEN) &&
        contrast(color, OPEN) >= GROUND_CLEAR),
  );
/** A mark that would come out as gray as an open square goes further down, or stays nearer its day. */
const MARK_APART = 90;
function markByNight(day: string): string {
  const usual = mixed(day, NIGHT, 0.36);
  if (byChannel(usual, OPEN) >= MARK_APART) return usual;
  const [near, far] = [mixed(day, NIGHT, 0.12), mixed(day, NIGHT, 0.7)];
  return byChannel(near, OPEN) > byChannel(far, OPEN) ? near : far;
}
/** What could be made out on its ground by day can be by night. */
const SEEN = 1.4;
const STILL_SEEN = 1.8;
function offGround(
  night: string,
  day: string,
  ground: { readonly day: string; readonly night: string },
): string {
  const byDay = contrast(day, ground.day);
  if (byDay < SEEN) return night;
  const isDarker = luminance(day) < luminance(ground.day);
  const least = Math.min(byDay, STILL_SEEN);
  const isSeen = (color: string): boolean =>
    contrast(color, ground.night) >= least;
  if (isSeen(night) && isDarker === luminance(night) < luminance(ground.night))
    return night;
  // What was darker than its ground goes on being so, where the ground has room for that.
  if (isDarker) {
    const darker = firstOf(0.1, 1, (t) => mixed(night, NIGHT, t), isSeen);
    if (
      contrast(darker, ground.night) >= SEEN &&
      luminance(darker) < luminance(ground.night)
    )
      return darker;
  }
  return firstOf(
    0.1,
    0.7,
    (t) => mixed(mixed(night, ground.day, 0.5), MOON, t),
    isSeen,
  );
}

// From far away, or on a small phone, what is small runs together. Gray bars over half of a black ground are as gray as
// an open square then, however well each bar stands off the ground. So a square is looked at in patches too.
/** A patch is darker than an open square by this much, or is a color and no gray. */
const FAR_CLEAR = 1.25;
const FAR_STRONG = 30;
/** As many of the patches have to be. */
const FAR_SHARE = 0.4;
function isToldFromFar(night: readonly string[], patch: Patch): boolean {
  const mean = [0, 1, 2].map((k) =>
    Math.round(
      fromLinear(
        patch.reduce(
          (sum, share, i) =>
            sum + share * linear(channels(night[i] ?? night[0]!)[k]!),
          0,
        ),
      ),
    ),
  );
  const seen = `#${mean.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  return (
    strengthOf(seen) >= FAR_STRONG ||
    (luminance(seen) < luminance(OPEN) && contrast(seen, OPEN) >= FAR_CLEAR)
  );
}
/** Less strong than this, a color is a gray and can go darker with nothing lost. */
const GRAY = 35;
/** However dark a gray goes, this much of it stays on its ground: more where it was the light one by day, as rain is. */
const LEAST = { dark: 1.2, light: 1.6 } as const;
/** The grays of one square go back toward the ground until it is told from an open one, or as far as they can. */
function toldFromFar(
  night: readonly string[],
  patches: readonly Patch[],
  day: readonly string[],
): readonly string[] {
  const [ground] = night as readonly [string];
  const darker = (color: string, i: number, t: number): string => {
    const isHere = patches.some((patch) => (patch[i] ?? 0) > 0);
    if (i === 0 || !isHere || strengthOf(color) >= GRAY) return color;
    const wasLight = luminance(day[i]!) > luminance(day[0]!);
    const least = LEAST[wasLight ? "light" : "dark"];
    for (let back = t; back > 0; back -= 0.05) {
      const next = mixed(color, ground, back);
      if (contrast(next, ground) >= least) return next;
    }
    return color;
  };
  let next = night;
  for (let t = 0; t < 0.95; t += 0.05) {
    next = night.map((color, i) => darker(color, i, t));
    const told = patches.filter((patch) => isToldFromFar(next, patch));
    if (told.length >= patches.length * FAR_SHARE) return next;
  }
  return next;
}
/** Worked out once for a pattern, since a color is dragged through many. */
const known = new WeakMap<LookPattern, ReturnType<typeof patchesOf>>();
function patchesIn(pattern: LookPattern): ReturnType<typeof patchesOf> {
  const patches = known.get(pattern) ?? patchesOf(pattern);
  known.set(pattern, patches);
  return patches;
}

/** On the open squares there is no ground, and color 0 is a mark's like the rest. */
export function patternByNight(
  day: readonly string[],
  pattern: LookPattern,
): string[] {
  const [first] = day;
  if (first === undefined) return [];
  if (pattern.over === "open") return day.map(markByNight);
  const ground = { day: first, night: groundByNight(first) };
  const near: readonly string[] = day.map((color, i) =>
    i === 0 ? ground.night : offGround(markByNight(color), color, ground),
  );
  return [
    ...patchesIn(pattern).reduce(
      (night, patches) => toldFromFar(night, patches, day),
      near,
    ),
  ];
}
