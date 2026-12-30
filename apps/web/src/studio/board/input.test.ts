// What the Studio's tools and keys do to an open puzzle (design/studio/GRID.md sections 8 and 9),
// through the real store and with no page: a gesture or a key goes in, and the puzzle and the
// session are read back.
import { describe, expect, it } from "vitest";
import type { SessionState, StudioStore, Tool } from "../contracts";
import { boardTools } from "./tools";
import type { Gesture } from "../../grid/gestures";
import type { Hit } from "../../grid/units";
import { boardInput } from "@crossy/studio-desk";
import type { StudioIntent } from "@crossy/studio-desk";
import { looks, openPuzzle } from "@crossy/studio-desk/testing";

const hit = (square: number, u = 18, v = 18): Hit => ({
  square,
  col: 0,
  row: 0,
  u,
  v,
});

/** Feed gestures to the active tool. Returns the menus asked for. */
function point(studio: StudioStore, ...gestures: Gesture[]) {
  const input = boardInput(studio);
  const menus: (readonly number[])[] = [];
  for (const gesture of gestures) {
    const tool = boardTools(studio)[studio.session.read().tool];
    for (const intent of tool.on(gesture))
      if (intent.type === "openMenu") menus.push(intent.squares);
      else input.send(intent);
  }
  return menus;
}
const tap = (square: number, shift = false): Gesture => ({
  type: "tap",
  hit: hit(square),
  shift,
});
const drag = (from: number, ...to: number[]): Gesture[] => [
  { type: "dragStart", from: hit(from) },
  ...to.map((s): Gesture => ({
    type: "dragMove",
    from: hit(from),
    to: hit(s),
  })),
];
const drop = (from: number, to: number): Gesture => ({
  type: "dragEnd",
  from: hit(from),
  to: hit(to),
});

/** Press keys, written as "Shift+ArrowUp" or "Mod+a". Returns what the last one did. */
function press(
  studio: StudioStore,
  ...keys: string[]
): readonly StudioIntent[] | null {
  const input = boardInput(studio);
  let last: readonly StudioIntent[] | null = null;
  for (const name of keys) {
    const parts = name.split("+");
    last = input.read({
      key: parts.at(-1)!,
      shiftKey: parts.includes("Shift"),
      ctrlKey: false,
      metaKey: parts.includes("Mod"),
      altKey: parts.includes("Alt"),
    });
    last?.forEach(input.send);
  }
  return last;
}

/** Where the maker is, in a word: "7 across". */
const where = (studio: StudioStore) => {
  const { cursor, direction } = studio.session.read();
  return `${cursor} ${direction}`;
};
const area = (studio: StudioStore) => studio.session.read().area?.squares;

/** 0 1 2 3
 *  4 # 6 7
 *  8 9 . . */
const GRID = ["CAT.", ".#..", "...."];
const at = (
  cursor: number,
  session: Partial<SessionState> = {},
): Partial<SessionState> => ({ cursor, ...session });

describe("Select: tap", () => {
  it("places the cursor, and a tap on its own square turns it", () => {
    const studio = openPuzzle(GRID);
    point(studio, tap(2));
    expect(where(studio)).toBe("2 across");
    point(studio, tap(2));
    expect(where(studio)).toBe("2 down");
    point(studio, tap(0));
    expect(where(studio)).toBe("0 down");
  });

  it("a first press on a new puzzle's cursor only arrives there; the next turns it", () => {
    const studio = openPuzzle(GRID);
    point(studio, tap(0));
    expect(where(studio)).toBe("0 across");
    point(studio, tap(0));
    expect(where(studio)).toBe("0 down");
    // Typing counts as having begun.
    const typed = openPuzzle(GRID);
    press(typed, "a", "ArrowLeft");
    point(typed, tap(0));
    expect(where(typed)).toBe("0 down");
  });

  it("faces the entry a square has, when it has only one", () => {
    const studio = openPuzzle(["...", ".#.", "..."]);
    point(studio, tap(3));
    expect(where(studio)).toBe("3 down");
    point(studio, tap(3));
    expect(where(studio)).toBe("3 down");
  });

  it("stands on a black square, so the maker can take it out", () => {
    const studio = openPuzzle(GRID);
    point(studio, tap(5));
    expect(where(studio)).toBe("5 across");
  });

  it("changes nothing in the puzzle", () => {
    const studio = openPuzzle(GRID);
    const { document } = studio.read();
    point(studio, tap(5), tap(2), tap(2));
    expect(studio.read().document).toBe(document);
  });
});

