// Every change a maker can make to a look. Each gives the whole look again, for the command `setLook`, and what changed
// is told by its addresses. A change holds from its board on, until a later board that was changed for itself.
import { LIMITS as PLAYED } from "@crossy/boards";
import type { Colors, Part, Way } from "@crossy/protocol/boards";
import type {
  LitLetters,
  Look,
  LookBoard,
  LookThing,
  LookValue,
  StudioDocument,
} from "@crossy/protocol/studio";
import {
  equal,
  flatOf,
  isColors,
  isThere,
  keysApart,
  litOf,
  read,
  readOf,
} from "./flat";
import { BARE, BOARD, isOf, keyOf, ofKey, squareOfKey } from "./keys";
import type { Own } from "./keys";
import {
  SQUARES,
  colorNames,
  colorsNamed,
  drawOn,
  isTraveler,
  mixed,
  recipeOf,
} from "./kit";
import { changesTo, litCount, spansOf, timeOf } from "./times";

type Grid = StudioDocument["grid"];
type Comes = NonNullable<LookBoard["comes"]>;

const withBoard = (look: Look, k: number, to: Partial<LookBoard>): Look => ({
  ...look,
  boards: look.boards.map((board, i) =>
    i === k ? { ...board, ...to } : board,
  ),
});
const without = <T>(
  all: Readonly<Record<string, T>> | undefined,
  gone: (key: string) => boolean,
): Record<string, T> =>
  Object.fromEntries(Object.entries(all ?? {}).filter(([key]) => !gone(key)));
/** The board with no time of its own, and no part of it said. The ways things come stay. */
function timeless(board: LookBoard): LookBoard {
  const next = { ...board, comes: without(board.comes, (key) => !isWay(key)) };
  delete next.ms;
  return next;
}
const isWay = (key: string): boolean => key.endsWith("/way");

/** The keys of these things taken off every board. */
const forget = (look: Look, gone: (id: string) => boolean): Look => ({
  ...look,
  things: look.things.filter(({ id }) => !gone(id)),
  boards: look.boards.map((board) => ({
    ...board,
    own: without(board.own, (key) => gone(ofKey(key))),
    comes: without(board.comes, (key) => gone(ofKey(key))),
  })),
});
/** Something no board has any more is forgotten. */
function swept(look: Look): Look {
  const flats = look.boards.map((_, k) => flatOf(look, k));
  const on = new Set(
    look.things.flatMap(({ id }) =>
      flats.some((flat) => isThere(flat, id)) ? [id] : [],
    ),
  );
  return on.size === look.things.length
    ? look
    : forget(look, (id) => id !== BOARD && !on.has(id));
}

// ---- What is on a board

/** A change to one board. Changed back to what the board before has, it is no change. */
export function setOn(look: Look, k: number, changes: Own): Look {
  const before = k === 0 ? {} : flatOf(look, k - 1);
  const board = look.boards[k]!;
  const own: Record<string, LookValue> = { ...board.own };
  for (const [key, value] of Object.entries(changes))
    if (equal(read(before, key), value)) delete own[key];
    else own[key] = value;
  return cameWith(
    withBoard(look, k, { own }),
    k,
    (board.came ?? []).filter((key) => !Object.hasOwn(changes, key)),
  );
}
/** The board's own light, letters and line that came with the look: these, and no others. */
export function cameWith(look: Look, k: number, keys: readonly string[]): Look {
  const { came, ...board } = look.boards[k]!;
  if (String(came ?? []) === String(keys)) return look;
  return {
    ...look,
    boards: look.boards.map((one, i) =>
      i === k ? { ...board, ...(keys.length > 0 && { came: [...keys] }) } : one,
    ),
  };
}
/** Something put on a board, over the rest, as it is from there on. */
export function putOn(
  look: Look,
  k: number,
  thing: LookThing,
  more: Readonly<Record<string, LookValue>> = {},
): Look {
  const known = look.things.some(({ id }) => id === thing.id);
  const [usual] = colorNames(thing.drawn);
  const said = {
    shown: 1,
    ...(!known && usual !== undefined && { colors: usual }),
    ...more,
  };
  return setOn(
    known ? look : { ...look, things: [...look.things, thing] },
    k,
    Object.fromEntries(
      Object.entries(said).map(([property, value]) => [
        keyOf(thing.id, property),
        value,
      ]),
    ),
  );
}
/** Off this board, and off those after it that never said otherwise. */
export const takeOff = (look: Look, k: number, id: string): Look =>
  swept(setOn(look, k, { [keyOf(id, "shown")]: 0 }));

