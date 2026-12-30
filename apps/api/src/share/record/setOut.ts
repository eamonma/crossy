// Where everything on a shared picture stands: the finished board as the sleeve, the record half out of it, and the
// title and everybody's credit where that shape has them. All of it in pixels of the finished picture. Pure but for how
// wide another alphabet's words are (ownFace.ts), so it measures and never guesses.
import { fitWords, widthOf } from "@crossy/long-player";
import { ownWidth } from "./ownFace";
import { SHAPES } from "./solve";
import type { Shape, SharedPerson, SharedSolve } from "./solve";

export interface Line {
  readonly words: string;
  readonly high: number;
  /** Where it starts, and where it stands. */
  readonly x: number;
  readonly y: number;
}
export interface Credit {
  readonly slot: number | null;
  /** The drop of their colour: its middle and its radius. */
  readonly drop: readonly [number, number, number];
  readonly name: readonly Line[];
  readonly persona: Line | null;
}
type Box = readonly [x: number, y: number, wide: number, tall: number];
export interface SetOut {
  /** The record's middle and its radius. */
  readonly record: readonly [number, number, number];
  /** Whether the label is far enough out to be read. Where it is not, `lines` and `maker` say what is on it. */
  readonly label: boolean;
  readonly sleeve: Box;
  /** The board's middle, and its longer side. */
  readonly board: readonly [number, number, number];
  readonly lines: readonly Line[];
  readonly credits: readonly Credit[];
  /** The mark, where it is not on the label: its left, its top and how wide it is. */
  readonly maker: readonly [number, number, number] | null;
}

/** As many as there are colours. A room that more came and went from credits the first of them. */
const MOST_CREDITS = 12;
/** What somebody was like, in heights of their name. */
const PERSONA = 0.84;
/** From one line of a name to the next, and from a name to what is under it, in their own heights. */
const [WRAPPED, UNDER] = [1.42, 1.62];

const widths = new Map<string, number>();
/** Letters are as wide as they are high, so each words are measured once. */
function wide(words: string, high: number): number {
  let one = widths.get(words);
  if (one === undefined) {
    if (widths.size > 5000) widths.clear();
    widths.set(words, (one = widthOf(words, 1, ownWidth)));
  }
  return one * high;
}

// ---------------------------------------------------------------- the title
interface Title {
  readonly high: number;
  readonly lines: readonly string[];
}
/** From one line of a title to the next, in its heights: a small one, a file's name, needs more. */
const lead = (high: number): number => high * (high < 42 ? 1.5 : 1.42);
const tallOf = ({ high, lines }: Title): number =>
  high + (lines.length - 1) * lead(high);

