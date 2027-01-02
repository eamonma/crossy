// A described look on a puzzle, and what of a look was described. What came with a description is marked as what comes
// with a ready-made look is (`LookThing.look`), and has ids of its own. Everything else is the maker's, and stays as it
// is to the byte unless the maker points at it.
import { LIMITS, overLimits } from "@crossy/boards";
import type { Colors, Part } from "@crossy/protocol/boards";
import type {
  DescribedChange,
  DescribedEnding,
  DescribedLook,
  DescribedPlace,
  DescribedStep,
  DescribedTint,
  Look,
  LookPattern,
  LookThing,
  LookValue,
  PatternPart,
  StudioDocument,
} from "@crossy/protocol/studio";
import { answerLetters } from "./answers";
import { cameWith, setOn, takeOff, undress } from "../look/edit";
import {
  flatOf,
  isColors,
  isThere,
  litOf,
  readOf,
  squaresOf,
} from "../look/flat";
import {
  BARE,
  BOARD,
  keyOf,
  placeIn,
  squareKey,
  squareOfKey,
} from "../look/keys";
import { PATTERN, SQUARES } from "../look/kit";
import { colorsOf } from "../look/patternEdit";
import { patternByNight } from "../look/patternNight";
import { spell } from "../look/spell";
import { stripOf } from "../look/strip";
import { changesTo, timeOf } from "../look/times";

type Grid = StudioDocument["grid"];
/** What the maker points at: a part by its id, or squares, each `row/col`. */
export type PointedAt =
  | { readonly part: string; readonly squares?: never }
  | { readonly squares: readonly string[]; readonly part?: never };

/** The things a description makes. A maker's own have ids that are made up, and never one of these. */
const MADE = {
  pattern: "described-pattern",
  tints: "described-squares",
  spread: "described-spread",
  after: "described-after",
} as const;
type Made = keyof typeof MADE;
const isMade = ({ id, look }: LookThing): boolean =>
  look === true && (Object.values(MADE) as string[]).includes(id);
const last = ({ boards }: Look): number => boards.length - 1;

// ---- Places become squares

const isOpen = ({ squares }: Grid, cell: number): boolean =>
  squares[cell]?.kind === "open";
function cellsAt(where: DescribedPlace, grid: Grid): readonly number[] {
  const { rows, cols } = grid;
  const open = grid.squares.flatMap(({ kind }, i) =>
    kind === "open" ? [i] : [],
  );
  const at = (cell: number): readonly [row: number, col: number] => [
    Math.floor(cell / cols),
    cell % cols,
  ];
  if (where === "every") return open;
  if (where === "others")
    return open.filter((i) => (at(i)[0] + at(i)[1]) % 2 === 0);
  if (where === "beside")
    return open.filter((i) => {
      const [row, col] = at(i);
      return [
        [row - 1, col],
        [row + 1, col],
        [row, col - 1],
        [row, col + 1],
      ].some(
        ([r, c]) =>
          r! >= 0 &&
          c! >= 0 &&
          r! < rows &&
          c! < cols &&
          !isOpen(grid, r! * cols + c!),
      );
    });
  if ("rows" in where) return open.filter((i) => where.rows.includes(at(i)[0]));
  if ("cols" in where) return open.filter((i) => where.cols.includes(at(i)[1]));
  if ("squares" in where)
    return open.filter((i) => where.squares.includes(placeIn(grid, i)));
  return answerLetters(grid, where.answer);
}
/** The color of each square, where the last one said counts. */
function tinted(
  tints: readonly DescribedTint[] | undefined,
  grid: Grid,
): ReadonlyMap<number, string> {
  const all = new Map<number, string>();
  for (const { color, where } of tints ?? [])
    for (const cell of cellsAt(where, grid)) all.set(cell, color);
  return all;
}

// ---- Laying one

