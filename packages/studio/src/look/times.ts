// What happens between two boards, and how long it takes where a maker has not said. It is written out whole into what
// is published, so a change of taste here never changes a puzzle that is out.
import type { Part, Way } from "@crossy/protocol/boards";
import type {
  LitLetters,
  Look,
  LookThing,
  StudioDocument,
} from "@crossy/protocol/studio";
import { lettersOf } from "../letters";
import { equal, flatOf, litOf, near, readOf, squaresOf } from "./flat";
import { BOARD, keyOf } from "./keys";
import type { Own } from "./keys";
import { SQUARES, drawOn, isDrawing, isTraveler } from "./kit";
import { MOST } from "./rules";

export type What =
  | "comes"
  | "goes"
  | "moves"
  | "recolors"
  | "squares"
  | "shifts"
  | "fades"
  | "dark"
  | "light"
  | "lettersGo"
  | "lettersCome"
  | "lit"
  | "unlit";
export interface Change {
  /** A thing's id, or `board/dark`, `board/hidden` or `board/lit`. */
  readonly of: string;
  /** Null for what happens to the board itself. */
  readonly thing: LookThing | null;
  readonly what: What;
  readonly ms: number;
  /** How much of that it is coming, before it goes its own way. */
  readonly coming: number;
}

const TAKES = {
  comes: 1_800,
  goes: 1_000,
  recolors: 1_400,
  shifts: 1_000,
  fades: 800,
  squares: 1_200,
  dark: 900,
  letters: 500,
  unlit: 500,
  eachLetter: 240,
  litLeast: 900,
  litMost: 4_200,
} as const;
/** The last board is seen before the finish comes over it. */
export const LAST_HOLD = 800;

/** How many letters of it shine. */
export const litCount = (lit: LitLetters | null): number => {
  if (lit === null) return 0;
  const all = lit.squares?.length ?? lettersOf(lit.line ?? "").length;
  return Math.min(all, lit.upTo ?? all);
};
const isSameLine = (a: LitLetters, b: LitLetters): boolean =>
  a.line === b.line && equal(a.squares?.join() ?? "", b.squares?.join() ?? "");

type Grid = StudioDocument["grid"];

function changeOf(thing: LookThing, a: Own, b: Own, grid: Grid): Change | null {
  const { id, drawn } = thing;
  const two = (property: string): readonly [number, number] => [
    readOf<number>(a, id, property),
    readOf<number>(b, id, property),
  ];
  const [was, is] = two("shown");
  if (was <= 0 && is <= 0) return null;
  const change = (what: What, ms: number, coming = 0): Change => ({
    of: id,
    thing,
    what,
    ms,
    coming,
  });
  if (drawn === SQUARES) {
    if (is <= 0) return change("goes", TAKES.goes);
    const before = was > 0 ? squaresOf(a, id) : [];
    const after = squaresOf(b, id);
    return String(before) !== String(after) && !sameSquares(before, after)
      ? change("squares", TAKES.squares)
      : was > 0 && !near(...two("strength"))
        ? change("fades", TAKES.fades)
        : null;
  }
  const own = isDrawing(drawn) ? drawOn(drawn, grid)!.ms : 0;
  // Part of the way takes part of the time.
  const part = Math.abs(is - was);
  if (isTraveler(drawn) && is > was) return change("comes", own * part);
  const [low, high] = two("state");
  // What was not there comes as it is at first, and goes its way then.
  const moves = isTraveler(drawn)
    ? 0
    : own * Math.abs(high - (was <= 0 ? 0 : low));
  if (is > was && !near(is, was)) {
    const coming = TAKES.comes * part;
    return change("comes", coming + moves, coming);
  }
  if (is < was && !near(is, was)) return change("goes", TAKES.goes * part);
  if (moves > 0) return change("moves", moves);
  const differs = (property: string): boolean =>
    !equal(readOf(a, id, property), readOf(b, id, property));
  if (differs("colors")) return change("recolors", TAKES.recolors);
  if (differs("frame")) return change("shifts", TAKES.shifts);
  return differs("strength") ? change("fades", TAKES.fades) : null;
}
const sameSquares = (
  a: readonly (readonly [string, string])[],
  b: readonly (readonly [string, string])[],
): boolean => {
  const of = new Map(a);
  return a.length === b.length && b.every(([key, c]) => of.get(key) === c);
};