/** Longer than this no picture shows it whole. */
const LONGEST = 150;
/** Words that are written together may be parted between any two of their characters. */
const TOGETHER = /[぀-ヿ㐀-鿿豈-﫿]/;
/** Where a title may be broken: each piece keeps the space after it. */
function pieces(title: string): readonly string[] {
  const cut = [...title].slice(0, LONGEST).join("");
  return cut.split(" ").flatMap((word, i, all) => {
    const end = i < all.length - 1 ? " " : "";
    const parts = TOGETHER.test(word) ? [...word] : [word];
    return parts.map((part, p) => (p === parts.length - 1 ? part + end : part));
  });
}
/** Where to break pieces into so many lines that the widest is as narrow as it can be. */
function brokenInto(all: readonly string[], lines: number): readonly string[] {
  const at = [0];
  for (const piece of all)
    at.push(
      at.at(-1)! +
        wide(piece.trimEnd(), 1) +
        0.6 * (piece.endsWith(" ") ? 1 : 0.2),
    );
  let best: { most: number; ends: readonly number[] } | null = null;
  const go = (from: number, left: number, most: number, ends: number[]) => {
    if (best !== null && most >= best.most) return;
    if (left === 1) {
      const last = Math.max(most, at.at(-1)! - at[from]!);
      if (best === null || last < best.most)
        best = { most: last, ends: [...ends, all.length] };
      return;
    }
    for (let to = from + 1; to <= all.length - left + 1; to += 1)
      go(to, left - 1, Math.max(most, at[to]! - at[from]!), [...ends, to]);
  };
  go(0, lines, 0, []);
  const { ends } = best!;
  return ends.map((to, i) =>
    all
      .slice(i === 0 ? 0 : ends[i - 1]!, to)
      .join("")
      .trim(),
  );
}
type Sizes = readonly (readonly [largest: number, smallest: number])[];
/** A title on the fewest lines that hold it at nearly the largest size it can have, whole where it goes in at all. */
function titleIn(title: string, room: number, sizes: Sizes): Title {
  const all = pieces(title);
  let best: Title | null = null;
  for (const [i, [largest, smallest]] of sizes.entries()) {
    if (all.length < i + 1) break;
    const lines = brokenInto(all, i + 1);
    const widest = Math.max(...lines.map((line) => wide(line, 1)));
    const high = Math.min(largest, Math.floor(room / widest));
    if (high >= smallest && (best === null || high > best.high * 1.25))
      best = { high, lines };
  }
  if (best !== null) return best;
  // One long word, as a file is called, or far too many: filled a line at a time, a word broken after a hyphen.
  const high = sizes.at(-1)![1];
  const lines = [""];
  for (const piece of all.flatMap((p) => p.split(/(?<=[-_.])/))) {
    const next = lines.at(-1)! + piece;
    if (lines.at(-1) === "" || wide(next.trimEnd(), high) <= room)
      lines[lines.length - 1] = next;
    else lines.push(piece);
  }
  const kept = lines.slice(0, sizes.length - 1);
  const rest = lines.slice(sizes.length - 1).join("");
  return {
    high,
    lines: [...kept, rest]
      .filter((line) => line !== "")
      .map((line) => fitWords(line.trim(), high, room, ownWidth)),
  };
}
const standing = ({ high, lines }: Title, x: number, y: number): Line[] =>
  lines.map((words, i) => ({ words, high, x, y: y + high + i * lead(high) }));

// ---------------------------------------------------------------- the credits
interface Credits {
  readonly wide: number;
  readonly tall: number;
  /** From their own left and top. */
  readonly all: readonly Credit[];
}
interface Way {
  readonly highs: readonly number[];
  readonly cols: readonly number[];
  /** Whether a name may be on two lines, and, when nothing else will do, cut. */
  readonly names: "whole" | "wrapped" | "cut";
  /** Between one person and the next, in heights of a name. */
  readonly apart?: number;
}
/** On one line or, where it has a space or a hyphen to break at, on two. Null where neither goes in. */
function nameIn(
  name: string,
  high: number,
  room: number,
  canCut: boolean,
): readonly string[] | null {
  if (wide(name, high) <= room) return [name];
  const parts = name.split(/(?<=[- ])/);
  let best: { lines: readonly string[]; most: number } | null = null;
  for (let i = 1; i < parts.length; i += 1) {
    const lines = [parts.slice(0, i), parts.slice(i)].map((p) =>
      p.join("").trim(),
    );
    const most = Math.max(...lines.map((line) => wide(line, high)));
    if ((most <= room || canCut) && (best === null || most < best.most))
      best = { lines, most };
  }
  if (canCut)
    return (best?.lines ?? [name]).map((line) =>
      fitWords(line, high, room, ownWidth),
    );
  return best && best.lines;
}
/** Everybody, as large as the room allows. Null where they do not all go in. */
function creditsIn(
  people: readonly SharedPerson[],
  room: number,
  height: number,
  { highs, cols, names, apart = 1.05 }: Way,
): Credits | null {
  if (people.length === 0) return { wide: 0, tall: 0, all: [] };
  for (const high of highs)
    for (const n of cols) {
      if (n > people.length) continue;
      const r = high * 0.42;
      const before = 2 * r + high * 0.52;
      const between = high * 1.5;
      const small = high * PERSONA;
      const rows = Math.ceil(people.length / n);
      const each = (room - between * (n - 1)) / n - before;
      // Whole names stand in columns as wide as each has to be.
      const set = people.map(({ name }) =>
        names === "whole" ? [name] : nameIn(name, high, each, names === "cut"),
      );
      if (set.some((lines) => lines === null)) continue;
      const lines = set as (readonly string[])[];
      const widest = people.map(
        ({ persona }, i) =>
          before +
          Math.max(
            ...lines[i]!.map((line) => wide(line, high)),
            persona === null ? 0 : wide(persona, small),
          ),
      );
      const columns = Array.from({ length: n }, (_, c) =>
        Math.max(0, ...widest.slice(c * rows, (c + 1) * rows)),
      );
      const across = columns.reduce((a, b) => a + b, 0) + between * (n - 1);
      if (across > room) continue;
      const tall = people.map(
        ({ persona }, i) =>
          high +
          (lines[i]!.length - 1) * high * WRAPPED +
          (persona === null ? 0 : small * UNDER),
      );
      // A row keeps its line across the columns.
      const row = Array.from({ length: rows }, (_, k) =>
        Math.max(...tall.filter((_, i) => i % rows === k)),
      );
      const gap = high * (people.some((p) => p.persona) ? apart : 0.86);
      const down = row.reduce((a, b) => a + b, 0) + gap * (rows - 1);
      if (down > height) continue;
      const sum = (of: readonly number[], to: number, and: number): number =>
        of.slice(0, to).reduce((a, b) => a + b + and, 0);
      return {
        ...{ wide: across, tall: down },
        all: people.map(({ slot, persona }, i) => {
          const x = sum(columns, Math.floor(i / rows), between);
          const y = sum(row, i % rows, gap) + high;
          const last = y + (lines[i]!.length - 1) * high * WRAPPED;
          return {
            slot,
            drop: [x + r, y - high * 0.46, r],
            name: lines[i]!.map((words, l) => ({
              ...{ words, high, x: x + before },
              y: y + l * high * WRAPPED,
            })),
            persona:
              persona === null
                ? null
                : {
                    ...{ words: persona, high: small, x: x + before },
                    y: last + small * UNDER,
                  },
          };
        }),
      };
    }
  return null;
}
const moved = ({ all }: Credits, x: number, y: number): readonly Credit[] => {
  const by = (line: Line): Line => ({ ...line, x: line.x + x, y: line.y + y });
  return all.map(({ slot, drop: [a, b, r], name, persona }) => ({
    slot,
    drop: [a + x, b + y, r],
    name: name.map(by),
    persona: persona && by(persona),
  }));
};
const down = (from: number, to: number): readonly number[] =>
  Array.from({ length: from - to + 1 }, (_, i) => from - i);

