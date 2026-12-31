// Where the solve page's panels stand on a desk or a tablet, from the room there is and the puzzle's
// shape (design/solve/FRAME.md). Pure: no page, no clock, no storage.
//
// Everything it is given holds still for a whole solve: the window, the text size, the puzzle,
// the person's own choice, and whether the on-screen keys stand. So what it returns does too.
// Who is here, which clue is chosen and what the room is doing are never inputs, so they cannot
// move the board. And the board's own rect never depends on the clues, only on the window and
// the grid's size, so a page that has not read the puzzle yet draws the board where it will
// stand.

/** Where the clues stand, seen from the board. `sides` is Across on the left and Down on the right. */
export type Place = "sides" | "right" | "left" | "under";
export const PLACES: readonly Place[] = ["sides", "right", "left", "under"];
/** The places a person can put the clues. Over the on-screen keys only a side holds: the rest wait until
 * the keys are away. */
export const placesOf = (keys: boolean): readonly Place[] =>
  keys ? PLACES.filter((place) => besideOf(place) === 1) : PLACES;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Shape {
  readonly cols: number;
  readonly rows: number;
  /** The length of each clue, in characters. */
  readonly across: readonly number[];
  readonly down: readonly number[];
}

export interface Ask {
  /** The room under the toolbar, in points, with the keys' own room at its foot. */
  readonly width: number;
  readonly height: number;
  /** One text size, in points: 16, or 32 at 200% text. */
  readonly em: number;
  readonly shape: Shape;
  /** The person's choice, or null for the page's own. */
  readonly place: Place | null;
  /** The board's share of its largest size, once the person has set one. */
  readonly board: number | null;
  /** The points at the foot of the room that the on-screen keys have (W8), or 0 while they are away. The
   * board has all the height they leave: the clue and the reactions go beside it, or under it in an
   * upright window. */
  readonly keys: number;
  /** The keys have gone, at a finish. The board and all round it stay as they were over them, and the
   * finished room's story goes down to the window's foot. */
  readonly freed?: boolean;
}

export interface List extends Rect {
  /** Newspaper columns inside the list. */
  readonly columns: number;
}
/** The line between the board and the clues beside it, which drags the board's edge. */
export interface Line {
  readonly side: "left" | "right";
  readonly x: number;
  readonly y: number;
  readonly h: number;
}
export interface Solved {
  readonly place: Place;
  readonly board: Rect;
  /** The chosen clue, or the room's check vote in its place. */
  readonly band: Rect;
  /** The reactions. */
  readonly tray: Rect;
  /** Null in an upright window over the keys: the lists are behind a button in the band. */
  readonly across: List | null;
  readonly down: List | null;
  /** The people stand at the foot of Down. Not in an upright or a short window. */
  readonly people: boolean;
  /** One column beside the board or under it, for what is not a list of clues: the finished room's
   * story, the analysis. */
  readonly story: Rect;
  /** The other side of the board, where there is one. */
  readonly spare: Rect | null;
  /** All the room on the story's side, to the window's edge. */
  readonly beyond: Rect;
  readonly lines: readonly Line[];
  /** The board's share of its largest size, and the points a line moves for all of it. */
  readonly share: number;
  readonly travel: number;
}

// Points, for a space or a board. The rest are in text sizes, so they grow with the text.

/** The longest side a board is ever drawn at: past this the eyes travel further for nothing. */
const BOARD = 1000;
/** Between the board and a list, and between two columns. */
const GAP = 20;
const EDGE = 16;
const TOP = 8;
/** The largest square, which is what holds a small puzzle. Never past a tenth of the room's height. */
const SQUARE = { least: 4, most: 6 };
/** The band and the tray. The band holds a clue of any length in its one height (ui/Clues.tsx), so
 * no clue moves the board. */
const BAND = 3.25;
const TRAY = 3.5;
/** The band is never narrower than this, whatever the board is. */
const BAND_WIDTH = 26;
/** One column of clues: the least that costs the board size, the least where there is room for more
 * than one, and the most. */
const LIST = { least: 17, column: 13.75, most: 24 };
/** The narrowest column: beside a board a person has made as large as it goes, or one over the keys. */
const NARROW = 11;
const COLUMNS = 3;
/** The people at a list's foot: their heading and four or five rows. Room is kept for them whoever is
 * here. */
const PEOPLE = 11;
/** The least height for clues under the board, and the most of the room that may take. */
const UNDER = { least: 20, share: 0.32 };
/** Under this a square is small for want of height: the band and the tray go beside the board, and it
 * has their height. */
const SHORT = 1.7;
/** The least square a person's own choice may leave. */
const FLOOR = 1.125;
/** What the board keeps of its size when the rest gives each side a second column. */
const KEEP = 0.96;
/** The smallest board a person can drag to. */
export const SMALLEST = 0.5;