const STEP_OF: Readonly<Record<Exclude<DescribedChange, "wait">, string>> = {
  pattern: MADE.pattern,
  spread: MADE.spread,
  tints: MADE.after,
  dark: `${BOARD}/dark`,
  hidden: `${BOARD}/hidden`,
  line: `${BOARD}/lit`,
};
/** When each step begins and ends, in ms, and how long all of them take. */
function timesOf(steps: readonly DescribedStep[]): {
  readonly ms: number;
  readonly at: ReadonlyMap<string, readonly [number, number]>;
} {
  const at = new Map<string, readonly [number, number]>();
  let [from, ms] = [0, 0];
  for (const step of steps) {
    if (step.together !== true) from = ms;
    if (step.what !== "wait")
      at.set(STEP_OF[step.what], [from, from + step.ms]);
    ms = Math.max(ms, from + step.ms);
  }
  return { ms, at };
}
const short = (v: number): number => Math.round(v * 1e4) / 1e4;

const coloredBy = (day: readonly string[], pattern: LookPattern): Colors => ({
  day: [...day],
  night: patternByNight(day, pattern),
});
const squaresOn = (
  id: string,
  tints: ReadonlyMap<number, string>,
  grid: Grid,
): Record<string, LookValue> =>
  Object.fromEntries(
    [...tints].map(([cell, color]) => [squareKey(id, grid, cell), color]),
  );

/** The board's own light, letters and line, where the ending says any. */
const boardKeys = (
  ending: DescribedEnding | undefined,
  line: string | undefined,
): Record<string, LookValue> => ({
  ...(ending?.dark === true && { [STEP_OF.dark]: 1 }),
  ...(ending?.hidden === true && { [STEP_OF.hidden]: true }),
  ...(line !== undefined && { [STEP_OF.line]: { line } }),
});

/**
 * A described look in place of the one before, and of a ready-made one. The maker's own things lie over it as they did.
 */
function layAll(look: Look, next: DescribedLook, grid: Grid): Look {
  const bare = undress(look);
  const { pattern, colors, name } = next;
  const line = next.ending?.lines?.find(
    (one) => spell(one, grid).missing.length === 0,
  );
  // Without a line there is no time to light one.
  const ending = next.ending && {
    ...next.ending,
    steps: next.ending.steps.filter(
      ({ what }) => what !== "line" || line !== undefined,
    ),
  };
  const end = last(bare);
  const things: LookThing[] = [];
  const first: Record<string, LookValue> = {};
  const final: Record<string, LookValue> = boardKeys(ending, line);
  const put = (made: Made, thing: Omit<LookThing, "id" | "look">): string => {
    things.push({ id: MADE[made], look: true, ...thing });
    return MADE[made];
  };
  const before = tinted(next.tints, grid);
  if (before.size > 0) {
    const id = put("tints", { drawn: SQUARES });
    Object.assign(
      first,
      { [keyOf(id, "shown")]: 1 },
      squaresOn(id, before, grid),
    );
  }
  if (pattern !== null) {
    const id = put("pattern", {
      drawn: PATTERN,
      pattern,
      ...(name !== undefined && { name }),
    });
    first[keyOf(id, "shown")] = 1;
    first[keyOf(id, "colors")] = coloredBy(colors, pattern);
    if (ending !== undefined) {
      final[keyOf(id, "state")] = 1;
      if (ending.ground !== undefined)
        final[keyOf(id, "colors")] = coloredBy(
          [ending.ground, ...colors.slice(1)],
          pattern,
        );
    }
  }
  const after = tinted(ending?.tints, grid);
  if (after.size > 0) {
    const id = put("after", { drawn: SQUARES });
    Object.assign(
      final,
      { [keyOf(id, "shown")]: 1 },
      squaresOn(id, after, grid),
    );
  }
  const dressed = setOn(
    setOn({ ...bare, things: [...things, ...bare.things] }, 0, first),
    end,
    final,
  );
  // What the grid already had is the maker's, and what this brought is the look's.
  const brought = Object.keys(boardKeys(ending, line)).filter((key) =>
    Object.hasOwn(dressed.boards[end]!.own ?? {}, key),
  );
  return timed(spreadOver(cameWith(dressed, end, brought), next, grid), ending);
}