/**
 * The narrowest room, and in it the largest title, that hold everybody at a size to be read. The record comes out of its
 * sleeve by what is left. Names are whole at nearly any cost, and small before they are on two lines.
 */
function beside(
  title: string,
  people: readonly SharedPerson[],
  tall: number,
): { readonly room: number; readonly title: Title; readonly credits: Credits } {
  const cols = people.length <= 6 ? [1] : [2];
  const ways: readonly Omit<Way, "cols">[] = [
    { highs: down(30, 24), names: "whole" },
    { highs: down(23, 20), names: "whole" },
    { highs: down(30, 22), names: "wrapped" },
    { highs: down(21, 15), names: "wrapped" },
    { highs: down(18, 13), names: "cut" },
  ];
  const rooms = [264, 290, 320, 350, 380, 420, 460, 500, 540, 580];
  for (const way of ways)
    for (const room of way.names === "cut" ? rooms.slice(-1) : rooms)
      for (const most of [54, 48, 42, 38, 34]) {
        const set = titleIn(title, room, [
          [most, 32],
          [most, 28],
          [Math.min(most, 38), 25],
        ]);
        const height = tall - tallOf(set) - 32;
        for (const apart of [1.05, 0.9, 0.75]) {
          const credits = creditsIn(people, room, height, {
            ...{ ...way, cols, apart },
          });
          if (credits !== null) return { room, title: set, credits };
        }
      }
  throw new Error("a room of credits went in nowhere");
}

// ---------------------------------------------------------------- the pictures
/** The clay about the board, on the sleeve. */
const RIM = 20;
const square = (x: number, y: number, side: number): Box => [x, y, side, side];

