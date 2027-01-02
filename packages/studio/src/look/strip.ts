// A look on its grid, as the strip of boards that is published (PROTOCOL.md section 12, "A strip of boards"). Every
// drawing is made from the grid as it is now, every line is looked for in its letters, and every time is written out.
// What the Studio plays and what publishing sends are made here, and nowhere else.
import type {
  Board,
  Colors,
  Drawing,
  Mark,
  Part,
  SquaresChange,
  Strip,
  Thing,
  ThingChange,
  Way,
} from "@crossy/protocol/boards";
import { fromFill } from "@crossy/protocol/studio";
import type {
  LitLetters,
  Look,
  LookThing,
  StudioDocument,
} from "@crossy/protocol/studio";
import {
  equal,
  flatOf,
  isColors,
  isThere,
  litOf,
  readOf,
  squaresOf,
} from "./flat";
import { BOARD, cellAt, keyOf, litCellAt, squareOfKey } from "./keys";
import type { Own } from "./keys";
import {
  SQUARES,
  byNight,
  colorNames,
  colorsNamed,
  drawOn,
  isTraveler,
} from "./kit";
import { underLetters } from "./patternOpen";
import { spell } from "./spell";
import {
  changesTo,
  holdOf,
  lengthOf,
  litCount,
  spansOf,
  timeOf,
  wayOf,
} from "./times";

type Grid = StudioDocument["grid"];
const part = (from: number, to: number): Part => [
  Math.round(from * 1e4) / 1e4,
  Math.round(to * 1e4) / 1e4,
];

/** One thing as a strip has it: a maker's squares can be several. */
interface Made {
  readonly thing: Thing;
  /** As it is on each board, or null where it is not there. */
  readonly on: readonly (Seen | null)[];
}
interface Seen {
  readonly shown: number;
  readonly state: number;
  readonly strength: number;
  readonly colors: Colors;
  readonly frame: NonNullable<ThingChange["frame"]>;
  readonly alt: string | null;
}

function drawingMade(
  of: LookThing,
  flats: readonly Own[],
  grid: Grid,
): readonly Made[] {
  const { id, drawn } = of;
  const made = drawOn(of, grid);
  if (made === null) return [];
  const isUnderLetters = of.pattern?.over === "open";
  const usual = colorsNamed(drawn, colorNames(drawn)[0] ?? "") ?? NO_COLORS;
  return [
    {
      thing: { ...made.thing, id },
      on: flats.map((flat): Seen | null => {
        if (!isThere(flat, id)) return null;
        const shown = readOf<number>(flat, id, "shown");
        const colors = readOf<string | Colors | null>(flat, id, "colors");
        // What never changes is always as it was, so that no ending is made of nothing.
        const state = isTraveler(drawn)
          ? shown
          : made.ms === 0
            ? 0
            : readOf<number>(flat, id, "state");
        const said = isColors(colors)
          ? colors
          : (colors !== null && colorsNamed(drawn, colors)) || usual;
        return {
          shown: isTraveler(drawn) ? 1 : shown,
          state,
          strength: readOf<number>(flat, id, "strength"),
          colors: isUnderLetters ? underLetters(said) : said,
          frame: readOf<Seen["frame"] | null>(flat, id, "frame") ?? made.frame,
          alt: made.alt[state < 0.5 ? 0 : 1],
        };
      }),
    },
  ];
}

/** A pattern whose colors nobody said is there, and nothing of it is seen. */
const NO_COLORS: Colors = { day: [], night: [] };

const UNIT = 100;
/**
 * Squares colored by hand. The ones that are there on the same boards are one thing, and in it the ones with the same
 * colors all along are one mark: so each comes and goes by itself, and a color turns into another where it stands.
 */
function squaresMade(
  { id }: LookThing,
  flats: readonly Own[],
  grid: Grid,
): readonly Made[] {
  /** The color of each square on each board. */
  const cells = new Map<number, (string | null)[]>();
  flats.forEach((flat, k) => {
    if (!isThere(flat, id)) return;
    for (const [key, color] of squaresOf(flat, id)) {
      const cell = cellAt(grid, squareOfKey(key)!);
      if (cell === null) continue;
      const all = cells.get(cell) ?? flats.map(() => null);
      all[k] = color;
      cells.set(cell, all);
    }
  });
  const groups = new Map<string, Map<string, number[]>>();
  for (const [cell, colors] of [...cells].sort(([a], [b]) => a - b)) {
    const there = colors.map((color) => (color === null ? "-" : "x")).join("");
    const group = groups.get(there) ?? new Map<string, number[]>();
    const same = colors.join();
    group.set(same, [...(group.get(same) ?? []), cell]);
    groups.set(there, group);
  }
  const frame = { x: 0, y: 0, w: grid.cols, h: grid.rows };
  return [...groups].map(([there, group], n): Made => {
    const all = [...group].map(([said, cells]) => ({
      colors: said.split(",").map((color) => color || null),
      cells,
    }));
    const drawing: Drawing = {
      box: [0, 0, grid.cols * UNIT, grid.rows * UNIT],
      paths: ["M0 0 L100 0 L100 100 L0 100 Z"],
      marks: all.map(({ cells }, i): Mark => ({
        path: 0,
        ...(i > 0 && { color: i }),
        at: cells.map((cell) => [
          (cell % grid.cols) * UNIT,
          Math.floor(cell / grid.cols) * UNIT,
        ]),
      })),
    };
    return {
      thing: { id: n === 0 ? id : `${id}.${n}`, drawing },
      on: flats.map((flat, k): Seen | null => {
        if (there[k] !== "x") return null;
        const day = all.map(({ colors }) => colors[k]!.toLowerCase());
        return {
          shown: 1,
          state: 0,
          strength: readOf<number>(flat, id, "strength"),
          colors: { day, night: day.map(byNight) },
          frame,
          alt: null,
        };
      }),
    };
  });
}