/** What was changed on this board, of one thing (`river`) or one thing about it (`board/lit`). */
export const changedOn = (
  look: Look,
  k: number,
  of: string,
): readonly string[] =>
  k === 0
    ? []
    : Object.keys(look.boards[k]!.own ?? {}).filter((key) => isOf(key, of));
/** This board follows the one before again, in one thing or one thing about it. */
export function followAgain(look: Look, k: number, of: string): Look {
  const mine = new Set(changedOn(look, k, of));
  return mine.size === 0
    ? look
    : swept(
        withBoard(look, k, {
          own: without(look.boards[k]!.own, (key) => mine.has(key)),
        }),
      );
}
/** What was changed on this board is as good for the one before, which this one follows again. */
export function useBefore(look: Look, k: number, of: string): Look {
  const { own = {} } = look.boards[k]!;
  const mine = changedOn(look, k, of);
  return mine.length === 0
    ? look
    : followAgain(
        setOn(
          look,
          k - 1,
          Object.fromEntries(mine.map((key) => [key, own[key]!])),
        ),
        k,
        of,
      );
}
/** A thing put at another height: 0 is the lowest of all. It is so on every board. */
export function putAt(look: Look, id: string, to: number): Look {
  const thing = look.things.find((one) => one.id === id);
  if (thing === undefined) return look;
  const things = look.things.filter((one) => one !== thing);
  things.splice(to, 0, thing);
  return { ...look, things };
}
export const nameThing = (look: Look, id: string, name: string): Look => ({
  ...look,
  things: look.things.map((thing) => {
    if (thing.id !== id) return thing;
    const { name: _was, ...rest } = thing;
    void _was;
    return name === "" ? rest : { ...rest, name };
  }),
});

// ---- A ready-made look

/** A look put on, in place of the one before. What the maker put there stays, and lies over it. */
export function dress(look: Look | undefined, wears: string): Look {
  const bare = undress(look ?? BARE);
  const { things, first, last } = recipeOf(wears);
  const [colors] = colorNames(things[0]!);
  const end = bare.boards.length - 1;
  const all: Look = {
    ...bare,
    wears,
    things: [
      ...things.map((id): LookThing => ({ id, drawn: id, look: true })),
      // One the maker put on can have the name that the look's own has.
      ...bare.things,
    ],
  };
  const on = (ids: readonly string[], property: string, value: LookValue) =>
    Object.fromEntries(ids.map((id) => [keyOf(id, property), value]));
  // The colors are of the whole look, and so are said at once for what comes only at the end.
  const start = setOn(all, 0, {
    ...on(first, "shown", 1),
    ...on(things, "colors", colors!),
  });
  return setOn(start, end, {
    ...on(
      things.filter((id) => !first.includes(id)),
      "shown",
      1,
    ),
    ...Object.fromEntries(
      Object.entries(last)
        .filter(([id]) => !isTraveler(id))
        .map(([id, state]) => [keyOf(id, "state"), state]),
    ),
  });
}
export function undress(look: Look): Look {
  const came = new Set(
    look.things.flatMap(({ id, look }) => (look ? [id] : [])),
  );
  const { wears: _was, ...rest } = forget(look, (id) => came.has(id));
  void _was;
  return {
    ...rest,
    boards: rest.boards.map(({ came = [], ...board }) =>
      came.length === 0
        ? board
        : {
            ...board,
            own: without(board.own, (key) => came.includes(key)),
            comes: without(board.comes, (key) =>
              came.some((of) => isOf(key, of)),
            ),
          },
    ),
  };
}
/** What came with the look is another color, on this board and from there on, and so is what comes later. */
export const recolor = (look: Look, k: number, colors: string): Look =>
  setOn(
    look,
    k,
    Object.fromEntries(
      look.things
        .filter((thing) => thing.look)
        .map(({ id }) => [keyOf(id, "colors"), colors]),
    ),
  );