const clamp = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(high, value));
const centred = (outer: number, inner: number): number =>
  Math.round((outer - inner) / 2);
const spread = (columns: number, width: number): number =>
  columns * width + (columns - 1) * GAP;

/** The height a list asks for with every clue of it showing, in this many columns this wide. */
export function listHeight(
  clues: readonly number[],
  width: number,
  columns: number,
  em: number,
): number {
  const text = width - 3.4 * em;
  const rows = clues.reduce((sum, letters) => {
    const lines = Math.max(1, Math.ceil((letters * 0.45 * em) / text));
    return sum + (lines * 1.25 + 0.5) * em;
  }, 0);
  // Columns never break in quite the best place: a row of slack.
  return 2.4 * em + rows / columns + (columns > 1 ? 1.75 * em : 0);
}

const besideOf = (place: Place): number =>
  place === "sides" ? 2 : place === "under" ? 0 : 1;

function sizesOf({ shape, em, height }: Ask) {
  const { cols, rows } = shape;
  return {
    cap: Math.min(
      clamp(height / 10, SQUARE.least * em, SQUARE.most * em),
      BOARD / Math.max(cols, rows),
    ),
    band: Math.round(BAND * em),
    tray: Math.round(TRAY * em),
  };
}

/** The largest square a place gives, with lists of this width beside the board. `aside`: the band and the
 * tray stand beside the board, and it has their height. `alone`: they stand under it, and there is no
 * list. */
function squareFor(
  ask: Ask,
  place: Place,
  list: number,
): { square: number; aside: boolean; alone: boolean } {
  const { cap, band, tray } = sizesOf(ask);
  const { cols, rows } = ask.shape;
  const beside = besideOf(place);
  const across = (ask.width - 2 * EDGE - beside * (list + GAP)) / cols;
  const under =
    place === "under"
      ? Math.min(UNDER.least * ask.em, UNDER.share * ask.height)
      : 0;
  const all = ask.height - 2 * TOP;
  const square = Math.min(cap, across, (all - band - tray - under) / rows);
  if (place === "sides") return { square, aside: false, alone: false };
  const free = Math.min(
    cap,
    across,
    (place === "under" ? all - band - tray : all) / rows,
  );
  // Over the keys every point counts. A puzzle small enough for its largest square keeps its band.
  const gives =
    ask.keys > 0
      ? free > square
      : beside === 1 && square < SHORT * ask.em && free > square * 1.08;
  return {
    square: gives ? free : square,
    aside: gives && beside === 1,
    alone: gives && beside === 0,
  };
}

/** The page's own choice: the largest board, and then the most clues. Clues either side cost the
 * board nothing in a wide window, one column beside it is next, and an upright window has its room
 * under the board. */
export function usualPlace(ask: Ask): Place {
  const list = LIST.least * ask.em;
  const sides = squareFor(ask, "sides", list).square;
  const one = squareFor(ask, "right", list).square;
  const under = squareFor(ask, "under", list).square;
  const near = ask.keys > 0 ? 1 : 0.96;
  if (sides >= near * one && sides >= near * under) return "sides";
  return one >= 0.92 * under ? "right" : "under";
}

interface Lists {
  /** The width of a side's lists together. */
  readonly width: number;
  /** Both lists on one side stand next to each other, or one over the other. */
  readonly pair: boolean;
  /** Each list's own columns. */
  readonly columns: number;
}

/** The lists in the room a side has. How many columns there is room for is the window's matter. With
 * the clues either side, how many are used is the clues', which moves only the lists' outer edge. */
function listsIn(
  ask: Ask,
  place: Place,
  room: number,
  height: number,
  /** The person set this width, so the lists fill it. */
  fill: boolean,
): Lists {
  const { em, shape } = ask;
  const holdsOf = (column: number): number =>
    Math.floor((room + GAP) / (column * em + GAP));
  const most = Math.max(
    1,
    holdsOf(LIST.column),
    // The keys leave little height, so the lists stand next to each other sooner.
    ask.keys > 0 && place !== "sides" ? Math.min(2, holdsOf(NARROW)) : 0,
  );
  const widthOf = (columns: number): number => {
    const width = (room - (columns - 1) * GAP) / columns;
    return Math.floor(fill ? width : Math.min(width, LIST.most * em));
  };
  if (place !== "sides") {
    const each = Math.min(2, Math.floor(most / 2));
    if (each > 0)
      return {
        width: spread(2 * each, widthOf(2 * each)),
        pair: true,
        columns: each,
      };
    const width = fill ? room : Math.min(room, 1.2 * LIST.most * em);
    return { width: Math.floor(width), pair: false, columns: 1 };
  }
  const holds = (columns: number): boolean => {
    const width = widthOf(columns);
    return (
      listHeight(shape.across, width, columns, em) <= height &&
      listHeight(shape.down, width, columns, em) + PEOPLE * em <= height
    );
  };
  let columns = 1;
  while (columns < Math.min(COLUMNS, most) && !holds(columns)) columns += 1;
  return { width: spread(columns, widthOf(columns)), pair: false, columns };
}