describe("Select: an area", () => {
  it("a drag selects every square between its two corners, whichever they are", () => {
    const studio = openPuzzle(GRID);
    point(studio, ...drag(6, 9), drop(6, 9));
    expect(area(studio)).toEqual([5, 6, 9, 10]);
    expect(studio.session.read().cursor).toBe(6);
  });

  it("Shift and a tap grows it from the cursor, then from the same corner", () => {
    const studio = openPuzzle(GRID, at(1));
    point(studio, tap(6, true));
    expect(area(studio)).toEqual([1, 2, 5, 6]);
    point(studio, tap(3, true));
    expect(area(studio)).toEqual([1, 2, 3]);
  });

  it("a tap lets go of it, and does not turn the cursor as well", () => {
    const studio = openPuzzle(GRID);
    point(studio, ...drag(1, 6), drop(1, 6), tap(1));
    expect(area(studio)).toBeUndefined();
    expect(where(studio)).toBe("1 across");
  });

  it("a drag that is cancelled leaves none", () => {
    const studio = openPuzzle(GRID);
    point(studio, ...drag(1, 6), { type: "dragCancel" });
    expect(area(studio)).toBeUndefined();
  });
});

describe("the menu", () => {
  const menu = (square: number): Gesture => ({
    type: "menu",
    hit: hit(square),
    x: 0,
    y: 0,
  });

  it("on a square is for that square, and the cursor goes there without turning", () => {
    const studio = openPuzzle(GRID, at(6));
    expect(point(studio, menu(2))).toEqual([[2]]);
    expect(point(studio, menu(2))).toEqual([[2]]);
    expect(where(studio)).toBe("2 across");
  });

  it("inside a selected area is for the area, and outside it lets go of it", () => {
    const studio = openPuzzle(GRID);
    point(studio, ...drag(1, 6), drop(1, 6));
    expect(point(studio, menu(5))).toEqual([[1, 2, 5, 6]]);
    expect(point(studio, menu(8))).toEqual([[8]]);
    expect(area(studio)).toBeUndefined();
  });

  it("a finger held in an area opens the area's menu, not one square's", () => {
    const studio = openPuzzle(GRID);
    point(studio, ...drag(1, 6), drop(1, 6));
    expect(
      point(
        studio,
        { type: "armed", hit: hit(5) },
        { type: "hold", hit: hit(5) },
      ),
    ).toEqual([[1, 2, 5, 6]]);
  });

  it("on a clue number is for its entry; elsewhere in the square, or with no number, it is not", () => {
    const studio = openPuzzle(GRID);
    const about = (square: number, u: number, v: number) => {
      const [asked] = boardTools(studio)
        .select.on({ type: "menu", hit: hit(square, u, v), x: 0, y: 0 })
        .filter((intent) => intent.type === "openMenu");
      return asked;
    };
    expect(about(2, 5, 5)).toMatchObject({ squares: [2], about: "number" });
    expect(about(2, 18, 18)).not.toHaveProperty("about");
    expect(about(7, 5, 5)).not.toHaveProperty("about");
  });

  it("a finger held elsewhere shows the square it has, then opens its menu", () => {
    const studio = openPuzzle(GRID);
    point(studio, { type: "armed", hit: hit(7) });
    expect(area(studio)).toEqual([7]);
    expect(point(studio, { type: "hold", hit: hit(7) })).toEqual([[7]]);
    expect(area(studio)).toBeUndefined();
    expect(studio.session.read().cursor).toBe(7);
  });
});

describe("Select squares, where there is no Shift key", () => {
  it("a tap stretches the area from its first square, until it is let go of", () => {
    const studio = openPuzzle(GRID);
    boardInput(studio).send({ type: "beginArea" });
    expect(area(studio)).toEqual([0]);
    point(studio, tap(5));
    expect(area(studio)).toEqual([0, 1, 4, 5]);
    point(studio, tap(6));
    expect(area(studio)).toEqual([0, 1, 2, 4, 5, 6]);
    studio.session.set({ area: null });
    point(studio, tap(6));
    expect(area(studio)).toBeUndefined();
    expect(studio.session.read().cursor).toBe(6);
  });
});