/** What board `k` says of a thing: what is different, and how and when it happens. */
function changeTo(
  on: Made["on"],
  k: number,
  how: { readonly way: Way; readonly when: Part; readonly moves: Part } | null,
): ThingChange | null {
  const [was, is] = [k === 0 ? null : on[k - 1]!, on[k]!];
  if (is === null)
    return was && { shown: 0, ...(how && { way: how.way, when: how.when }) };
  const fresh = was === null;
  /** Whatever was said of it before it went still holds, so a thing that comes back says all there is to say. */
  const anew = on.slice(0, k).every((one) => one === null);
  const moves = is.state !== (fresh ? 0 : was.state);
  const said: ThingChange = {
    ...(was?.shown !== is.shown && { shown: is.shown }),
    ...((moves || (fresh && !anew)) && { state: is.state }),
    ...((was?.strength ?? (anew ? 1 : null)) !== is.strength && {
      strength: is.strength,
    }),
    ...((fresh || !equal(was.colors, is.colors)) && { colors: is.colors }),
    ...((fresh || !equal(was.frame, is.frame)) && { frame: is.frame }),
    ...(is.alt !== null && was?.alt !== is.alt && { alt: is.alt }),
  };
  if (Object.keys(said).length === 0) return null;
  return {
    ...said,
    ...(how && {
      ...(said.shown !== undefined && { way: how.way }),
      when: how.when,
      ...(moves && { moves: how.moves }),
    }),
  };
}

/** The squares whose letters shine, in the order they light, and what they spell. */
export function litOn(
  lit: LitLetters | null,
  grid: Grid,
): { readonly cells: readonly number[]; readonly line: string } | null {
  if (lit === null) return null;
  const all =
    lit.squares === undefined
      ? spell(lit.line, grid).cells
      : lit.squares.flatMap((place) => litCellAt(grid, place) ?? []);
  const cells = all.slice(0, litCount(lit));
  if (cells.length === 0) return null;
  const letterOf = (cell: number): string => {
    const square = grid.squares[cell]!;
    return square.kind === "open" && square.fill !== undefined
      ? fromFill(square.fill)
      : "";
  };
  return { cells, line: lit.line ?? all.map(letterOf).join("") };
}

export function stripOf(look: Look, grid: Grid): Strip {
  const flats = look.boards.map((_, k) => flatOf(look, k));
  const made = look.things.flatMap((thing) =>
    (thing.drawn === SQUARES ? squaresMade : drawingMade)(
      thing,
      flats,
      grid,
    ).map((one) => ({ ...one, of: thing })),
  );
  const open = grid.squares.flatMap(({ kind }, i) =>
    kind === "open" ? i : [],
  );
  const hasEnding = lengthOf(look, grid) > 0;

  return {
    things: made.map(({ thing }) => thing),
    boards: look.boards.map((_, k): Board => {
      const spans = spansOf(look, k, grid);
      const how = new Map(
        changesTo(look, k, grid).map((change) => {
          const { of, coming, ms } = change;
          const [from, to] = spans[of]!;
          const there = from + (to - from) * (coming / ms);
          const comes = change.what === "comes";
          return [
            of,
            {
              way: wayOf(look, k, change),
              when: comes ? part(from, there) : part(from, to),
              moves: comes ? part(there, to) : part(from, to),
            },
          ] as const;
        }),
      );
      const things = made.flatMap(({ thing, on, of }) => {
        const change = changeTo(
          on,
          k,
          k === 0 ? null : (how.get(of.id) ?? null),
        );
        return change === null ? [] : [[thing.id, change] as const];
      });
      const said: Board = {
        ...(things.length > 0 && { things: Object.fromEntries(things) }),
      };
      if (k === 0) return said;

      const [before, now] = [flats[k - 1]!, flats[k]!];
      const whenOf = (property: string) => {
        const when = how.get(keyOf(BOARD, property))?.when;
        return when && { when };
      };
      const two = <T extends number | boolean>(
        property: string,
      ): readonly [T, T] => [
        readOf<T>(before, BOARD, property),
        readOf<T>(now, BOARD, property),
      ];
      const [light, dark] = two<number>("dark");
      const [hid, hides] = two<boolean>("hidden");
      const [was, is] = [litOn(litOf(before), grid), litOn(litOf(now), grid)];
      const gone: SquaresChange = {
        cells: hides ? open : [],
        way: "once",
        ...whenOf("hidden"),
      };
      return {
        ms: Math.round(timeOf(look, k, grid)),
        hold: hasEnding ? holdOf(look, k) : 0,
        ...said,
        ...(light !== dark && { dark: { to: dark, ...whenOf("dark") } }),
        ...(hid !== hides && { gone }),
        ...(JSON.stringify(was) !== JSON.stringify(is) && {
          lit: {
            cells: is?.cells ?? [],
            ...(is !== null && { line: is.line }),
            ...whenOf("lit"),
          },
        }),
      };
    }),
  };
}
