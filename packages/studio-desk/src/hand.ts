// A theme entry in hand: lifted from the grid or from the list, held over the grid, and put down. What
// putting it down would do is read from the grid it would make, so nothing it costs can go unsaid. The
// finger or pointer that carries it is the platform's.
import { Copy } from "@crossy/copy/studio";
import { apply, derive, leftTheGrid, placeThemeEntries } from "@crossy/studio";
import type { Placed, ThemePlacement } from "@crossy/studio";
import type { Letters, Place } from "@crossy/protocol/studio";
import type {
  DeskAction,
  EntryView,
  PuzzleView,
  StudioState,
  StudioStore,
} from "./contracts";
import { joinList } from "./listJoin";
import { placesFor } from "./panels/themePlaces";
import { createSource } from "./source";
import type { Source } from "./source";

const words = Copy.studioWords.theme;

export interface InHand {
  readonly letters: Letters;
  /** Where it is held. All of it is inside the grid. */
  readonly to: Place;
  readonly squares: readonly number[];
  /** Where it was lifted from. Absent for one that was not in the grid. */
  readonly from?: Place;
  /** The theme entry in the matching squares, which goes where this one goes. */
  readonly pair?: ThemePlacement & { readonly squares: readonly number[] };
  /** What putting it down here does, or why it cannot be. */
  readonly effect: Effect;
  /** The same in words. "" when it only fills empty squares. */
  readonly says: string;
}
export type Effect =
  | {
      readonly can: true;
      /** Letters that were there and would be others, or gone, where it was not itself. */
      readonly clears: readonly number[];
      /** How many other filled entries would not have the word they have. */
      readonly changes: number;
      readonly adds: readonly number[];
      readonly removes: readonly number[];
      /** Other theme entries that would no longer be in the grid. */
      readonly leaves: readonly Letters[];
    }
  | { readonly can: false; readonly squares: readonly number[] };

export interface Hand extends Source<InHand | null> {
  /** Pick a theme entry up: from its place in the grid, or over the best place for one that is in the
   * list. Says why, when no place could hold it. */
  lift(letters: Letters): void;
  /** Hold it with its first letter here, or as near as the grid allows. */
  moveTo(row: number, col: number): void;
  turn(): void;
  /** Put it back. The grid was never touched. */
  cancel(): void;
  /** Put it down. False when it cannot stand there, which is said. */
  place(): boolean;
}

export function createHand(studio: StudioStore, newId: () => string): Hand {
  const held = createSource<InHand | null>(null);
  /** The grid changed under it: work out again what it does, or let go of one that has gone. */
  let view = studio.read().view;
  studio.subscribe(() => {
    const now = studio.read();
    if (now.view === view) return;
    view = now.view;
    const inHand = held.read();
    if (inHand === null) return;
    const { letters, from, to } = inHand;
    const there = from === undefined || entryAt(view, letters, from);
    held.set(
      isThemeEntry(now, letters) && there ? hold(now, letters, to, from) : null,
    );
  });
  return {
    read: held.read,
    subscribe: held.subscribe,
    lift: (letters) =>
      studio.press(() => {
        const state = studio.read();
        if (!isThemeEntry(state, letters)) return;
        const { cols, rows } = state.view.slices.shape;
        const there = state.view.entries.find((e) => e.letters === letters);
        if (letters.length > Math.max(cols, rows))
          return studio.refuse({
            text: words.tooLongFor({ answer: letters }),
          });
        const to = there ?? startFor(letters, state.view);
        const from = there && placeOf(there);
        held.set(hold(state, letters, placeOf(to), from));
      }),
    moveTo: (row, col) =>
      studio.press(() => {
        const inHand = held.read();
        if (inHand === null) return;
        const { letters, to, from } = inHand;
        const next = hold(studio.read(), letters, { ...to, row, col }, from);
        // It may be held at the edge already.
        if (next.to.row !== to.row || next.to.col !== to.col) held.set(next);
      }),
    turn: () =>
      studio.press(() => {
        const inHand = held.read();
        if (inHand === null) return;
        const { letters, to, from } = inHand;
        const dir = to.dir === "across" ? "down" : "across";
        const { cols, rows } = studio.read().view.slices.shape;
        if (letters.length > (dir === "across" ? cols : rows))
          return studio.refuse({ text: words.tooLongFor({ answer: letters }) });
        held.set(hold(studio.read(), letters, { ...to, dir }, from));
      }),
    cancel: () => studio.press(() => held.set(null)),
    place: () =>
      studio.press(() => {
        const inHand = held.read();
        if (inHand === null) return false;
        const { editable } = studio.read();
        if (!editable || !inHand.effect.can) {
          studio.refuse({
            text: editable ? inHand.says : Copy.studio.actions.readOnly,
          });
          return false;
        }
        const placed = put(studio.read(), inHand);
        held.set(null);
        const join = `place:${newId()}`;
        if (placed.status === "placed")
          for (const command of placed.commands) studio.run(command, { join });
        studio.session.set({
          cursor: inHand.squares[0]!,
          direction: inHand.to.dir,
          area: null,
          trying: null,
        });
        return true;
      }),
  };
}