describe("Black squares", () => {
  const tool: Tool = "blackSquares";

  it("a tap adds one with its partners, and another takes them out", () => {
    const studio = openPuzzle(
      ["....", "....", "...."],
      { tool },
      { symmetry: "rotational" },
    );
    point(studio, tap(1));
    expect(looks(studio)).toEqual([".#..", "....", "..#."]);
    point(studio, tap(10));
    expect(looks(studio)).toEqual(["....", "....", "...."]);
  });

  it("a drag draws a line with no gaps, and is one undo step", () => {
    const studio = openPuzzle(["....", "....", "...."], { tool });
    // The pointer is only heard at the two ends.
    point(studio, ...drag(0, 3));
    expect(looks(studio)).toEqual(["....", "....", "...."]);
    expect([...boardInput(studio).stroke.read()!.squares]).toEqual([
      0, 1, 2, 3,
    ]);
    point(studio, drop(0, 3));
    expect(looks(studio)).toEqual(["####", "....", "...."]);
    expect(boardInput(studio).stroke.read()).toBeNull();
    studio.undo();
    expect(looks(studio)).toEqual(["....", "....", "...."]);
  });

  it("a drag that starts on a black square takes them out", () => {
    const studio = openPuzzle(["##.#", "....", "...."], { tool });
    point(studio, ...drag(1, 2, 3), drop(1, 3));
    expect(looks(studio)).toEqual(["#...", "....", "...."]);
  });

  it("a drag that is cancelled changes nothing", () => {
    const studio = openPuzzle(["....", "....", "...."], { tool });
    point(studio, ...drag(0, 2), { type: "dragCancel" });
    expect(looks(studio)).toEqual(["....", "....", "...."]);
    expect(boardInput(studio).stroke.read()).toBeNull();
    expect(studio.read().canUndo).toBe(false);
  });
});

describe("keys: letters move as they do in solving", () => {
  it("fills and advances, and Backspace clears and steps back", () => {
    const studio = openPuzzle(["...", "...", "..."]);
    press(studio, "o", "N");
    expect(looks(studio)[0]).toBe("ON.");
    expect(where(studio)).toBe("2 across");
    press(studio, "Backspace");
    expect(looks(studio)[0]).toBe("O..");
    expect(where(studio)).toBe("1 across");
  });

  it("INV-1: only A to Z and 0 to 9 are letters", () => {
    const studio = openPuzzle(["..."]);
    press(studio, "é", "ß", "7");
    expect(looks(studio)).toEqual(["7.."]);
  });

  it("an arrow across the entry turns, and along it steps", () => {
    const studio = openPuzzle(GRID);
    press(studio, "ArrowDown");
    expect(where(studio)).toBe("0 down");
    press(studio, "ArrowDown");
    expect(where(studio)).toBe("4 down");
  });

  it("an arrow stops on a black square, where solving would pass over it", () => {
    const studio = openPuzzle(GRID, at(4));
    press(studio, "ArrowRight");
    expect(where(studio)).toBe("5 across");
    // There is no entry to turn in, so an arrow just moves.
    press(studio, "ArrowDown");
    expect(where(studio)).toBe("9 down");
  });

  it("Home and End go to the ends of the entry", () => {
    const studio = openPuzzle(["..#....", "......."], at(5));
    press(studio, "Home");
    expect(where(studio)).toBe("3 across");
    press(studio, "End");
    expect(where(studio)).toBe("6 across");
  });

  it("Tab goes to the next entry with an empty square, and leaves a black square forward", () => {
    const studio = openPuzzle(["CAT", "D..", "..."]);
    press(studio, "Tab");
    expect(where(studio)).toBe("4 across");
    const black = openPuzzle(GRID, at(5));
    press(black, "Tab");
    expect(where(black)).toBe("6 across");
  });

  it("a modified key is the browser's, or a command's", () => {
    const studio = openPuzzle(GRID);
    for (const key of ["Mod+k", "Mod+ArrowRight", "Alt+a", "F6", "Enter"])
      expect(press(studio, key), key).toBeNull();
  });
});

