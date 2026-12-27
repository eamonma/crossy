// The lettering cut into the back of a puzzle: one line for each stroke, as a pantograph engraves an instrument's
// panel. It is in no font, so it is one lettering on every platform (vectors/long-player/letters.json). Pure.
import { LETTERS, NUMBERS } from "./numbers";
import type { NumberedSide } from "./numbers";

/** Right, and down from where the letters stand. */
export type Point = readonly [number, number];
export type Stroke = readonly Point[];
/** How wide words are in the phone's own face, in their own heights. */
export type OwnWidth = (words: string) => number;

interface Letter {
  readonly wide: number;
  readonly sides: string;
  readonly strokes: readonly Stroke[];
}

function strokesOf(cut: string, dx = 0, dy = 0): Stroke[] {
  const strokes: Point[][] = [];
  for (const part of cut.match(/[MLE][^MLE]*/g) ?? []) {
    const n = part.slice(1).trim().split(" ").map(Number);
    const [a = 0, b = 0, rx = 0, ry = 0, from = 0, to = 0] = n;
    if (part[0] === "M") strokes.push([[a + dx, b + dy]]);
    else if (part[0] === "L") strokes.at(-1)!.push([a + dx, b + dy]);
    else {
      const steps = Math.max(1, Math.ceil(Math.abs(to - from) / LETTERS.step));
      for (let i = 0; i <= steps; i += 1) {
        const t = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
        strokes
          .at(-1)!
          .push([a + rx * Math.cos(t) + dx, b + ry * Math.sin(t) + dy]);
      }
    }
  }
  return strokes;
}

const made = new Map<string, Letter | null>();
function letterOf(c: string): Letter | null {
  let letter = made.get(c);
  if (letter === undefined) made.set(c, (letter = make(c)));
  return letter;
}
function make(c: string): Letter | null {
  const own = LETTERS.cuts[c];
  if (own !== undefined) return { ...own, strokes: strokesOf(own.cut) };
  const [crossed, stroke] = LETTERS.crossed[c] ?? [];
  if (crossed !== undefined) {
    const base = letterOf(crossed)!;
    return { ...base, strokes: [...base.strokes, ...strokesOf(stroke!)] };
  }
  const [plain, name] = LETTERS.accented[c] ?? [];
  if (plain === undefined) return null;
  const base = letterOf(plain)!;
  const { cut, under } = LETTERS.marks[name!]!;
  const { tall, middle } = LETTERS;
  const up = !under && tall.of.includes(plain) ? tall.by : 0;
  const over = middle[plain] ?? base.wide / 2;
  return { ...base, strokes: [...base.strokes, ...strokesOf(cut, over, -up)] };
}

/** Every letter of these is there to be cut. Words with one that is not are drawn in the phone's own face. */
export const canCut = (words: string): boolean =>
  [...words.normalize("NFC")].every((c) => c === " " || letterOf(c) !== null);

/** Each letter and where it starts, 100 high. */
function set(words: string) {
  const letters: { readonly letter: Letter; readonly x: number }[] = [];
  let x = 0;
  let last: { readonly letter: Letter; readonly c: string } | null = null;
  const room = (side: string | undefined): number =>
    LETTERS.room[side as NumberedSide];
  for (const c of words.normalize("NFC")) {
    const letter = c === " " ? null : letterOf(c);
    if (letter === null) {
      x += LETTERS.space;
      last = null;
      continue;
    }
    if (last !== null)
      x +=
        room(last.letter.sides[1]) +
        room(letter.sides[0]) +
        (LETTERS.closer[last.c + c] ?? 0);
    else if (letters.length > 0) x += LETTERS.unspaced;
    letters.push({ letter, x });
    x += letter.wide;
    last = { letter, c };
  }
  return { letters, width: x };
}

export function widthOf(words: string, high: number, own: OwnWidth): number {
  return canCut(words)
    ? (set(words).width * high) / 100
    : own(words.normalize("NFC")) * high;
}

/** The words, starting at 0 and standing on 0. */
export function cutWords(
  words: string,
  high: number,
): { readonly strokes: readonly Stroke[]; readonly width: number } {
  const k = high / 100;
  const { letters, width } = set(words);
  return {
    strokes: letters.flatMap(({ letter, x }) =>
      letter.strokes.map((stroke) =>
        stroke.map(([a, b]): Point => [(a + x) * k, b * k]),
      ),
    ),
    width: width * k,
  };
}

/** Where words stand round a circle: `r` is where their feet are, and `at` their middle, in degrees. */
export interface Round {
  readonly r: number;
  readonly at: number;
  /** Under the middle, and upright all the same. */
  readonly foot: boolean;
}
/** The circle such words are measured along, halfway up them or near it. */
export const measuredOn = ({ r, foot }: Round, high: number): number =>
  r + (foot ? -1 : 1) * high * NUMBERS.names.middle;

/** The words round a circle about 0. */
export function cutRound(
  words: string,
  high: number,
  round: Round,
): readonly Stroke[] {
  const k = high / 100;
  const { letters, width } = set(words);
  const on = measuredOn(round, high);
  const way = round.foot ? -1 : 1;
  return letters.flatMap(({ letter, x }) => {
    const along = (x + letter.wide / 2 - width / 2) * k;
    const turn = (round.at * Math.PI) / 180 + (way * along) / on;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return letter.strokes.map((stroke) =>
      stroke.map(([a, b]): Point => {
        const [right, out] = [
          (a - letter.wide / 2) * k * way,
          round.r - b * k * way,
        ];
        return [c * out - s * right, s * out + c * right];
      }),
    );
  });
}

/** As much of the words as goes in, by width, and an ellipsis for the rest. */
export function fitWords(
  words: string,
  high: number,
  room: number,
  own: OwnWidth,
): string {
  if (widthOf(words, high, own) <= room) return words;
  const all = [...words];
  while (all.length > 1) {
    all.pop();
    const less = `${all.join("").trimEnd()}…`;
    if (widthOf(less, high, own) <= room) return less;
  }
  return "…";
}