function isThemeEntry({ document }: StudioState, letters: Letters): boolean {
  const record = document.answers[letters];
  return record?.themeEntry === true || record?.revealer === true;
}
const placeOf = ({ dir, row, col }: Place): Place => ({ dir, row, col });
const entryAt = (
  { entries }: PuzzleView,
  letters: Letters,
  { dir, row, col }: Place,
): boolean =>
  entries.some(
    (e) =>
      e.letters === letters && e.dir === dir && e.row === row && e.col === col,
  );
const squaresOf = (
  { dir, row, col }: Place,
  { length }: { readonly length: number },
  cols: number,
): number[] =>
  Array.from(
    { length },
    (_, i) => row * cols + col + i * (dir === "across" ? 1 : cols),
  );

function hold(
  state: StudioState,
  letters: Letters,
  wanted: Place,
  from: Place | undefined,
): InHand {
  const { view } = state;
  const { cols, rows } = view.slices.shape;
  const source =
    from && view.entries.find((e) => e.letters === letters && same(e, from));
  // A rebus takes fewer squares than it has letters.
  const length = source?.squares.length ?? letters.length;
  const within = (at: number, side: number, takes: number): number =>
    Math.max(0, Math.min(at, side - takes));
  const across = wanted.dir === "across";
  const to: Place = {
    dir: wanted.dir,
    row: within(wanted.row, rows, across ? 1 : length),
    col: within(wanted.col, cols, across ? length : 1),
  };
  const squares = squaresOf(to, { length }, cols);
  const pair = source && pairOf(view, source, squares);
  const inHand = {
    letters,
    to,
    squares,
    ...(from !== undefined && { from }),
    ...(pair !== undefined && { pair }),
  };
  const placed = put(state, inHand);
  const effect = effectOf(state, inHand, placed);
  return { ...inHand, effect, says: saysOf(inHand, placed, effect) };
}
const same = (a: Place, b: Place): boolean =>
  a.dir === b.dir && a.row === b.row && a.col === b.col;

type Held = Omit<InHand, "effect" | "says">;

const put = (
  { document, view }: StudioState,
  { letters, to, from, pair }: Held,
) =>
  placeThemeEntries(
    document,
    [
      { letters, to, ...(from !== undefined && { from }) },
      ...(pair === undefined ? [] : [pair]),
    ],
    view,
  );

/** The squares that match these, in reading order, when each has one match and none is one of these. */
function mirrored(
  { slices }: PuzzleView,
  squares: readonly number[],
): number[] | null {
  const image = squares.map((square) => slices.partnersOf(square));
  if (image.some((match) => match.length !== 1 || squares.includes(match[0]!)))
    return null;
  return image.map(([match]) => match!).sort((a, b) => a - b);
}
const matches = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((square, i) => square === b[i]);

/** A theme entry of the same length in the matching squares goes to the squares that match the new
 * place, where there are some. */
function pairOf(
  view: PuzzleView,
  lifted: EntryView,
  squares: readonly number[],
): InHand["pair"] {
  const image = mirrored(view, lifted.squares);
  const other =
    image &&
    view.entries.find(
      (e) =>
        (e.themeEntry || e.revealer) &&
        e.letters !== null &&
        matches(e.squares, image),
    );
  const there = other && mirrored(view, squares);
  if (!there) return undefined;
  const { cols } = view.slices.shape;
  const down = there.length > 1 && there[1] !== there[0]! + 1;
  return {
    letters: other.letters!,
    from: placeOf(other),
    to: {
      dir: down ? "down" : "across",
      row: Math.floor(there[0]! / cols),
      col: there[0]! % cols,
    },
    squares: there,
  };
}