describe("keys: black squares", () => {
  it(". adds one with its partners and steps on, and takes one out in place", () => {
    const studio = openPuzzle(["....", "...."], {}, { symmetry: "rotational" });
    press(studio, ".");
    expect(looks(studio)).toEqual(["#...", "...#"]);
    expect(where(studio)).toBe("1 across");
    press(studio, "ArrowLeft", ".");
    expect(looks(studio)).toEqual(["....", "...."]);
    expect(where(studio)).toBe("0 across");
  });

  it("Backspace and Delete take out the one under the cursor; letters leave it be", () => {
    for (const key of ["Backspace", "Delete"]) {
      const studio = openPuzzle(GRID, at(5));
      press(studio, "x", " ");
      expect(looks(studio)).toEqual(GRID);
      press(studio, key);
      expect(looks(studio)).toEqual(["CAT.", "....", "...."]);
      expect(where(studio)).toBe("5 across");
    }
  });
});

describe("keys: a black square a lock keeps out", () => {
  it("does not go in, and the cursor stays to be told why", () => {
    const studio = openPuzzle(
      ["...", "...", "..Z"],
      {},
      { symmetry: "rotational" },
    );
    studio.run({ type: "lock", squares: [8] });
    press(studio, ".");
    expect(looks(studio)).toEqual(["...", "...", "..Z"]);
    expect(where(studio)).toBe("0 across");
  });
});

describe("keys: an area", () => {
  it(". makes it black squares, and takes them out of one that is all black squares", () => {
    const studio = openPuzzle(["....", "....", "...."]);
    press(studio, "Shift+ArrowRight", ".");
    expect(looks(studio)).toEqual(["##..", "....", "...."]);
    expect(area(studio)).toEqual([0, 1]);
    press(studio, ".");
    expect(looks(studio)).toEqual(["....", "....", "...."]);
  });

  it("Shift or Alt with Backspace or Delete are commands, not the grid's", () => {
    const studio = openPuzzle(GRID);
    for (const held of ["Shift", "Alt"])
      for (const key of ["Backspace", "Delete"]) {
        expect(press(studio, `${held}+${key}`)).toBeNull();
        press(studio, "Shift+ArrowRight");
        expect(press(studio, `${held}+${key}`)).toBeNull();
        press(studio, "Escape");
      }
    expect(looks(studio)).toEqual(GRID);
  });

  it("Shift and the arrows grow it from the cursor, over black squares, to the edge", () => {
    const studio = openPuzzle(GRID, at(4));
    press(studio, "Shift+ArrowRight", "Shift+ArrowUp");
    expect(area(studio)).toEqual([0, 1, 4, 5]);
    expect(where(studio)).toBe("4 across");
    press(studio, "Shift+ArrowUp", "Shift+ArrowLeft", "Shift+ArrowLeft");
    expect(area(studio)).toEqual([0, 4]);
  });

  it("Command or Control and A selects the whole grid", () => {
    const studio = openPuzzle(GRID);
    press(studio, "Mod+a");
    expect(area(studio)).toHaveLength(12);
  });

  it("Backspace clears it in one step and keeps it; black squares stay", () => {
    const studio = openPuzzle(GRID);
    press(studio, "Mod+a", "Backspace");
    expect(looks(studio)).toEqual(["....", ".#..", "...."]);
    expect(area(studio)).toHaveLength(12);
    studio.undo();
    expect(looks(studio)).toEqual(GRID);
  });

  it("Escape lets go of it, and so do a move and a letter", () => {
    for (const key of ["Escape", "ArrowRight", "x"]) {
      const studio = openPuzzle(GRID);
      press(studio, "Shift+ArrowRight", key);
      expect(area(studio), key).toBeUndefined();
    }
  });

  it("the Menu key and Shift+F10 ask for the area's menu, or the cursor's square's", () => {
    const studio = openPuzzle(GRID, at(6));
    expect(press(studio, "ContextMenu")).toEqual([
      { type: "openMenu", squares: [6], at: null },
    ]);
    press(studio, "Shift+ArrowRight");
    expect(press(studio, "Shift+F10")).toEqual([
      { type: "openMenu", squares: [6, 7], at: null },
    ]);
  });
});

