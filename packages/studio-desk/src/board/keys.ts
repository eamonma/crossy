// The Studio grid's key map (design/studio/GRID.md section 9). Ordered: the first binding that answers
// wins, so Escape closes what is open before it starts a rebus. Every cursor move goes through the
// engine's navigation, and letters, Tab, Space and Backspace are solving's own map (keyEffect of @crossy/typing)
// under the same preferences, so the two cannot drift. This map adds what solving has no word for.
import { getNextCell } from "@crossy/engine";
import type { Direction, Grid, Toward } from "@crossy/engine";
import type { KeyInput, KeyMap } from "@crossy/typing";
import { colOf, rowOf } from "../squares";
import { keyEffect } from "@crossy/typing";
import type { InputEnv, Mutation } from "@crossy/typing";
import type { NavigationPrefs } from "@crossy/engine";
import { openRebus } from "@crossy/typing";
import type { RebusEntry } from "@crossy/typing";
import { rebusKeyEffect } from "@crossy/typing";
import type { GridSlices, SessionState } from "../contracts";
import type { Refused, StudioIntent } from "./intents";
import { lockedSquares, locksInTheWay } from "./locks";

export interface KeyContext {
  readonly slices: GridSlices;
  readonly session: SessionState;
  /** The rebus being composed. */
  readonly rebus: RebusEntry | null;
  /** False while the puzzle is open for reading only: moves work and changes do not. */
  readonly editable: boolean;
  readonly prefs: NavigationPrefs;
  /** The key is held down and repeating. */
  readonly repeat: boolean;
}
type Intents = readonly StudioIntent[];
const refuse = (why: Refused): Intents => [{ type: "refuse", why }];
const READ_ONLY = refuse("readOnly");

const NONE: ReadonlySet<number> = new Set();

/** The grid as solving's keys see it: a square that is not part of the grid stops them too. */
const solvingGrid = ({
  cols,
  rows,
  blocks,
  voids,
}: GridSlices["pattern"]): Grid =>
  voids === undefined || voids.size === 0
    ? { cols, rows, blocks }
    : { cols, rows, blocks: new Set([...blocks, ...voids]) };

/** The board as solving's key map reads it. */
export function solvingEnv(ctx: KeyContext): InputEnv {
  return {
    grid: solvingGrid(ctx.slices.pattern),
    filled: new Set(ctx.slices.letters.keys()),
    selection: { cell: ctx.session.cursor, direction: ctx.session.direction },
    frozen: !ctx.editable,
    prefs: ctx.prefs,
  };
}

/** Solving's writes, as the Studio's commands. */
export const writes = (mutations: readonly Mutation[]): StudioIntent[] =>
  mutations.map((m) => ({
    type: "run",
    command:
      m.type === "placeLetter"
        ? { type: "fill", squares: [m.cell], values: [m.value] }
        : { type: "clear", squares: [m.cell] },
  }));

/** A lock stops this change: the letter there is another one, or it was to go. */
const isKept = ({ slices }: KeyContext, change: Mutation): boolean =>
  lockedSquares(slices).has(change.cell) &&
  (change.type === "clearCell" ||
    slices.letters.get(change.cell) !== change.value);

const isBlack = ({ slices, session }: KeyContext) =>
  slices.pattern.blocks.has(session.cursor);

const isOutside = ({ slices, session }: KeyContext): boolean =>
  slices.pattern.voids?.has(session.cursor) === true;

/** One square along an axis. Unlike solving's, it stops on black squares: a square the cursor
 * cannot stand on is one the keyboard cannot take out. */
const stepFrom = (
  { slices }: KeyContext,
  from: number,
  direction: Direction,
  toward: Toward,
): number => {
  const { cols, rows, voids } = slices.pattern;
  return getNextCell(
    { cols, rows, blocks: voids ?? NONE },
    direction,
    from,
    toward,
  );
};

