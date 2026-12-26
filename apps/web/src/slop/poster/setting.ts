// How large the words are cast on the poster, and in which of its two faces. Letters go down in steps, so
// they hold still for most keys, and they only grow again with room to spare, so one key back and forth at
// an edge does not make the poster breathe. Pure: how wide a character is comes from outside.
//
// The field over the letters breaks its lines as a browser does, so this counts rows by the same rule: at a
// space, and inside a word only where the word is wider than the whole row.

/** `wide` is the poster's own face. `narrow` is for a prompt that has no room for wide letters. */
export type Face = "wide" | "narrow";

export interface Setting {
  readonly face: Face;
  /** The size of the letters, in pixels. */
  readonly em: number;
  readonly rows: number;
  /** Not all of it fits, and the field scrolls to the caret. */
  readonly scrolls: boolean;
  /** How wide the rows are, in pixels, where that is less than there is room for. */
  readonly measure?: number;
}

export interface Room {
  readonly wide: number;
  readonly tall: number;
}

/** A character's width in ems. */
export type Advance = (face: Face, character: string) => number;

/** A row's height, in ems. poster.css has the same two. */
export const LINE: Readonly<Record<Face, number>> = { wide: 1.06, narrow: 1.2 };
const STEP: Readonly<Record<Face, number>> = { wide: 0.86, narrow: 0.93 };
/** Between the letters of an example, in ems. They are faint, and without it the dark edge that keeps an I
 * from its neighbours is too faint to. */
export const AIR = 0.05;
/** The dark edge of the metal is wider than its letter. */
const EDGE = 0.16;
/** Wide letters under this are hard to read. */
const LEAST_WIDE = 42;
const LEAST = 27;

/** The largest letters there are, for one word. */
const most = ({ wide, tall }: Room): number =>
  Math.max(44, Math.min(wide * 0.27, tall * 0.36));

interface Laid {
  readonly rows: number;
  /** A word is wider than a row. */
  readonly broken: boolean;
  /** One or two letters have the first row to themselves. */
  readonly alone: boolean;
  /** Or the last. */
  readonly left: boolean;
}

function lay(
  text: string,
  face: Face,
  measure: number,
  advance: Advance,
): Laid {
  const row = Math.max(0.1, measure - EDGE);
  const space = advance(face, " ");
  let rows = 1;
  let used = 0;
  let first = 0;
  let last = 0;
  let broken = false;
  text.split(" ").forEach((word, i) => {
    let wide = 0;
    for (const character of word) wide += advance(face, character);
    if (used > 0 && used + space + wide > row) {
      rows += 1;
      used = 0;
      last = 0;
    } else if (i > 0) used += space;
    if (rows === 1) first += word.length;
    last += word.length;
    used += wide;
    if (wide > row) {
      broken = true;
      const over = Math.ceil(wide / row);
      rows += over - 1;
      used = wide - (over - 1) * row;
    }
  });
  const few = (letters: number): boolean =>
    rows > 1 && letters > 0 && letters < 3;
  return { rows, broken, alone: few(first), left: few(last) };
}

const tallOf = (face: Face, em: number, rows: number): number =>
  // The edge of the metal, over the first row and under the last.
  rows * LINE[face] * em + 12;

/** `spare` is how much of each row is left alone, in ems. */
function fitted(
  text: string,
  room: Room,
  advance: Advance,
  spare: number,
): Setting {
  const top = most(room);
  for (const face of ["wide", "narrow"] as const) {
    const least = Math.min(top, face === "wide" ? LEAST_WIDE : LEAST);
    /** Fits, but for a short word alone on the first row. */
    let nearly: Setting | null = null;
    for (let em = top; em >= least - 0.01; em *= STEP[face]) {
      const laid = lay(text, face, room.wide / em - spare, advance);
      if (laid.broken || tallOf(face, em, laid.rows) > room.tall) continue;
      const set = { face, em, rows: laid.rows, scrolls: false };
      if (!laid.alone) return set;
      nearly ??= set;
      // Much smaller letters are a worse poster than "a" on a row of its own.
      if (em < nearly.em * 0.6) break;
    }
    if (nearly !== null) return nearly;
  }
  const em = Math.min(top, LEAST);
  const { rows } = lay(text, "narrow", room.wide / em, advance);
  return {
    face: "narrow",
    em,
    rows,
    scrolls: tallOf("narrow", em, rows) > room.tall,
  };
}

/** Rows a little shorter, so that the last one takes a word along. The letters are as large as they were. */
function gathered(text: string, room: Room, advance: Advance, set: Setting) {
  const { face, em, scrolls } = set;
  const laidIn = (wide: number) => lay(text, face, wide / em, advance);
  if (scrolls || !laidIn(room.wide).left) return set;
  for (let share = 0.98; share > 0.6; share -= 0.02) {
    const measure = Math.floor(room.wide * share);
    const { rows, broken, alone, left } = laidIn(measure);
    if (broken || tallOf(face, em, rows) > room.tall) break;
    if (!alone && !left) return { ...set, rows, measure };
  }
  return set;
}

const larger = (a: Setting, b: Setting): boolean =>
  a.face === b.face ? a.em > b.em : a.face === "wide";

/** `was`: how the prompt was set one key ago, in this room. `done`: nobody is in the middle of a word, so the
 * last row is looked at as well. */
export function setting(
  text: string,
  room: Room,
  advance: Advance,
  was: Setting | null = null,
  done = false,
): Setting {
  const set = steady(text, room, advance, was);
  return done ? gathered(text, room, advance, set) : set;
}

function steady(
  text: string,
  room: Room,
  advance: Advance,
  was: Setting | null,
): Setting {
  const now = fitted(text, room, advance, 0);
  if (was === null || was.scrolls || !larger(now, was)) return now;
  // Larger than it was: only once every row could take one more of the widest letter.
  const sure = fitted(text, room, advance, 1.25);
  if (larger(sure, was)) return now;
  const laid = lay(text, was.face, room.wide / was.em, advance);
  return !laid.broken && tallOf(was.face, was.em, laid.rows) <= room.tall
    ? { face: was.face, em: was.em, rows: laid.rows, scrolls: false }
    : now;
}