/** The parts that the ending puts over the open squares. A room is sent so many shapes, and each part costs one for
 * every mark and square: where there are too many the lowest parts stay behind. */
function spreadOver(
  look: Look,
  { pattern, colors, name, ending }: DescribedLook,
  grid: Grid,
): Look {
  const spread = ending?.spread;
  if (pattern === null || spread === undefined) return look;
  const id = MADE.spread;
  const over = pattern.parts.filter((part) => spread.parts.includes(part.id));
  /** Over what came with the look, and under what the maker put on. */
  const at = look.things.findLastIndex(isMade) + 1;
  for (let from = 0; from < over.length; from += 1) {
    const laid: LookPattern = {
      ...pattern,
      over: "open",
      parts: over.slice(from),
    };
    const thing: LookThing = {
      id,
      drawn: PATTERN,
      look: true,
      pattern: laid,
      ...(name !== undefined && { name }),
    };
    const things = [
      ...look.things.slice(0, at),
      thing,
      ...look.things.slice(at),
    ];
    const next = setOn({ ...look, things }, last(look), {
      [keyOf(id, "shown")]: 1,
      [keyOf(id, "state")]: 1,
      [keyOf(id, "strength")]: spread.strength,
      [keyOf(id, "colors")]: coloredBy(colors, laid),
    });
    if (overLimits(stripOf(next, grid)).length === 0) return next;
  }
  return look;
}

/** The ending's own times, where it says any. */
function timed(look: Look, ending: DescribedEnding | undefined): Look {
  const end = last(look);
  const steps = ending?.steps ?? [];
  const { ms, at } = timesOf(steps);
  if (ms === 0) return look;
  const comes = { ...look.boards[end]!.comes };
  for (const [of, [from, to]] of at)
    comes[`${of}/when`] = [short(from / ms), short(to / ms)] satisfies Part;
  for (const { what, way } of steps)
    if (what !== "wait" && way !== undefined)
      comes[`${STEP_OF[what]}/way`] = way;
  const board = { ...look.boards[end]!, comes, ms: Math.min(LIMITS.ms, ms) };
  const from = steps.find(({ what }) => what === "pattern")?.way;
  return {
    ...look,
    things: look.things.map((thing) =>
      isMade(thing) && thing.pattern !== undefined && from !== undefined
        ? { ...thing, pattern: { ...thing.pattern, from } }
        : thing,
    ),
    boards: look.boards.map((one, k) => (k === end ? board : one)),
  };
}

