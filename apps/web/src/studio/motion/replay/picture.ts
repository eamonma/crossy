// What the grid shows at a moment, worked out from the state before the step and after it. One
// colour, one meaning: amber is the entry in hand, teal is how few words are left, red is where none
// are, and green is a theme entry, as everywhere in the Studio.
import { BuildCode, GaveUp, TraceCode } from "@crossy/studio-desk";
import type { TraceState } from "@crossy/studio-desk";
import type { StepAnswer } from "../../contracts";
import type { Moment, Run } from "./run";

/** Words left, written in a square: from one number down to another. */
export interface Count {
  readonly square: number;
  /** What it counts down from, when it changes here. */
  readonly from?: number;
  readonly to: number;
  /** `none`: the square where the words ran out. `hand`: for the entry in hand. */
  readonly kind: "left" | "none" | "hand";
  /** When it starts, and how long it takes, in milliseconds. */
  readonly delay: number;
  readonly ms: number;
}

export interface Picture {
  /** By square: a letter's character code, or 0. */
  readonly letters: Uint8Array;
  /** By square, nought to one: how black, and how few words are left. */
  readonly black: Uint8Array;
  readonly heat: Float32Array;
  readonly theme: readonly number[];
  readonly numbered: boolean;
  /** The entry in hand. Its letters go in one after another when they are `written`. */
  readonly hand: readonly number[];
  readonly written: boolean;
  /** The entries that carry a change to the one it leaves with no words, and that one. */
  readonly between: readonly number[];
  readonly dead: readonly number[];
  readonly counts: readonly Count[];
}

/** How dark a square is for the words its harder entry has left: darkest at 2, clear at 30,000. */
export const heatOf = (words: number): number =>
  words <= 1
    ? 0
    : Math.max(0, 1 - Math.log(words / 2) / Math.log(15_000)) ** 1.15;

const codeOf = (letter: string | undefined): number =>
  letter === undefined || letter === "" ? 0 : letter.charCodeAt(0);

export function pictureOf(
  run: Run,
  moment: Moment,
  {
    fast = false,
    answer = null,
  }: {
    /** Too quick to read: only the letters, and the entry they are in. */
    fast?: boolean;
    /** Why the word failed, once it is known. */
    answer?: StepAnswer | null;
  } = {},
): Picture {
  return moment.part === "build"
    ? pictureOfBuild(run, moment)
    : pictureOfFill(run, moment, fast, answer);
}

function resting(run: Run, state: TraceState): Picture {
  const fill = run.fill!;
  const squares = run.shape.cols * run.shape.rows;
  const letters = new Uint8Array(squares);
  const heat = new Float32Array(squares);
  for (let q = 0; q < squares; q++) {
    const [across, down] = fill.slotsAt(q);
    if ((across < 0 && down < 0) || run.own.has(q)) continue;
    letters[q] = codeOf(fill.letterAt(state, q));
    if (letters[q] !== 0) continue;
    heat[q] = heatOf(
      Math.min(
        across < 0 ? Infinity : state.counts[across]!,
        down < 0 ? Infinity : state.counts[down]!,
      ),
    );
  }
  const made = run.build;
  return {
    letters,
    heat,
    black: made?.end.black ?? new Uint8Array(squares),
    theme: made
      ? [
          ...run.theme,
          ...made.end.places.flatMap((place, i) =>
            place === null ? [] : made.squaresOf(i, place),
          ),
        ]
      : [],
    numbered: true,
    hand: [],
    written: false,
    between: [],
    dead: [],
    counts: [],
  };
}

/** An open square of an entry to write its words left in: the nearest to `near`, after it first. */
function openSquare(
  squares: readonly number[],
  near: number,
  taken: (square: number) => boolean,
): number | undefined {
  const at = squares.indexOf(near);
  return squares
    .map((square, i) => ({ square, away: i > at ? i - at : at - i + 0.5 }))
    .filter(({ square }) => square !== near && !taken(square))
    .sort((a, b) => a.away - b.away)[0]?.square;
}

