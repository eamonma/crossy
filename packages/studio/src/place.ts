// Putting theme entries in the grid, and moving them. The maker does it by hand, so it may change what is
// theirs. What closes an entry goes in as a suggestion: held while the entry stands, and taken along
// when it moves (ARCHITECTURE.md, section 4.1).
import type { Letters, Place, StudioDocument } from "@crossy/protocol/studio";
import { apply } from "./apply";
import type { GridCommand } from "./commands";
import { closingBlocks, derive } from "./derive";
import type { EntryView, PuzzleView } from "./derive";
import { partnersOf } from "./symmetry";

export interface ThemePlacement {
  readonly letters: Letters;
  readonly to: Place;
  /** Where it is now, for one that is in the grid already. */
  readonly from?: Place;
}

/** Why an entry cannot stand where it was put. */
export type PlaceHurdle =
  /** It would go past the edge, or over a square that is not part of the grid. */
  | "outside"
  /** A locked letter is in the way, or in the entry that was to move. */
  | "locked"
  /** A bar would cut it in two, or stand where it needs a black square. */
  | "bar"
  /** Two of the entries need one square for different things. */
  | "overlap"
  /** The black square that closes it has a partner inside an entry. */
  | "symmetry";

export type Placed =
  | { readonly status: "placed"; readonly commands: readonly GridCommand[] }
  | {
      readonly status: "cannot";
      readonly why: PlaceHurdle;
      readonly squares: readonly number[];
    };

const isAt = (entry: EntryView, { dir, row, col }: Place): boolean =>
  entry.dir === dir && entry.row === row && entry.col === col;
const isTheme = (entry: EntryView): boolean =>
  entry.themeEntry || entry.revealer;

/**
 * The commands that put these entries where they are to go, together, so that two which are partners can
 * move as one. Run as one step. Letters and black squares in the way give way; nothing is changed when
 * one of the entries cannot stand.
 */
export function placeThemeEntries(
  document: StudioDocument,
  placements: readonly ThemePlacement[],
  view: PuzzleView = derive(document),
): Placed {
  const { rows, cols, squares } = document.grid;
  const cannot = (why: PlaceHurdle, at: readonly number[]): Placed => ({
    status: "cannot",
    why,
    squares: at,
  });
  const isLocked = (i: number): boolean => {
    const square = squares[i]!;
    return square.kind === "open" && square.locked === true;
  };

  const lifted: EntryView[] = [];
  /** What each square is to hold. */
  const put = new Map<number, string>();
  /** Squares that have to be black, where the entry does not end at the edge or a bar. */
  const ends = new Set<number>();
  for (const { letters, to, from } of placements) {
    const old =
      from && view.entries.find((e) => isAt(e, from) && e.letters === letters);
    if (old !== undefined) lifted.push(old);
    const values = old?.squares.map((i) => view.slices.letters.get(i)!) ?? [
      ...letters,
    ];
    const across = to.dir === "across";
    const [start, side] = across ? [to.col, cols] : [to.row, rows];
    const isInside =
      to.row >= 0 && to.row < rows && to.col >= 0 && to.col < cols;
    if (!isInside || start + values.length > side) return cannot("outside", []);
    const step = across ? 1 : cols;
    const own = values.map((_, n) => to.row * cols + to.col + n * step);
    const voids = own.filter((i) => squares[i]!.kind === "void");
    if (voids.length > 0) return cannot("outside", voids);

    const barAfter = (i: number): boolean => {
      const square = squares[i]!;
      if (square.kind !== "open") return false;
      return (across ? square.barRight : square.barBelow) === true;
    };
    const cuts = own.slice(0, -1).filter(barAfter);
    if (cuts.length > 0) return cannot("bar", cuts);
    const twice = own.filter((i, n) => (put.get(i) ?? values[n]) !== values[n]);
    if (twice.length > 0) return cannot("overlap", twice);
    own.forEach((i, n) => put.set(i, values[n]!));

    const [first, last] = [own[0]!, own.at(-1)!];
    if (start > 0 && !barAfter(first - step)) ends.add(first - step);
    if (start + own.length < side && !barAfter(last)) ends.add(last + step);
  }
  const both = [...ends].filter((i) => put.has(i));
  if (both.length > 0) return cannot("overlap", both);

  // A letter that a crossing theme entry has too stays with it.
  const kept = new Set(
    view.entries
      .filter((entry) => isTheme(entry) && !lifted.includes(entry))
      .flatMap((entry) => entry.squares),
  );
  const out = lifted
    .flatMap((entry) => entry.squares)
    .filter((i) => !put.has(i) && !kept.has(i));
  const locked = [
    ...out.filter(isLocked),
    ...[...put].flatMap(([i, value]) =>
      isLocked(i) && view.slices.letters.get(i) !== value ? [i] : [],
    ),
  ];
  if (locked.length > 0) return cannot("locked", locked);

  let current = document;
  const commands: GridCommand[] = [];
  const run = (command: GridCommand): void => {
    const next = apply(current, command);
    if (next !== current) commands.push(command);
    current = next;
  };
  const kindOf = (i: number) => current.grid.squares[i]!.kind;

  run({ type: "clear", squares: out });
  const under = [...put.keys()].filter((i) => kindOf(i) === "block");
  run({ type: "removeBlock", squares: under });

  const closing = [...ends].filter((i) => kindOf(i) === "open");
  const group = closing
    .flatMap((i) => [
      i,
      ...partnersOf(document.grid, document.rules.symmetry, i),
    ])
    .filter((i) => kindOf(i) === "open");
  const inside = closing.filter((i) =>
    partnersOf(document.grid, document.rules.symmetry, i).some((n) =>
      put.has(n),
    ),
  );
  if (inside.length > 0) return cannot("symmetry", inside);
  const stuck = group.filter(isLocked);
  if (stuck.length > 0) return cannot("locked", stuck);
  run({ type: "clear", squares: group });
  run({ type: "fill", squares: [...put.keys()], values: [...put.values()] });
  run({ type: "suggest", squares: [], values: [], blocks: closing });
  const open = closing.filter((i) => kindOf(i) === "open");
  if (open.length > 0) return cannot("bar", open);

  // What closed the old place goes along, unless the maker drew it or something still holds it.
  const { suggestedBlocks } = derive(current).slices;
  const closed = lifted.flatMap((entry) =>
    closingBlocks(view.slices.pattern, {
      direction: entry.dir,
      squares: entry.squares,
    }),
  );
  run({
    type: "removeBlock",
    squares: closed.filter((i) => suggestedBlocks.has(i)),
  });
  return { status: "placed", commands };
}