const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** One part of the described pattern is the next one's, and nothing else of the look is. */
function layPart(look: Look, next: DescribedLook, part: string): Look {
  const there = look.things.find(({ id }) => id === MADE.pattern);
  const pattern = there?.pattern;
  const old = pattern?.parts.find(({ id }) => id === part);
  if (pattern === undefined || old === undefined) return look;
  const made = next.pattern?.parts.find(({ id }) => id === part);
  const others = pattern.parts.filter(({ id }) => id !== part);
  const taken = new Set([0, ...others.flatMap(colorsOf)]);
  /** Numbers that were this part's alone are its again. Past them it gets new ones. */
  const free = colorsOf(old).filter((color) => !taken.has(color));
  let fresh = Math.max(
    ...look.boards.map((_, k) => {
      const colors = readOf(flatOf(look, k), MADE.pattern, "colors");
      return isColors(colors) ? colors.day.length : 0;
    }),
  );
  const to = new Map<number, number>();
  for (const color of made === undefined ? [] : colorsOf(made))
    to.set(color, color === 0 ? 0 : (free.shift() ?? fresh++));
  const moved = made && renumbered({ ...made, id: part }, to);
  const swap = (one: LookPattern): LookPattern => ({
    ...one,
    parts: one.parts.flatMap((p) =>
      p.id !== part ? [p] : moved ? [moved] : [],
    ),
  });
  const swapped: Look = {
    ...look,
    things: look.things.map((thing) =>
      isMade(thing) && thing.pattern !== undefined
        ? { ...thing, pattern: swap(thing.pattern) }
        : thing,
    ),
  };
  // Only this part's colors are written, on every board that says any.
  const colored: Look = {
    ...swapped,
    boards: swapped.boards.map((board) => {
      const own = { ...board.own };
      for (const { id, pattern } of swapped.things) {
        const colors = own[keyOf(id, "colors")];
        if (pattern === undefined || colors === undefined || !isColors(colors))
          continue;
        if (id !== MADE.pattern && id !== MADE.spread) continue;
        const day = [...colors.day];
        for (const [from, at] of to) if (at !== 0) day[at] = next.colors[from]!;
        const whole = Array.from(day, (color) => color ?? day[0]!);
        const night = patternByNight(whole, pattern);
        const mine = new Set(to.values());
        own[keyOf(id, "colors")] = {
          day: whole,
          night: whole.map((_, i) =>
            mine.has(i) && i !== 0 ? night[i]! : (colors.night[i] ?? night[i]!),
          ),
        };
      }
      return board.own === undefined ? board : { ...board, own };
    }),
  };
  // A part that changes by the end does so there.
  return next.ending !== undefined && moved !== undefined
    ? setOn(colored, last(look), { [keyOf(MADE.pattern, "state")]: 1 })
    : colored;
}
function renumbered(
  part: PatternPart,
  to: ReadonlyMap<number, number>,
): PatternPart {
  const next = copyOf(part);
  for (const marks of [next.every, next.alone, next.side, next.corner])
    for (const mark of marks ?? []) {
      mark.color = to.get(mark.color)!;
      if (mark.then?.color !== undefined)
        mark.then.color = to.get(mark.then.color)!;
    }
  for (const edge of next.edge ?? []) edge.color = to.get(edge.color)!;
  return next;
}

/** These squares have the next one's colors, before the solve and after, and no other square changes. */
function laySquares(
  look: Look,
  next: DescribedLook,
  places: readonly string[],
  grid: Grid,
): Look {
  const mine = cellsAt({ squares: [...places] }, grid);
  const on = (
    now: Look,
    k: number,
    made: "tints" | "after",
    tints?: DescribedTint[],
  ): Look => {
    const id = MADE[made];
    const colors = tinted(tints, grid);
    const isNew = !now.things.some((thing) => thing.id === id);
    const some = mine.filter((cell) => colors.has(cell));
    if (isNew && some.length === 0) return now;
    const with_ = isNew
      ? {
          ...now,
          things: [{ id, drawn: SQUARES, look: true as const }, ...now.things],
        }
      : now;
    const painted = setOn(with_, k, {
      [keyOf(id, "shown")]: 1,
      ...Object.fromEntries(
        mine.map((cell) => [
          squareKey(id, grid, cell),
          colors.get(cell) ?? null,
        ]),
      ),
    });
    return squaresOf(flatOf(painted, k), id).length === 0
      ? takeOff(painted, k, id)
      : painted;
  };
  return on(
    on(look, 0, "tints", next.tints),
    last(look),
    "after",
    next.ending?.tints,
  );
}

/** `next` on a puzzle's look. With `at`, only what is pointed at changes, whatever else `next` says. */
export function layDescribed(
  look: Look | undefined,
  next: DescribedLook,
  grid: Grid,
  at: PointedAt | null = null,
): Look {
  const now = look ?? BARE;
  if (at?.part !== undefined) return layPart(now, next, at.part);
  if (at?.squares !== undefined) return laySquares(now, next, at.squares, grid);
  return layAll(now, next, grid);
}

// ---- Saying what was described