/** What the keys leave: the room over them, and of a person's choice a side. The rest of it waits, and is
 * the page's own till then. */
const overKeys = (ask: Ask): Ask => ({
  ...ask,
  height: ask.height - ask.keys,
  place:
    ask.place !== null && placesOf(true).includes(ask.place) ? ask.place : null,
  board: null,
});

export function solve(chosen: Ask): Solved {
  const ask = chosen.keys > 0 ? overKeys(chosen) : chosen;
  const { width: W, height: H, em, shape } = ask;
  const { cap, band, tray } = sizesOf(ask);
  const inner = W - 2 * EDGE;
  const all = H - 2 * TOP;
  const least = LIST.least * em;

  // A choice that would leave the squares too small waits for a window that holds it.
  const place =
    ask.place !== null &&
    squareFor(ask, ask.place, 0.8 * least).square >= FLOOR * em
      ? ask.place
      : usualPlace(ask);
  const beside = besideOf(place);

  // The board, and the lists beside it in what it leaves. The middle column is the board's, or a
  // readable band's over a small one.
  const { square: usual, aside, alone } = squareFor(ask, place, least);
  let square = usual;
  const middleOf = (at: number): number =>
    Math.max(
      Math.floor(at * shape.cols),
      ask.keys > 0 && aside
        ? 0
        : Math.min(BAND_WIDTH * em, inner - beside * (least + GAP)),
    );
  const roomOf = (at: number): number =>
    (inner - middleOf(at)) / Math.max(1, beside) - GAP;
  let lists: Lists = { width: 0, pair: false, columns: 1 };
  let largest = square;
  let travel = 0;
  if (beside > 0) {
    const two = spread(2, LIST.column * em);
    if (roomOf(square) < two && ask.keys === 0) {
      const less = squareFor(ask, place, two).square;
      if (less >= KEEP * square && roomOf(less) >= two - 1) square = less;
    }
    lists = listsIn(ask, place, Math.max(least, roomOf(square)), all, false);
    // A person's own size moves the board's edge. The outer edges stay, and what the board gives up
    // the lists take.
    const outer = middleOf(square) + beside * (lists.width + GAP);
    largest = Math.max(
      square,
      Math.min(
        squareFor(ask, place, NARROW * em).square,
        (outer - beside * (NARROW * em + GAP)) / shape.cols,
      ),
    );
    travel = (largest * shape.cols) / beside;
    if (ask.board !== null) {
      square = largest * clamp(ask.board, SMALLEST, 1);
      const width = (outer - middleOf(square)) / beside - GAP;
      lists = listsIn(ask, place, width, all, true);
    }
  }
  const w = Math.floor(square * shape.cols);
  const h = Math.round((w * shape.rows) / shape.cols);
  const list = lists.width;
  const middle = beside > 0 ? middleOf(square) : Math.max(w, middleOf(square));

  // Down the page. Only a board at its largest has height to spare over it; one as wide as its column
  // starts at the top with its lists.
  const column = aside ? h : band + h + tray;
  const spare = Math.max(0, all - column);
  const y =
    TOP +
    ((place === "under" && !alone) || square < 0.99 * cap
      ? 0
      : Math.round(spare * 0.4));
  const each = lists.pair ? (list - GAP) / 2 : list;
  const columnWidth = (each - (lists.columns - 1) * GAP) / lists.columns;
  const tall = {
    across: listHeight(shape.across, columnWidth, lists.columns, em),
    down: listHeight(shape.down, columnWidth, lists.columns, em) + PEOPLE * em,
  };
  const stacked = beside === 1 && !lists.pair;
  const wants = stacked
    ? tall.across + tall.down
    : Math.max(tall.across, tall.down);
  const frame =
    place === "under" ? all : Math.min(TOP + all - y, Math.max(column, wants));

  // Across the page: one group, in the middle of the window.
  const group = middle + beside * (list + GAP);
  const x0 = centred(W, group);
  const mx = x0 + (place === "sides" || place === "left" ? list + GAP : 0);
  const board: Rect = {
    x: mx + centred(middle, w),
    y: aside || alone ? y : y + band,
    w,
    h,
  };
  const left: Rect = { x: x0, y, w: list, h: frame };
  const right: Rect = { x: mx + middle + GAP, y, w: list, h: frame };
  const side = place === "left" ? left : right;

  const inLeft = mx - GAP / 2;
  const inRight = mx + middle + GAP / 2;
  const lines: Line[] = [];
  // A size of the person's own waits while the keys stand, so there is no line to drag.
  if (ask.keys === 0) {
    if (place === "sides" || place === "left")
      lines.push({ side: "left", x: inLeft, y, h: frame });
    if (place === "sides" || place === "right")
      lines.push({ side: "right", x: inRight, y, h: frame });
  }
  const common = {
    place,
    board,
    lines,
    share: square / largest,
    travel,
  };

  // The finished room's story: down to the window's foot, once the keys have left it their room.
  const toFoot = (rect: Rect): Rect =>
    ask.freed === true ? { ...rect, h: H + ask.keys - TOP - rect.y } : rect;

  if (alone) {
    const bandAt = board.y + h;
    const wide = Math.min(inner, STORY * em);
    return {
      ...common,
      band: { x: mx, y: bandAt, w: middle, h: band },
      tray: { x: mx, y: bandAt + band, w: middle, h: tray },
      across: null,
      down: null,
      people: false,
      // The reactions have gone by the time there is a story.
      story: toFoot({
        x: centred(W, wide),
        y: bandAt + band,
        w: wide,
        h: H - TOP - bandAt - band,
      }),
      spare: null,
      beyond: { x: 0, y: bandAt, w: W, h: H - bandAt },
    };
  }
  if (place === "under") {
    const top = board.y + h + tray;
    const wide = Math.min(inner, 60 * em + GAP);
    const under: Rect = {
      x: centred(W, wide),
      y: top,
      w: wide,
      h: H - TOP - top,
    };
    const half = { ...under, w: (wide - GAP) / 2, columns: 1 };
    return {
      ...common,
      band: { x: mx, y, w: middle, h: band },
      tray: { x: mx, y: board.y + h, w: middle, h: tray },
      across: half,
      down: { ...half, x: half.x + half.w + GAP },
      people: false,
      story: toFoot({
        ...under,
        x: centred(W, Math.min(wide, STORY * em)),
        w: Math.min(wide, STORY * em),
      }),
      spare: null,
      beyond: { x: 0, y: top, w: W, h: H - top },
    };
  }

  // Beside the board in a short window, the band is at the head of the column and the tray at its
  // foot. The band is taller there, where it is narrow.
  const head = aside ? Math.round(1.3 * band) : 0;
  const area: Rect = {
    ...side,
    y: side.y + head,
    h: side.h - head - (aside ? tray : 0),
  };
  let across: List;
  let down: List;
  if (place === "sides") {
    across = { ...left, columns: lists.columns };
    down = { ...right, columns: lists.columns };
  } else if (lists.pair) {
    across = { ...area, w: each, columns: lists.columns };
    down = { ...across, x: area.x + each + GAP };
  } else {
    // Across over Down, as much of each: Down has the people under it as well.
    const people = aside ? 0 : Math.min(PEOPLE * em, area.h / 3);
    const split = Math.round((area.h - people) / 2);
    across = { ...area, h: split, columns: 1 };
    down = { ...area, y: area.y + split, h: area.h - split, columns: 1 };
  }
  const line = place === "left" ? inLeft : inRight;
  return {
    ...common,
    band: aside ? { ...side, h: head } : { x: mx, y, w: middle, h: band },
    tray: aside
      ? { ...side, y: side.y + side.h - tray, h: tray }
      : { x: mx, y: board.y + h, w: middle, h: tray },
    across,
    down,
    people: !aside,
    story: toFoot(storyIn(area, em, place === "left" ? "left" : "right", W)),
    spare: place === "sides" ? toFoot(storyIn(left, em, "left", W)) : null,
    beyond:
      place === "left"
        ? { x: 0, y: 0, w: line, h: H }
        : { x: line, y: 0, w: W - line, h: H },
  };
}

/** A story is one column to read, against the board: never wider than this. In a narrow column it
 * takes the margins as well. */
const STORY = 45;
function storyIn(
  rect: Rect,
  em: number,
  side: "left" | "right",
  window: number,
): Rect {
  const start = side === "left" ? Math.max(4, rect.x - 12) : rect.x - GAP / 2;
  const end =
    side === "left"
      ? rect.x + rect.w + GAP / 2
      : Math.min(window - 4, rect.x + rect.w + 12);
  const w = Math.min(end - start, STORY * em);
  return { ...rect, x: side === "left" ? end - w : start, w };
}

/** The share of its largest size a board has once its line has moved `by` points toward the window's
 * edge from where `from` had it. */
export const shareAfter = (
  { share, travel }: Pick<Solved, "share" | "travel">,
  by: number,
): number => clamp(share + (travel === 0 ? 0 : by / travel), SMALLEST, 1);