export function setOut(solve: SharedSolve, shape: Shape): SetOut {
  const people = solve.people.slice(0, MOST_CREDITS);
  const [W, H] = SHAPES[shape];
  switch (shape) {
    case "wide":
      return wideOf(solve, people, W, H);
    case "tall":
      return tallOne(solve, people, W, H);
    case "page": {
      const [side, r] = [880, 415];
      const left = 60;
      return {
        record: [W - 70 - r, H / 2, r],
        label: true,
        sleeve: square(left, (H - side) / 2, side),
        board: [left + side / 2, H / 2, side - RIM * 3.4],
        ...{ lines: [], credits: [], maker: null },
      };
    }
    case "pageTall": {
      const [side, r] = [970, 400];
      const top = H - 57 - side;
      return {
        record: [W / 2, top - 203, r],
        label: true,
        sleeve: square((W - side) / 2, top, side),
        board: [W / 2, top + side / 2, side - RIM * 3.6],
        ...{ lines: [], credits: [], maker: null },
      };
    }
  }
}

function wideOf(
  solve: SharedSolve,
  people: readonly SharedPerson[],
  W: number,
  H: number,
): SetOut {
  const edge = 34;
  const [top, foot] = [62, 568];
  const { room, title, credits } = beside(solve.title, people, foot - top);
  const left = W - edge - room;
  const lines = standing(title, left, top);
  const all = moved(credits, left, foot - credits.tall);
  /** Between the record and the words. */
  const clear = 28;
  {
    const [side, r] = [500, 236];
    const x = left - clear - r;
    // Its label is far enough out to be read.
    if (x - (edge + side) > 62)
      return {
        record: [x, H / 2, r],
        label: true,
        sleeve: square(edge, (H - side) / 2, side),
        board: [edge + side / 2, H / 2, side - RIM * 2],
        ...{ lines, credits: all, maker: null },
      };
  }
  // The day, the time and whose picture it is go under the sleeve.
  const [side, r, y] = [470, 218, 42];
  const facts = {
    words: solve.facts.join("  ·  "),
    ...{ high: 19, x: edge + 4, y: foot - 2 },
  };
  return {
    record: [left - clear - r, y + side / 2, r],
    label: false,
    sleeve: square(edge, y, side),
    board: [edge + side / 2, y + side / 2, side - RIM * 1.9],
    lines: [...lines, facts],
    credits: all,
    maker: [edge + side - 114, foot - 28, 114],
  };
}

/** The record comes out of the top. The title and the credits are printed under the board. */
function tallOne(
  { title: name }: SharedSolve,
  people: readonly SharedPerson[],
  W: number,
  H: number,
): SetOut {
  const [sleeve, r] = [880, 372];
  const few = people.length <= 6;
  const room = sleeve - 90;
  const title = titleIn(name, room, [
    [64, 44],
    [50, 36],
  ]);
  const cols = few ? [2, 1] : [2];
  const ways: readonly (readonly [height: number, way: Way])[] = [
    [few ? 460 : 560, { highs: down(36, 27), cols, names: "whole" }],
    [600, { highs: down(36, 20), cols: [...cols].reverse(), names: "whole" }],
    [600, { highs: down(36, 20), cols: [...cols].reverse(), names: "wrapped" }],
    [640, { highs: down(30, 16), cols: cols.slice(-1), names: "cut" }],
  ];
  let credits: Credits | null = null;
  for (const [height, way] of ways)
    credits ??= creditsIn(people, room, height, way);
  if (credits === null) throw new Error("a room of credits went in nowhere");
  const [rim, over, between, foot] = [30, 40, 40, 46];
  const out = 2 * r - 185;
  const said =
    tallOf(title) + (credits.tall === 0 ? 0 : between + credits.tall);
  const under = over + said + foot;
  const board = Math.min(sleeve - 2 * rim, H - 2 * 70 - out - rim - under);
  const tall = rim + board + under;
  const top = (H - out - tall) / 2 + out;
  // From the board's left edge, or from as far left of it as it takes.
  const across = Math.max(
    credits.wide,
    ...title.lines.map((line) => wide(line, title.high)),
  );
  const left = Math.min((W - board) / 2, (W + room) / 2 - across);
  const words = top + rim + board + over;
  return {
    record: [W / 2, top - out + r, r],
    label: true,
    sleeve: [(W - sleeve) / 2, top, sleeve, tall],
    board: [W / 2, top + rim + board / 2, board],
    lines: standing(title, left, words),
    credits: moved(credits, left, words + tallOf(title) + between),
    maker: null,
  };
}