/** What happens on the way to board `k`, the longest first. */
export function changesTo(
  look: Look,
  k: number,
  grid: Grid,
): readonly Change[] {
  if (k === 0) return [];
  const [a, b] = [flatOf(look, k - 1), flatOf(look, k)];
  const found = look.things.flatMap(
    (thing) => changeOf(thing, a, b, grid) ?? [],
  );
  const board = (property: string, what: What, ms: number): void => {
    found.push({
      of: keyOf(BOARD, property),
      thing: null,
      what,
      ms,
      coming: 0,
    });
  };
  const [light, dark] = [a, b].map((flat) =>
    readOf<number>(flat, BOARD, "dark"),
  ) as [number, number];
  if (!near(light, dark))
    board(
      "dark",
      dark > light ? "dark" : "light",
      TAKES.dark * Math.abs(dark - light),
    );
  const hidden = readOf<boolean>(b, BOARD, "hidden");
  if (readOf<boolean>(a, BOARD, "hidden") !== hidden)
    board("hidden", hidden ? "lettersGo" : "lettersCome", TAKES.letters);
  const [was, is] = [litOf(a), litOf(b)];
  if (!equal(was, is)) {
    const goesOn = was !== null && is !== null && isSameLine(was, is);
    const more = Math.abs(litCount(is) - (goesOn ? litCount(was) : 0));
    board(
      "lit",
      is === null ? "unlit" : "lit",
      is === null
        ? TAKES.unlit
        : Math.min(
            TAKES.litMost,
            Math.max(TAKES.litLeast, TAKES.eachLetter * more),
          ),
    );
  }
  return found.sort((x, y) => y.ms - x.ms);
}

/** The order things happen in by themselves: the light, then what is there, then what comes, then letters. */
const TURN: Readonly<Record<What, number>> = {
  dark: 0,
  light: 0,
  lettersGo: 0,
  unlit: 0,
  goes: 1,
  moves: 1,
  recolors: 1,
  shifts: 1,
  fades: 1,
  squares: 2,
  comes: 3,
  lettersCome: 4,
  lit: 5,
};
/** What travels sets out while the rest is still changing. */
const turnOf = ({ what, thing }: Change): number =>
  thing !== null && isTraveler(thing.drawn) ? 1 : TURN[what];
function byThemselves(changes: readonly Change[]): {
  readonly ms: number;
  readonly at: ReadonlyMap<string, Part>;
} {
  const at = new Map<string, Part>();
  let ms = 0;
  for (let turn = 0; turn <= 5; turn += 1) {
    const mine = changes.filter((change) => turnOf(change) === turn);
    // What comes, comes one after another. The rest of a turn is all at once.
    let long = 0;
    for (const change of mine) {
      const from = turn === 3 ? ms + long : ms;
      at.set(change.of, [from, from + change.ms]);
      long = turn === 3 ? long + change.ms : Math.max(long, change.ms);
    }
    ms += long;
  }
  return { ms, at };
}

/** How long board `k` takes to come. */
export function timeOf(look: Look, k: number, grid: Grid): number {
  if (k === 0) return 0;
  const changes = changesTo(look, k, grid);
  if (changes.length === 0) return 0;
  return (
    look.boards[k]!.ms ??
    Math.min(MOST.ms - LAST_HOLD, byThemselves(changes).ms)
  );
}
/** When each change begins and ends, in parts of that time. */
export function spansOf(
  look: Look,
  k: number,
  grid: Grid,
): Readonly<Record<string, Part>> {
  const changes = changesTo(look, k, grid);
  const { ms, at } = byThemselves(changes);
  const { comes = {} } = look.boards[k]!;
  return Object.fromEntries(
    changes.map(({ of }) => {
      const [from, to] = at.get(of)!;
      const said = comes[`${of}/when`] as Part | undefined;
      return [of, said ?? [from / ms, to / ms]];
    }),
  );
}

/** The ways something can come or go, the usual one first. One that has no choice has none. */
export function waysFor({ thing, what }: Change): readonly Way[] {
  if (thing === null || !["comes", "goes", "squares"].includes(what)) return [];
  if (isTraveler(thing.drawn)) return [];
  const usual = usualWay(thing, what);
  return [
    usual,
    ...(["scatter", "centre", "top", "left", "once"] as const).filter(
      (way) => way !== usual,
    ),
  ];
}
const usualWay = ({ drawn }: LookThing, what: What): Way =>
  what === "squares"
    ? "left"
    : what === "goes" || drawn === "flowers"
      ? "once"
      : "top";
export const wayOf = (
  look: Look,
  k: number,
  { of, thing, what }: Change,
): Way =>
  (look.boards[k]!.comes?.[`${of}/way`] as Way | undefined) ??
  (thing === null || isTraveler(thing.drawn) ? "once" : usualWay(thing, what));

/** How long a board stays once it is there. */
export const holdOf = (look: Look, k: number): number =>
  look.boards[k]!.hold ?? (k === look.boards.length - 1 ? LAST_HOLD : 0);
/** When board `k` is all there. */
export function startOf(look: Look, k: number, grid: Grid): number {
  let ms = 0;
  for (let j = 1; j <= k; j += 1) {
    ms += timeOf(look, j, grid);
    if (j < k) ms += holdOf(look, j);
  }
  return ms;
}
/** All of it, the last board's own time too. 0 where the puzzle has no ending. */
export function lengthOf(look: Look, grid: Grid): number {
  const last = look.boards.length - 1;
  const changes = look.boards.some(
    (_, k) => changesTo(look, k, grid).length > 0,
  );
  return changes ? startOf(look, last, grid) + holdOf(look, last) : 0;
}