// ---- The boards themselves

const isEnd = (look: Look, k: number): boolean =>
  k <= 0 || k >= look.boards.length - 1;
export const hasRoom = (look: Look): boolean =>
  look.boards.length < PLAYED.boards;
const insert = <T>(list: readonly T[], at: number, one: T): T[] => [
  ...list.slice(0, at),
  one,
  ...list.slice(at),
];

/** A board like this one, after it. A copy of the last goes before it, since the last stays last. */
export function copyBoard(look: Look, k: number, id: string): Look {
  if (!hasRoom(look)) return look;
  const last = k === look.boards.length - 1;
  if (!last) return { ...look, boards: insert(look.boards, k + 1, { id }) };
  const { id: lastId, hold, ...all } = look.boards[k]!;
  return {
    ...look,
    boards: [
      ...look.boards.slice(0, k),
      { ...all, id },
      { id: lastId, ...(hold !== undefined && { hold }) },
    ],
  };
}
/** The others look as they did: what this board brought stays on the ones after it. */
export function takeAway(look: Look, k: number): Look {
  if (isEnd(look, k)) return look;
  const { own } = look.boards[k]!;
  const next = look.boards[k + 1]!;
  const before = flatOf(look, k - 1);
  const merged = { ...own, ...next.own };
  return swept({
    ...look,
    boards: look.boards.flatMap((board, i) =>
      i === k
        ? []
        : i === k + 1
          ? [
              {
                ...next,
                own: without(merged, (key) =>
                  equal(read(before, key), merged[key]!),
                ),
                comes: without(next.comes, (key) => !isWay(key)),
              },
            ]
          : [board],
    ),
  });
}
/** What is different from one board to another, as changes. */
const difference = (from: Own, to: Own): Record<string, LookValue> =>
  Object.fromEntries(keysApart(from, to).map((key) => [key, read(to, key)]));
/** A board moved looks as it did where it lands, and so do the rest. */
export function moveBoard(look: Look, from: number, to: number): Look {
  if (from === to || isEnd(look, from) || isEnd(look, to)) return look;
  const all = look.boards.map((board, k) => ({ board, flat: flatOf(look, k) }));
  const [one] = all.splice(from, 1);
  const next = insert(all, to, one!);
  return {
    ...look,
    boards: next.map(({ board, flat }, k) =>
      k === 0
        ? board
        : {
            ...board,
            own: difference(next[k - 1]!.flat, flat),
            comes: without(board.comes, (key) => !isWay(key)),
          },
    ),
  };
}

// ---- How one becomes the next

export const setTime = (look: Look, k: number, ms: number): Look =>
  withBoard(look, k, { ms });
export const setHold = (look: Look, k: number, hold: number): Look =>
  withBoard(look, k, { hold });
const setComes = (look: Look, k: number, comes: Comes): Look =>
  withBoard(look, k, { comes: { ...look.boards[k]!.comes, ...comes } });
export const setWay = (look: Look, k: number, of: string, way: Way): Look =>
  setComes(look, k, { [`${of}/way`]: way });
/** When one change happens. Once one is said by hand, the time all of it takes is as it is. */
export const setWhen = (
  look: Look,
  k: number,
  of: string,
  when: Part,
  grid: Grid,
): Look =>
  setTime(
    setComes(look, k, { [`${of}/when`]: when }),
    k,
    Math.round(timeOf(look, k, grid)),
  );