const arrow = (key: string, direction: Direction, toward: Toward) => ({
  key,
  run(ctx: KeyContext, e: KeyInput): Intents {
    const { area, cursor, direction: facing } = ctx.session;
    if (e.shiftKey) {
      const focus = area?.focus ?? cursor;
      return [
        {
          type: "selectArea",
          anchor: area?.anchor ?? cursor,
          focus: nudge(ctx.slices.shape, focus, direction, toward),
        },
      ];
    }
    // Across the entry it turns; a black square has no entry to turn in, so there it moves.
    if (direction !== facing && !isBlack(ctx))
      return [{ type: "move", to: cursor, direction }];
    return [
      {
        type: "move",
        to: stepFrom(ctx, cursor, direction, toward),
        direction,
      },
    ];
  },
});

/** One square over, held at the grid's edge. An area is a shape on the page, not a path through
 * entries, so what the squares hold does not matter to it. */
function nudge(
  shape: GridSlices["shape"],
  square: number,
  direction: Direction,
  toward: Toward,
): number {
  const by = toward === "forward" ? 1 : -1;
  const clamp = (n: number, length: number) =>
    Math.min(length - 1, Math.max(0, n));
  const across = direction === "across" ? by : 0;
  const col = clamp(colOf(shape, square) + across, shape.cols);
  const row = clamp(rowOf(shape, square) + by - across, shape.rows);
  return row * shape.cols + col;
}