/** What of a look a description made, for asking about it again. Null for none. */
export function describedOf(
  look: Look | undefined,
  grid: Grid,
): DescribedLook | null {
  if (look === undefined) return null;
  const made = look.things.filter(isMade);
  if (made.length === 0) return null;
  const end = last(look);
  const [start, final] = [flatOf(look, 0), flatOf(look, end)];
  const thing = (of: Made): LookThing | undefined =>
    made.find(({ id }) => id === MADE[of]);
  const base = thing("pattern");
  const daysOn = (flat: typeof start): readonly string[] => {
    const colors = readOf(flat, MADE.pattern, "colors");
    return isColors(colors) ? colors.day : [];
  };
  const tints = (
    flat: typeof start,
    of: "tints" | "after",
  ): DescribedTint[] => {
    const by = new Map<string, string[]>();
    if (isThere(flat, MADE[of]))
      for (const [key, color] of squaresOf(flat, MADE[of])) {
        const { row, col } = squareOfKey(key)!;
        by.set(color, [...(by.get(color) ?? []), `${row}/${col}`]);
      }
    return [...by].map(([color, squares]) => ({ color, where: { squares } }));
  };
  const [before, after] = [tints(start, "tints"), tints(final, "after")];
  const colors = daysOn(start);
  const ground = daysOn(final)[0];
  const over = thing("spread");
  const lit = litOf(final);
  const came = new Set(look.boards[end]!.came);
  const steps = stepsOn(look, grid);
  const ending: DescribedEnding = {
    ...(ground !== undefined && ground !== colors[0] && { ground }),
    ...(over?.pattern !== undefined &&
      isThere(final, over.id) && {
        spread: {
          parts: over.pattern.parts.map(({ id }) => id),
          strength: readOf<number>(final, over.id, "strength"),
        },
      }),
    ...(after.length > 0 && { tints: after }),
    ...(came.has(STEP_OF.dark) && { dark: true as const }),
    ...(came.has(STEP_OF.hidden) && { hidden: true as const }),
    ...(came.has(STEP_OF.line) &&
      lit?.line !== undefined && { lines: [lit.line] }),
    steps,
  };
  const hasEnding = steps.length > 0 || Object.keys(ending).length > 1;
  return {
    ...(base?.name !== undefined && { name: base.name }),
    pattern: base?.pattern ?? null,
    colors: base?.pattern === undefined ? [] : [...colors],
    ...(before.length > 0 && { tints: before }),
    ...(hasEnding && { ending }),
  };
}

/** The ending's changes as steps, in the order they begin. */
function stepsOn(look: Look, grid: Grid): DescribedStep[] {
  const end = last(look);
  const ms = timeOf(look, end, grid);
  const { comes = {} } = look.boards[end]!;
  const steps: DescribedStep[] = [];
  const names = Object.entries(STEP_OF) as [
    Exclude<DescribedChange, "wait">,
    string,
  ][];
  const spans = names
    .flatMap(([what, of]) => {
      if (!changesTo(look, end, grid).some((change) => change.of === of))
        return [];
      const when = comes[`${of}/when`] as Part | undefined;
      const way = (comes[`${of}/way`] ??
        (what === "pattern"
          ? look.things.find(({ id }) => id === of)?.pattern?.from
          : undefined)) as DescribedStep["way"] | undefined;
      return [
        { what, way, from: (when?.[0] ?? 0) * ms, to: (when?.[1] ?? 1) * ms },
      ];
    })
    .sort((a, b) => a.from - b.from);
  let [from, until] = [0, 0];
  for (const [i, span] of spans.entries()) {
    const together = i > 0 && Math.abs(span.from - from) < 1;
    if (!together && span.from - until > 1)
      steps.push({ what: "wait", ms: Math.round(span.from - until) });
    steps.push({
      what: span.what,
      ms: Math.max(1, Math.round(span.to - span.from)),
      ...(span.way !== undefined && { way: span.way }),
      ...(together && { together }),
    });
    from = span.from;
    until = Math.max(until, span.to);
  }
  return steps;
}