/** As long as it takes by itself. */
export const usualTimes = (look: Look, k: number): Look => ({
  ...look,
  boards: look.boards.map((board, i) => (i === k ? timeless(board) : board)),
});
export const isTimed = ({ boards }: Look, k: number): boolean =>
  boards[k]!.ms !== undefined ||
  Object.keys(boards[k]!.comes ?? {}).some((key) => !isWay(key));

const clamp = (n: number): number => Math.min(1, Math.max(0, n));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const gentle = (u: number): number =>
  u < 0.5 ? 4 * u ** 3 : 1 - 4 * (1 - u) ** 3;
const short = (n: number): number => Math.round(n * 1e4) / 1e4;

function colorsBetween(
  drawn: string,
  a: LookValue,
  b: LookValue,
  t: number,
): LookValue {
  const listed = (value: LookValue): Colors | null =>
    isColors(value)
      ? value
      : colorsNamed(
          drawn,
          typeof value === "string" ? value : (colorNames(drawn)[0] ?? ""),
        );
  const [x, y] = [listed(a), listed(b)];
  if (equal(a, b) || x === null || y === null) return b;
  const mix = (from: readonly string[], to: readonly string[]): string[] =>
    from.map((color, i) => mixed(color, to[i] ?? color, t));
  return { day: mix(x.day, y.day), night: mix(x.night, y.night) };
}

/** What is there `p` of the way to board `k`, as a board of its own. A letter or a colored square is there or it is
 * not, so each is by then whatever it is nearer to. */
function between(look: Look, k: number, p: number, grid: Grid): Own {
  const [a, b] = [flatOf(look, k - 1), flatOf(look, k)];
  const spans = spansOf(look, k, grid);
  const flat: Record<string, LookValue> = { ...a };
  const changes = changesTo(look, k, grid);
  // What makes no difference to be seen is as it will be.
  for (const key of keysApart(a, b))
    if (!changes.some(({ of }) => isOf(key, of))) flat[key] = read(b, key);
  for (const { of, thing, coming, ms } of changes) {
    const [from, to] = spans[of]!;
    const q =
      to <= from ? (p >= from ? 1 : 0) : clamp((p - from) / (to - from));
    const keys = keysApart(a, b).filter((key) => isOf(key, of));
    if (q <= 0) continue;
    if (q >= 1) {
      for (const key of keys) flat[key] = read(b, key);
      continue;
    }
    if (thing === null) {
      if (of === `${BOARD}/dark`)
        flat[of] = short(lerp(read(a, of), read(b, of), gentle(q)));
      else if (of === `${BOARD}/lit`) flat[of] = litBetween(a, b, q);
      else flat[of] = read(q < 0.5 ? a : b, of);
      continue;
    }
    const { id, drawn } = thing;
    const fresh = !isThere(a, id);
    const goes = !isThere(b, id);
    if (drawn === SQUARES) {
      for (const key of keys) {
        const late =
          squareOfKey(key) === null ? 0 : squareOfKey(key)!.col / grid.cols;
        // Colored from the left, unless the whole of it goes.
        const there = goes ? q > 0.5 : q > late;
        flat[key] = read(there || (fresh && ofKey(key) !== id) ? b : a, key);
      }
      if (fresh) flat[keyOf(id, "shown")] = 1;
      continue;
    }
    // Coming to a board, something is all there first, and goes its own way then.
    const there = coming > 0 ? coming / ms : 1;
    for (const key of keys) {
      const [was, is] = [read<LookValue>(a, key), read<LookValue>(b, key)];
      const property = key.slice(id.length + 1);
      if (property === "shown")
        flat[key] = short(lerp(was as number, is as number, clamp(q / there)));
      else if (property === "state")
        flat[key] = short(
          lerp(
            fresh ? 0 : (was as number),
            is as number,
            coming > 0 ? clamp((q - there) / Math.max(1e-6, 1 - there)) : q,
          ),
        );
      // What was not there yet is, as it comes, as it will be. What goes, goes as it was.
      else if (fresh) flat[key] = is;
      else if (goes) continue;
      else if (property === "colors")
        flat[key] = colorsBetween(drawn, was, is, q);
      else if (property === "strength")
        flat[key] = short(lerp(was as number, is as number, gentle(q)));
      else if (property === "frame") {
        const usual = drawOn(thing, grid)!.frame;
        const [f, g] = [was ?? usual, is ?? usual] as (typeof usual)[];
        const t = gentle(q);
        flat[key] = {
          x: short(lerp(f!.x, g!.x, t)),
          y: short(lerp(f!.y, g!.y, t)),
          w: short(lerp(f!.w, g!.w, t)),
          h: short(lerp(f!.h, g!.h, t)),
        };
      } else flat[key] = q < 0.5 ? was : is;
    }
  }
  return flat;
}
function litBetween(a: Own, b: Own, q: number): LitLetters | null {
  const [was, is] = [litOf(a), litOf(b)];
  const some = (lit: LitLetters, share: number): LitLetters | null => {
    const count = Math.round(litCount(lit) * share);
    return count <= 0 ? null : { ...lit, upTo: count };
  };
  if (is === null) return q < 0.5 ? was : null;
  if (was === null) return some(is, q);
  if (
    was.line === is.line &&
    equal(was.squares?.join() ?? "", is.squares?.join() ?? "")
  )
    return { ...is, upTo: Math.round(lerp(litCount(was), litCount(is), q)) };
  // One line goes out before the other lights.
  return q < 0.25 ? was : some(is, (q - 0.25) / 0.75);
}