function pictureOfFill(
  run: Run,
  { at, before, after }: Extract<Moment, { part: "fill" }>,
  fast: boolean,
  answer: StepAnswer | null,
): Picture {
  const fill = run.fill!;
  const rest = resting(run, after);
  if (at < 0) return rest;
  const { code, slot, word, count, dead, square } = fill.stepAt(at);
  const squaresOf = (i: number) => fill.open.slots[i]?.squares ?? [];
  const hand = squaresOf(slot);
  if (fast) return code === TraceCode.Try ? { ...rest, hand } : rest;
  const holds =
    (letters: Uint8Array, used: ReadonlySet<number>) => (q: number) =>
      letters[q] !== 0 || run.own.has(q) || used.has(q);
  const used = new Set<number>();
  const counts: Count[] = [];
  switch (code) {
    case TraceCode.Pick: {
      const open = hand.find((q) => !holds(rest.letters, used)(q));
      return {
        ...rest,
        hand,
        counts:
          open === undefined
            ? []
            : [{ square: open, to: count, kind: "hand", delay: 160, ms: 1 }],
      };
    }
    case TraceCode.Try:
      fill.crossings(slot).forEach((crossing, i) => {
        if (crossing < 0 || before.counts[crossing]! <= 1) return;
        const open = openSquare(
          squaresOf(crossing),
          hand[i]!,
          holds(rest.letters, used),
        );
        if (open === undefined) return;
        used.add(open);
        counts.push({
          square: open,
          from: before.counts[crossing]!,
          to: after.counts[crossing]!,
          kind: "left",
          delay: 380,
          ms: 520,
        });
      });
      return { ...rest, hand, written: true, counts };
    case TraceCode.Dead: {
      const letters = rest.letters.slice();
      const { offsets } = fill.open.slots[slot]!;
      hand.forEach((q, i) => {
        if (!run.own.has(q))
          letters[q] = codeOf(fill.words[word]![offsets[i]!]);
      });
      const tried = { ...rest, letters, hand, written: true };
      if (dead < 0) return { ...tried, dead: hand };
      if (square < 0) return { ...tried, dead: squaresOf(dead) };
      // Nothing is written over where the words ran out.
      for (const q of squaresOf(dead)) used.add(q);
      const between: number[] = [];
      for (const { entry, after: left } of answer?.cause?.reach ?? []) {
        if (entry === dead) continue;
        const squares = squaresOf(entry);
        between.push(...squares);
        const near = squares.find((q) => hand.includes(q)) ?? squares[0]!;
        const open = openSquare(squares, near, holds(letters, used));
        if (open === undefined) continue;
        used.add(open);
        counts.push({
          square: open,
          from: before.counts[entry]!,
          to: left,
          kind: "left",
          delay: 300,
          ms: 520,
        });
      }
      counts.push({
        square,
        from: before.counts[dead]!,
        to: 0,
        kind: "none",
        delay: 560,
        ms: 460,
      });
      return { ...tried, between, dead: squaresOf(dead), counts };
    }
    case TraceCode.Undo:
      return { ...rest, hand };
    case TraceCode.Refute:
      return after.counts[slot] === 1 ? { ...rest, hand, written: true } : rest;
    case TraceCode.Spent:
      return { ...rest, dead: hand };
  }
  return rest;
}

function pictureOfBuild(
  run: Run,
  { at, after }: Extract<Moment, { part: "build" }>,
): Picture {
  const build = run.build!;
  const squares = run.shape.cols * run.shape.rows;
  const letters = new Uint8Array(squares);
  const theme: number[] = [...run.theme];
  after.places.forEach((place, i) => {
    if (place === null) return;
    build.squaresOf(i, place).forEach((q, k) => {
      letters[q] = codeOf(build.open.themeEntries[i]![k]);
      theme.push(q);
    });
  });
  const picture: Picture = {
    letters,
    heat: new Float32Array(squares),
    black: after.black,
    theme,
    numbered: false,
    hand: [],
    written: false,
    between: [],
    dead: [],
    counts: [],
  };
  if (at < 0) return picture;
  const { code, entry, reason, square, dir } = build.stepAt(at);
  if (code === BuildCode.Place)
    return {
      ...picture,
      hand: build.squaresOf(entry, after.places[entry]!),
      written: true,
    };
  // A pattern that ran out of time says nothing against the entry it had most trouble with.
  if (code === BuildCode.GaveUp && square >= 0 && reason !== GaveUp.OutOfTime)
    return { ...picture, dead: build.entryFrom(after, square, dir) };
  return code === BuildCode.Chosen ? { ...picture, numbered: true } : picture;
}