describe("keys: Escape closes what is open, nearest first, then starts a rebus (REBUS.md R3)", () => {
  it("a word being tried, then the area, then the rebus", () => {
    const studio = openPuzzle(["...", "..."]);
    const { rebus } = boardInput(studio);
    press(studio, "Shift+ArrowRight");
    studio.session.set({ trying: { squares: [0, 1], values: ["A", "B"] } });
    press(studio, "Escape");
    expect(studio.session.read().trying).toBeNull();
    expect(area(studio)).toBeDefined();
    press(studio, "Escape");
    expect(area(studio)).toBeUndefined();
    expect(rebus.read()).toBeNull();
    press(studio, "Escape");
    expect(rebus.read()?.entry.cell).toBe(0);
  });

  it("a rebus takes letters, writes them as one step on Enter, and steps on", () => {
    const studio = openPuzzle(["...", "..."]);
    press(studio, "Insert", "t", "e", "n", "Enter");
    expect(studio.read().view.slices.letters.get(0)).toBe("TEN");
    expect(where(studio)).toBe("1 across");
    expect(boardInput(studio).rebus.read()).toBeNull();
    studio.undo();
    expect(studio.read().view.slices.letters.size).toBe(0);
  });

  it("Escape in a rebus writes it and steps on, as a tap elsewhere writes it (REBUS.md R12, R13)", () => {
    const studio = openPuzzle(["A..", "..."]);
    press(studio, "Escape", "o", "n", "Escape");
    expect(studio.read().view.slices.letters.get(0)).toBe("ON");
    expect(where(studio)).toBe("1 across");
    press(studio, "Escape", "i", "n");
    point(studio, tap(4));
    expect(studio.read().view.slices.letters.get(1)).toBe("IN");
    expect(where(studio)).toBe("4 across");
  });

  it("a held Backspace empties a rebus and stops there (R15)", () => {
    const studio = openPuzzle(["..."]);
    const input = boardInput(studio);
    press(studio, "Insert", "a", "Backspace");
    const held = {
      key: "Backspace",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      repeat: true,
    };
    input.read(held)?.forEach(input.send);
    expect(input.rebus.read()?.entry.letters).toBe("");
  });

  it("a black square has no rebus: Escape passes on", () => {
    const studio = openPuzzle(GRID, at(5));
    expect(press(studio, "Escape")).toBeNull();
  });
});

describe("keys: undo and redo", () => {
  it("Command or Control and Z, and with Shift", () => {
    const studio = openPuzzle(["..."]);
    press(studio, "a", "b", "Mod+z");
    expect(looks(studio)).toEqual(["A.."]);
    press(studio, "Shift+Mod+Z");
    expect(looks(studio)).toEqual(["AB."]);
  });
});

describe("a puzzle open for reading only", () => {
  const reading = () => openPuzzle(GRID, {}, { editable: false });

  it("still moves and selects", () => {
    const studio = reading();
    press(studio, "ArrowRight", "Shift+ArrowRight");
    expect(area(studio)).toEqual([1, 2]);
  });

  it("takes no letters, and a refused key does not move the cursor", () => {
    const studio = reading();
    press(studio, "x", "Backspace", ".", "Escape", "y");
    expect(looks(studio)).toEqual(GRID);
    expect(where(studio)).toBe("0 across");
    expect(boardInput(studio).rebus.read()).toBeNull();
  });
});

it("a word being tried ends when a letter goes in", () => {
  const studio = openPuzzle(["..."]);
  studio.session.set({
    trying: { squares: [1, 2], values: ["A", "B"] },
    cursor: 1,
  });
  press(studio, "x");
  expect(studio.session.read().trying).toBeNull();
});

it("the board and the phone's keys share one input for one puzzle", () => {
  const studio = openPuzzle(["..."]);
  expect(boardInput(studio)).toBe(boardInput(studio));
  expect(boardInput(openPuzzle(["..."]))).not.toBe(boardInput(studio));
});
