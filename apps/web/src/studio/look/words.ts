// The words the Look step has for what is on a board, and for how one board becomes the next.
import { Copy } from "@crossy/copy/studio";
import type { Way } from "@crossy/protocol/boards";
import { Looks } from "@crossy/studio";
import type {
  Look,
  LookThing,
  PatternPart,
  StudioDocument,
} from "@crossy/protocol/studio";

type Grid = StudioDocument["grid"];
export const words = Copy.studioLook;

const LOOKS: Readonly<Record<string, string>> = {
  "window-box": words.name.windowBox,
  current: words.name.current,
};
export const lookName = (look: string): string =>
  LOOKS[look] ?? words.name.unknown;
const DRAWINGS: Readonly<Record<string, string>> = {
  river: words.name.current,
  leaves: words.name.leaves,
  flowers: words.name.flowers,
  bee: words.name.bee,
  [Looks.SQUARES]: words.name.squares,
  [Looks.PATTERN]: words.name.pattern,
};
export const drawingName = (drawn: string): string =>
  DRAWINGS[drawn] ?? words.name.unknown;
export const thingName = ({ name, drawn }: LookThing): string =>
  name ?? drawingName(drawn);
/** What the maker calls a part of a pattern, or its place in it from the lowest. */
export const partName = ({ name }: PatternPart, i: number): string =>
  name ?? words.parts.part({ number: i + 1 });
/** One of these is many. */
const isMany = ({ drawn }: LookThing): boolean =>
  ["leaves", "flowers", Looks.SQUARES].includes(drawn);

const COLORS: Readonly<Record<string, string>> = {
  water: words.colors.water,
  honey: words.colors.honey,
  red: words.colors.red,
  meadow: words.colors.meadow,
  violet: words.colors.violet,
};
export const colorsName = (name: string): string | null => COLORS[name] ?? null;

export const boardName = ({ boards }: Look, k: number): string =>
  k === 0
    ? words.board.solving
    : k === boards.length - 1
      ? words.board.solved
      : words.board.between({ number: k + 1 });
export const stepName = (look: Look, k: number): string =>
  words.board.step({ from: boardName(look, k - 1), to: boardName(look, k) });

export const seconds = (ms: number): string =>
  words.time.seconds({ seconds: (ms / 1000).toFixed(1) });
export const percent = (share: number): string =>
  words.things.percent({ value: Math.round(share * 100) });

/** The two ends of what a drawing can do. */
export const endsOf = (thing: LookThing): readonly [string, string] | null =>
  Looks.patternChanges(thing)
    ? [words.state.pattern.low, words.state.pattern.high]
    : endsOfDrawing(thing.drawn);
const endsOfDrawing = (drawn: string): readonly [string, string] | null =>
  drawn === "river"
    ? [words.state.river.low, words.state.river.high]
    : drawn === "flowers"
      ? [words.state.flowers.low, words.state.flowers.high]
      : null;

const lower = (text: string): string =>
  text.charAt(0).toLowerCase() + text.slice(1);

/** The color a thing turns into on the way to board `k`, or null where that has no name, or it does not. */
function turnsTo(look: Look, k: number, id: string): string | null {
  const [was, is] = [k - 1, k].map((i) =>
    Looks.readOf<string | null>(Looks.flatOf(look, i), id, "colors"),
  );
  const name = typeof is === "string" ? colorsName(is) : null;
  return Looks.equal(was!, is!) || name === null ? null : lower(name);
}
/** One change, as what happens: "Current floods in red". */
export function sayChange(
  look: Look,
  k: number,
  { thing, what }: Looks.Change,
  whole = true,
): string {
  const { change } = words;
  if (thing === null)
    switch (what) {
      case "dark":
        return change.dark;
      case "light":
        return change.light;
      case "lettersGo":
        return change.lettersGo;
      case "lettersCome":
        return change.lettersCome;
      case "unlit":
        return change.unlit;
      default:
        return change.lit;
    }
  const name = thingName(thing);
  const how = isMany(thing) ? "many" : "one";
  const color = turnsTo(look, k, thing.id);
  switch (what) {
    case "comes":
      return Looks.isTraveler(thing.drawn)
        ? change.flies({ name })
        : change.comes[how]({ name });
    case "goes":
      return change.goes[how]({ name });
    case "recolors":
      return color === null
        ? change.recolors[how]({ name })
        : change.turns[how]({ name, color });
    case "squares":
      return change.squares({ name });
    case "shifts":
      return change.shifts[how]({ name });
    case "moves": {
      if (thing.drawn === Looks.PATTERN) return change.fades[how]({ name });
      const [was, is] = [k - 1, k].map((i) =>
        Looks.readOf<number>(Looks.flatOf(look, i), thing.id, "state"),
      ) as [number, number];
      const river = thing.drawn === "river";
      const said =
        is > was
          ? river
            ? change.floods({ name })
            : change.opens({ name })
          : river
            ? change.ebbs({ name })
            : change.closes({ name });
      return color === null || !whole
        ? said
        : change.colored({ change: said, color });
    }
    default:
      return change.fades[how]({ name });
  }
}
/** What stands between two boards: the two changes that take longest, in the order they happen. */
export function sayStep(look: Look, k: number, grid: Grid): string {
  const spans = Looks.spansOf(look, k, grid);
  const [first, second] = Looks.changesTo(look, k, grid)
    .slice(0, 2)
    .sort((a, b) => spans[a.of]![0] - spans[b.of]![0])
    .map((change) => sayChange(look, k, change));
  return first === undefined
    ? words.change.none
    : second === undefined
      ? first
      : words.change.both({
          first,
          // What a maker named keeps its name.
          second: second.startsWith("Letters") ? lower(second) : second,
        });
}
/** The same in ever fewer words, for where there is less room. */
export function shorterSteps(
  look: Look,
  k: number,
  grid: Grid,
): readonly string[] {
  const changes = Looks.changesTo(look, k, grid);
  const [most] = changes;
  return most === undefined
    ? [words.change.none]
    : [
        sayChange(look, k, most),
        sayChange(look, k, most, false),
        words.change.count({ count: changes.length }),
      ];
}

export const sayWay = (way: Way): string => words.way[way];