/** Command on a Mac, Control elsewhere. Neither is asked for by platform: both work on both. */
const withMod = (letter: string) => (e: KeyInput) =>
  (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === letter;

const entryEnd = (key: string, end: 0 | -1) => ({
  key,
  run({ slices, session }: KeyContext): Intents | null {
    const to = slices.structure
      .entryAt(session.cursor, session.direction)
      ?.squares.at(end);
    return to === undefined ? null : [{ type: "move", to }];
  },
});

const clear = (key: string) => ({
  key,
  run(ctx: KeyContext, e: KeyInput): Intents | null {
    const { area, cursor } = ctx.session;
    // With Shift it is a command: clear, and keep what crossing entries use.
    if (e.shiftKey) return null;
    if (!ctx.editable) return READ_ONLY;
    if (area !== null) {
      const { squares } = area;
      return squares.some((square) => ctx.slices.letters.has(square))
        ? [{ type: "run", command: { type: "clear", squares } }]
        : refuse("noLetters");
    }
    return isBlack(ctx)
      ? [{ type: "run", command: { type: "removeBlock", squares: [cursor] } }]
      : null;
  },
});

const menuFor = ({ session }: KeyContext): Intents => [
  {
    type: "openMenu",
    squares: session.area?.squares ?? [session.cursor],
    at: null,
  },
];

const startRebus = (key: string) => ({
  key,
  run(ctx: KeyContext): Intents | null {
    const { cursor } = ctx.session;
    if (!ctx.editable || isBlack(ctx)) return null;
    const value = ctx.slices.letters.get(cursor) ?? null;
    return [{ type: "rebus", entry: openRebus(cursor, value) }];
  },
});

export const studioKeys: KeyMap<KeyContext, StudioIntent> = [
  // An open rebus takes the plain keys first.
  {
    key: (e) => !e.ctrlKey && !e.metaKey && !e.altKey,
    run(ctx, e) {
      const { rebus, slices, session } = ctx;
      if (rebus === null) return null;
      // A held Backspace empties the entry and stops there, so it never runs on into the grid (R15).
      const erasing = e.key === "Backspace" || e.key === "Delete";
      if (erasing && ctx.repeat && rebus.letters === "") return [];
      const effect = rebusKeyEffect(
        solvingEnv(ctx),
        slices.letters,
        rebus,
        e.key,
        e.shiftKey,
      );
      if (effect === null) return null;
      const { cell: to, direction } = effect.selection;
      const moved = to !== session.cursor || direction !== session.direction;
      return [
        ...writes(effect.mutations),
        { type: "rebus", entry: effect.entry, refused: effect.full === true },
        ...(moved ? [{ type: "move", to, direction } as const] : []),
      ];
    },
  },
  {
    key: "Escape",
    run: ({ session }) =>
      session.trying === null ? null : [{ type: "stopTrying" }],
  },
  {
    key: "Escape",
    run: ({ session }) =>
      session.area === null ? null : [{ type: "clearArea" }],
  },
  startRebus("Escape"),
  startRebus("Insert"),

  arrow("ArrowLeft", "across", "backward"),
  arrow("ArrowRight", "across", "forward"),
  arrow("ArrowUp", "down", "backward"),
  arrow("ArrowDown", "down", "forward"),
  entryEnd("Home", 0),
  entryEnd("End", -1),

  {
    key: withMod("a"),
    run: ({ slices: { shape } }) => [
      {
        type: "selectArea",
        anchor: 0,
        focus: shape.cols * shape.rows - 1,
      },
    ],
  },
  {
    key: withMod("z"),
    run: (_, e) => [{ type: e.shiftKey ? "redo" : "undo" }],
  },

  { key: "ContextMenu", run: menuFor },
  { key: "F10", run: (ctx, e) => (e.shiftKey ? menuFor(ctx) : null) },

  {
    key: ".",
    run(ctx) {
      const { cursor, direction, area } = ctx.session;
      if (!ctx.editable) return READ_ONLY;
      const { blocks, voids } = ctx.slices.pattern;
      if (area !== null) {
        const inside = area.squares.filter((s) => voids?.has(s) !== true);
        if (inside.length === 0) return refuse("outside");
        const type = inside.every((s) => blocks.has(s))
          ? "removeBlock"
          : "addBlock";
        return [{ type: "run", command: { type, squares: inside } }];
      }
      if (isOutside(ctx)) return refuse("outside");
      const squares = [cursor];
      if (isBlack(ctx))
        return [{ type: "run", command: { type: "removeBlock", squares } }];
      const add = { type: "addBlock", squares } as const;
      // A lock keeps it out: ask all the same, for the reason, and stay.
      if (locksInTheWay(ctx.slices, squares).size > 0)
        return [{ type: "run", command: add }];
      const to = stepFrom(ctx, cursor, direction, "forward");
      return [
        { type: "run", command: add },
        { type: "move", to },
      ];
    },
  },
  clear("Backspace"),
  clear("Delete"),

  // Tab leaves a black square for the next open one; solving's Tab starts from an entry.
  {
    key: "Tab",
    run(ctx, e) {
      if (!isBlack(ctx)) return null;
      const { cursor } = ctx.session;
      const toward = e.shiftKey ? "backward" : "forward";
      const grid = solvingGrid(ctx.slices.pattern);
      return [
        { type: "move", to: getNextCell(grid, "across", cursor, toward) },
      ];
    },
  },
  // Letters, digits, Tab, Space and Backspace, as in solving.
  {
    key: (e) =>
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !(e.shiftKey && (e.key === "Backspace" || e.key === "Delete")),
    run(ctx, e) {
      const env = solvingEnv(ctx);
      const effect = keyEffect(env, e.key, e.shiftKey);
      if (effect === null) return null;
      // Frozen, a key that would write gives back the very same place.
      if (!ctx.editable && effect.selection === env.selection) return READ_ONLY;
      if (isBlack(ctx)) return refuse("black");
      if (isOutside(ctx) && e.key !== "Tab") return refuse("outside");
      const { cell: to, direction } = effect.selection;
      const change = writes(effect.mutations);
      // A lock keeps it out: ask all the same, for the reason, and stay on that letter.
      const kept = effect.mutations.find((one) => isKept(ctx, one));
      if (kept !== undefined && kept.cell === ctx.session.cursor) return change;
      return [...change, { type: "move", to, direction }];
    },
  },
];
