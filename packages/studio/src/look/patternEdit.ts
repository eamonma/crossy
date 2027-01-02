// What a maker can do to a pattern by hand: put a plain one on a board, and give a part of it another color, a name,
// or none of it. Each gives the whole look again, as every change in edit.ts does.
import type { Colors } from "@crossy/protocol/boards";
import type {
  Look,
  LookThing,
  LookPattern,
  PatternPart,
} from "@crossy/protocol/studio";
import { flatOf, isColors, readOf } from "./flat";
import { keyOf } from "./keys";
import { PATTERN } from "./kit";
import { PAINTS } from "./paints";
import { putOn, setOn } from "./edit";
import { patternByNight } from "./patternNight";

/** One dot in the middle of each black square. */
const dots = (name: string): PatternPart => ({
  id: "dots",
  name,
  every: [{ shape: "dot", color: 1, n: [6, 6, 3] }],
});
const PLAIN = [PAINTS.ink, PAINTS.gold];

const colored = (day: readonly string[], pattern: LookPattern): Colors => ({
  day: [...day],
  night: patternByNight(day, pattern),
});
/** A plain pattern on a board, for a maker to begin with. `name` is what its dots are called. */
export const putPattern = (
  look: Look,
  k: number,
  id: string,
  name: string,
): Look => {
  const pattern: LookPattern = { parts: [dots(name)] };
  return putOn(
    look,
    k,
    { id, drawn: PATTERN, pattern },
    { colors: colored(PLAIN, pattern) },
  );
};

/** The colors a part is drawn in, by number, in the order they are met. */
export function colorsOf(part: PatternPart): readonly number[] {
  const { every, alone, side, corner, edge } = part;
  return [
    ...new Set([
      ...[every, alone, side, corner].flatMap((marks) =>
        (marks ?? []).flatMap(({ color, then }) =>
          then?.color === undefined ? [color] : [color, then.color],
        ),
      ),
      ...(edge ?? []).map(({ color }) => color),
    ]),
  ];
}
/** The colors a pattern has on a board, by day. */
export function patternColors(
  look: Look,
  k: number,
  id: string,
): readonly string[] {
  const colors = readOf(flatOf(look, k), id, "colors");
  return isColors(colors) ? colors.day : PLAIN;
}
/** One of its colors is another, on this board and from there on. */
export function colorPattern(
  look: Look,
  k: number,
  { id, pattern }: LookThing,
  color: number,
  to: string,
): Look {
  const day = patternColors(look, k, id).map((one, i) =>
    i === color ? to : one,
  );
  return pattern === undefined
    ? look
    : setOn(look, k, { [keyOf(id, "colors")]: colored(day, pattern) });
}

const withPattern = (
  look: Look,
  id: string,
  change: (pattern: LookPattern) => LookPattern,
): Look => ({
  ...look,
  things: look.things.map((thing) =>
    thing.id === id && thing.pattern !== undefined
      ? { ...thing, pattern: change(thing.pattern) }
      : thing,
  ),
});
export const namePart = (
  look: Look,
  id: string,
  part: string,
  name: string,
): Look =>
  withPattern(look, id, (pattern) => ({
    ...pattern,
    parts: pattern.parts.map((one) => {
      if (one.id !== part) return one;
      const { name: _was, ...rest } = one;
      void _was;
      return name === "" ? rest : { ...rest, name };
    }),
  }));
/** Off every board: what is drawn on a square is the pattern's, and not a board's. */
export const takePart = (look: Look, id: string, part: string): Look =>
  withPattern(look, id, (pattern) => ({
    ...pattern,
    parts: pattern.parts.filter((one) => one.id !== part),
  }));
