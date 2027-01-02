// A mark of a pattern in words, as the model writes one and is shown one: "line #1c2226 1.2 3 0 3 12 then grow 1.5".
// The color is said where it is used, so that no color can be another part's by mistake.
import type { PatternEdge, PatternMark } from "@crossy/protocol/studio";

/** A mark whose color is still a color and no number. */
export interface SaidMark extends Omit<PatternMark, "color" | "then"> {
  readonly hex: string;
  readonly then?: Omit<NonNullable<PatternMark["then"]>, "color"> & {
    hex?: string;
  };
}
const HEX = /^#[0-9a-f]{6}$/i;
const numberOf = (word: string | undefined): number | null =>
  word !== undefined && /^-?\d+(\.\d+)?$/.test(word) ? Number(word) : null;
const SHAPES = new Set(["dot", "ring", "line", "leaf", "block"]);

/** Null where any word of it is not understood. Whether it can be drawn is for whoever reads the whole pattern. */
export function readMark(said: unknown): SaidMark | null {
  if (typeof said !== "string") return null;
  const words = said.trim().split(/[\s,]+/);
  const [shape = "", hex = ""] = words;
  if (!SHAPES.has(shape) || !HEX.test(hex)) return null;
  let at = 2;
  const n: number[] = [];
  for (let v = numberOf(words[at]); v !== null; v = numberOf(words[(at += 1)]))
    n.push(v);
  let mark: SaidMark = { shape, hex: hex.toLowerCase(), n };
  while (at < words.length) {
    const [word, what] = [words[at], words[at + 1]];
    const [a, b] = [numberOf(words[at + 2]), numberOf(words[at + 3])];
    if (word === "later") {
      mark = { ...mark, later: true };
      at += 1;
    } else if (word === "some") {
      const share = numberOf(what);
      if (share === null) return null;
      mark = { ...mark, some: share };
      at += 2;
    } else if (word === "then" && what === "move" && a !== null && b !== null) {
      mark = { ...mark, then: { ...mark.then, move: [a, b] } };
      at += 4;
    } else if (
      word === "then" &&
      (what === "turn" || what === "grow") &&
      a !== null
    ) {
      mark = { ...mark, then: { ...mark.then, [what]: a } };
      at += 3;
    } else if (
      word === "then" &&
      what === "color" &&
      HEX.test(words[at + 2] ?? "")
    ) {
      mark = {
        ...mark,
        then: { ...mark.then, hex: words[at + 2]!.toLowerCase() },
      };
      at += 3;
    } else return null;
  }
  return mark;
}
const short = (v: number): number => Math.round(v * 100) / 100;
export const sayMark = (
  { shape, color, n, some, then, later }: PatternMark,
  colors: readonly string[],
): string =>
  [
    shape,
    colors[color],
    ...n.map(short),
    ...(some === undefined ? [] : ["some", some]),
    ...(then?.turn === undefined ? [] : ["then turn", then.turn]),
    ...(then?.move === undefined ? [] : ["then move", ...then.move]),
    ...(then?.grow === undefined ? [] : ["then grow", then.grow]),
    ...(then?.color === undefined ? [] : ["then color", colors[then.color]]),
    ...(later === true ? ["later"] : []),
  ].join(" ");

/** "#1c2226 0.5 1": a color, how far in, and how wide. */
export function readEdge(
  said: unknown,
): (Omit<PatternEdge, "color"> & { hex: string }) | null {
  const [hex = "", ...rest] =
    typeof said === "string" ? said.trim().split(/[\s,]+/) : [];
  const [at, width] = rest.map(numberOf);
  return HEX.test(hex) && rest.length === 2 && at != null && width != null
    ? { hex: hex.toLowerCase(), at, width }
    : null;
}
export const sayEdge = (
  { color, at, width }: PatternEdge,
  colors: readonly string[],
): string => `${colors[color]} ${short(at)} ${short(width)}`;