function effectOf(
  { document, view }: StudioState,
  { letters, squares, from, pair }: Held,
  placed: Placed,
): Effect {
  if (placed.status === "cannot")
    return { can: false, squares: placed.squares };
  const made = derive(placed.commands.reduce(apply, document));
  const after = made.slices;
  const { cols } = view.slices.shape;
  const moved = [from, pair?.from].filter((place) => place !== undefined);
  const isMoved = (entry: EntryView): boolean =>
    moved.some((place) => same(place, entry));
  const lost = new Set(
    [...view.slices.letters]
      .filter(([square, letter]) => after.letters.get(square) !== letter)
      .map(([square]) => square),
  );
  // What was lifted leaves its old squares, which is no loss of its own.
  const old = new Set(
    moved.flatMap((place) => squaresOf(place, squares, cols)),
  );
  const { blocks } = view.slices.pattern;
  const placedLetters = new Set([letters, pair?.letters]);
  const leaves = leftTheGrid(view, made).filter(
    (one) => !placedLetters.has(one),
  );
  return {
    can: true,
    clears: [...lost].filter((square) => !old.has(square)),
    changes: view.entries.filter(
      (entry) =>
        entry.letters !== null &&
        !leaves.includes(entry.letters) &&
        !isMoved(entry) &&
        entry.squares.some((square) => lost.has(square)),
    ).length,
    adds: [...after.pattern.blocks].filter((square) => !blocks.has(square)),
    removes: [...blocks].filter((square) => !after.pattern.blocks.has(square)),
    leaves,
  };
}

function saysOf(
  { letters, pair }: Held,
  placed: Placed,
  effect: Effect,
): string {
  const { hand } = words;
  if (placed.status === "cannot")
    switch (placed.why) {
      case "outside":
        return hand.outside({ answer: letters });
      case "locked":
        return hand.locked;
      case "bar":
        return hand.bar;
      case "overlap":
        return pair === undefined
          ? hand.symmetry({ answer: letters })
          : hand.overlap({ answer: letters, other: pair.letters });
      case "symmetry":
        return hand.symmetry({ answer: letters });
    }
  if (!effect.can) return "";
  const { clears, changes, adds, removes, leaves } = effect;
  return [
    leaves.length > 0 && hand.leaves({ answers: joinList(leaves) }),
    pair !== undefined && hand.with({ answer: pair.letters }),
    clears.length > 0 && hand.clears({ count: clears.length }),
    changes > 0 && hand.changes({ count: changes }),
    adds.length > 0 && hand.adds({ count: adds.length }),
    removes.length > 0 && hand.removes({ count: removes.length }),
  ]
    .filter((part) => part !== false)
    .join(" ");
}

/** Where to hold an entry that is not in the grid: where a balanced grid would have it, else where
 * letters already agree, else in a row with no theme entry near. */
function startFor(letters: Letters, view: PuzzleView): Place {
  const { slices } = view;
  const { cols, rows } = slices.shape;
  const places = placesFor(letters, view).map(({ entry }) => entry);
  const across = places.filter(({ dir }) => dir === "across");
  const balanced = across.find(({ squares }) => {
    const partners = squares.flatMap((square) => slices.partnersOf(square));
    return (
      partners.every((square) => squares.includes(square)) ||
      partners.every((square) => slices.themeSquares.has(square))
    );
  });
  const best = balanced ?? across[0] ?? places[0];
  if (best !== undefined) return best;
  if (letters.length > cols) return { dir: "down", row: 0, col: 0 };
  const used = new Set(
    [...slices.themeSquares].map((square) => Math.floor(square / cols)),
  );
  const row =
    [3, 11, 7, 5, 9, 2, 12]
      .map((r) => Math.floor((r * rows) / 15))
      .find((r) => ![r - 1, r, r + 1].some((near) => used.has(near))) ??
    Math.floor(rows / 2);
  return {
    dir: "across",
    row,
    col: row > rows / 2 ? cols - letters.length : 0,
  };
}

/** What can be done with an entry in hand. They belong only while there is one, so its buttons are
 * there whatever is being said. */
export function handActions(hand: Hand): DeskAction[] {
  const { hand: titles } = Copy.studioControls;
  const applies = (): boolean => hand.read() !== null;
  const common = { group: "fill", target: "grid", applies } as const;
  return [
    {
      ...common,
      id: "hand.cancel",
      title: titles.cancel,
      short: titles.cancelShort,
      enabled: () => true,
      run: hand.cancel,
    },
    {
      ...common,
      id: "hand.turn",
      title: titles.turn,
      short: titles.turnShort,
      enabled({ studio }) {
        const { letters = "", to } = hand.read() ?? {};
        const { cols, rows } = studio.read().view.slices.shape;
        return letters.length > (to?.dir === "across" ? rows : cols)
          ? words.tooLongFor({ answer: letters })
          : true;
      },
      run: hand.turn,
    },
    {
      ...common,
      id: "hand.place",
      title: titles.place,
      short: titles.placeShort,
      enabled({ studio }) {
        const inHand = hand.read();
        if (!studio.read().editable) return Copy.studio.actions.readOnly;
        return inHand?.effect.can === false ? inHand.says : true;
      },
      preview: () => hand.read()?.says || null,
      run: () => void hand.place(),
    },
  ];
}