/** Another board, as the way there is at this moment. */
export function addBetween(
  look: Look,
  k: number,
  p: number,
  id: string,
  grid: Grid,
): Look {
  if (!hasRoom(look)) return look;
  const at = clamp(p);
  const flat = between(look, k, at, grid);
  const next = look.boards[k]!;
  const ms = timeOf(look, k, grid);
  const ways = without(next.comes, (key) => !isWay(key));
  const plain: Look = {
    ...look,
    boards: insert(
      look.boards.map((board, i) =>
        i === k
          ? {
              ...timeless(board),
              own: difference(flat, flatOf(look, k)),
            }
          : board,
      ),
      k,
      { id, own: difference(flatOf(look, k - 1), flat), comes: ways },
    ),
  };
  // Where nothing was said by hand, each part takes its share of the time by itself, and goes on doing so when more is
  // put on the board.
  const asIs =
    !isTimed(look, k) &&
    near40(timeOf(plain, k, grid), ms * at) &&
    near40(timeOf(plain, k + 1, grid), ms * (1 - at));
  if (asIs) return plain;
  const spans = Object.entries(spansOf(look, k, grid));
  const part = (from: number, to: number): Comes =>
    Object.fromEntries(
      spans
        .filter(([, [s, e]]) => e > from && s < to)
        .map(([of, [s, e]]) => [
          `${of}/when`,
          [
            short(clamp((s - from) / Math.max(1e-6, to - from))),
            short(clamp((e - from) / Math.max(1e-6, to - from))),
          ],
        ]),
    );
  return [
    [k, at, part(0, at)] as const,
    [k + 1, 1 - at, part(at, 1)] as const,
  ].reduce(
    (now, [i, share, comes]) =>
      setTime(setComes(now, i, comes), i, Math.round(ms * share)),
    plain,
  );
}
const near40 = (a: number, b: number): boolean => Math.abs(a - b) < 40;

/** The letters a maker pressed, one after another. Pressed again, a letter leaves. */
export function pressLetter(look: Look, k: number, place: string): Look {
  const lit = readOf<LitLetters | null>(flatOf(look, k), BOARD, "lit");
  const now = lit?.squares ?? [];
  const squares = now.includes(place)
    ? now.filter((one) => one !== place)
    : [...now, place];
  return setOn(look, k, {
    [keyOf(BOARD, "lit")]: squares.length === 0 ? null : { squares },
  });
}
