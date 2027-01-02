// What is different on a board from the one before it, in a word or two each, and what makes each the same again. It is
// read from how the two boards look and not from who changed what, so a board that was only moved says how it differs
// from its new neighbor.
import { Looks } from "@crossy/studio";
import type { ArtFrame } from "@crossy/protocol";
import type { Look, LookThing, StudioDocument } from "@crossy/protocol/studio";
import { boardName, colorsName, endsOf, words } from "./words";

type Grid = StudioDocument["grid"];
export interface Difference {
  /** "Red", "Moved", "12 squares". */
  readonly word: string;
  /** What the press is called: "Same colour as While solving". */
  readonly same: string;
  readonly undo: (look: Look) => Look;
}
const { differs, same: again } = words;
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-3;

/** A drawing part of the way. Its ends have words of their own. */
const partly = (drawn: string): string =>
  drawn === "river"
    ? differs.partlyFlooded
    : drawn === Looks.PATTERN
      ? differs.partlyChanged
      : differs.partlyOpen;

/** Where a thing lies on a board. */
export const frameOn = (
  thing: LookThing,
  flat: Looks.Own,
  grid: Grid,
): ArtFrame =>
  Looks.readOf<ArtFrame | null>(flat, thing.id, "frame") ??
  Looks.drawOn(thing, grid)?.frame ?? {
    x: 0,
    y: 0,
    w: grid.cols,
    h: grid.rows,
  };

export function differencesOf(
  look: Look,
  k: number,
  thing: LookThing,
  grid: Grid,
): readonly Difference[] {
  if (k === 0) return [];
  const { id, drawn } = thing;
  const [a, b] = [Looks.flatOf(look, k - 1), Looks.flatOf(look, k)];
  const board = boardName(look, k - 1);
  const [was, is] = [Looks.isThere(a, id), Looks.isThere(b, id)];
  if (!was || !is) return [];
  const found: Difference[] = [];
  const add = (word: string, same: string, property: string): void => {
    found.push({
      word,
      same,
      undo: (now) => Looks.followAgain(now, k, Looks.keyOf(id, property)),
    });
  };
  const two = (property: string): readonly [number, number] => [
    Looks.readOf<number>(a, id, property),
    Looks.readOf<number>(b, id, property),
  ];

  const [some, more] = two("shown");
  if (!near(some, more))
    add(
      more >= 1
        ? differs.allThere
        : more > some
          ? differs.moreThere
          : differs.partlyThere,
      again.amount({ board }),
      "shown",
    );
  if (drawn === Looks.SQUARES) {
    const [before, after] = [a, b].map(
      (flat) => new Map(Looks.squaresOf(flat, id)),
    ) as [Map<string, string>, Map<string, string>];
    const count = [...new Set([...before.keys(), ...after.keys()])].filter(
      (key) => before.get(key) !== after.get(key),
    ).length;
    if (count > 0)
      found.push({
        word: differs.squares({ count }),
        same: again.squares({ board }),
        undo: (now) =>
          ["open", "black"].reduce(
            (look, on) => Looks.followAgain(look, k, Looks.keyOf(id, on)),
            now,
          ),
      });
  } else {
    const [from, to] = [a, b].map((flat) =>
      Looks.readOf<string | null>(flat, id, "colors"),
    );
    if (!Looks.equal(from!, to!))
      add(
        (typeof to === "string" && colorsName(to)) || differs.otherColor,
        again.color({ board }),
        "colors",
      );
    const ends = endsOf(thing);
    const [low, high] = two("state");
    if (ends !== null && !near(low, high))
      add(
        high <= 0 ? ends[0] : high >= 1 ? ends[1] : partly(drawn),
        drawn === "river"
          ? again.water({ board })
          : drawn === Looks.PATTERN
            ? again.stage({ board })
            : again.bloom({ board }),
        "state",
      );
    const [f, g] = [frameOn(thing, a, grid), frameOn(thing, b, grid)];
    const larger = g.w * g.h - f.w * f.h;
    if (!near(f.w, g.w) || !near(f.h, g.h))
      add(
        larger > 0 ? differs.larger : differs.smaller,
        again.place({ board }),
        "frame",
      );
    else if (!near(f.x, g.x) || !near(f.y, g.y))
      add(differs.moved, again.place({ board }), "frame");
  }
  const [faint, strong] = two("strength");
  if (!near(faint, strong))
    add(
      strong < faint ? differs.fainter : differs.stronger,
      again.strength({ board }),
      "strength",
    );
  return found;
}

/** The same of the letters, which are always there to be shown, hidden or lit. */
export function lettersDifferences(
  look: Look,
  k: number,
): readonly Difference[] {
  if (k === 0) return [];
  const [a, b] = [Looks.flatOf(look, k - 1), Looks.flatOf(look, k)];
  const board = boardName(look, k - 1);
  const found: Difference[] = [];
  const add = (word: string, same: string, property: string): void => {
    found.push({
      word,
      same,
      undo: (now) =>
        Looks.followAgain(now, k, Looks.keyOf(Looks.BOARD, property)),
    });
  };
  const [was, is] = [Looks.litOf(a), Looks.litOf(b)];
  if (!Looks.equal(was, is))
    add(
      is === null
        ? differs.putOut
        : was === null
          ? differs.lit
          : differs.otherLine,
      again.line({ board }),
      "lit",
    );
  const [hid, hides] = [a, b].map((flat) =>
    Looks.readOf<boolean>(flat, Looks.BOARD, "hidden"),
  );
  if (hid !== hides)
    add(
      hides ? words.letters.hidden : differs.shown,
      again.letters({ board }),
      "hidden",
    );
  return found;
}

/** What a line in the list holds: three at most, and how many more. */
const MOST = 3;
export function sayDifferences(all: readonly Difference[]): string | null {
  const said = all
    .slice(0, MOST)
    .map(({ word }, i) =>
      i === 0 ? word : word.charAt(0).toLowerCase() + word.slice(1),
    );
  return said.length === 0 ? null : said.join(", ");
}
