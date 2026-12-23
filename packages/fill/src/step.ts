// One step of a run that is over, explained: the words an entry had left, and when a word failed,
// how it left another entry with none. Worked out from what the trace says was decided by then and
// the word list, so nothing is recorded for it. An answer gives back the words left by entry, which
// the trace has too: when they are not the same, the answer is about some other run.
//
// The order words went in and out does not matter. Carrying changes out always ends in one place,
// so every decision is made at once and carried out once, whichever step it is.
import { countBits, members } from "./bits";
import { readGrid } from "./grid";
import { indexOf, wordAt, type Lexicon } from "./lexicon";
import { Problem, type Failure } from "./problem";
import { explain } from "./survey";
import type { FillRequest } from "./types";

export interface StepRequest extends FillRequest {
  /** For a grid autofill made: its theme entries, which are the only ones that stand whatever they
   * score. */
  themeEntries?: readonly string[];
  /** What the search had decided, oldest first: a word put in, or one ruled out. An entry is named
   * by its place in the trace's opening. */
  decided: readonly { entry: number; word: string; out: boolean }[];
  /** The entry in hand. */
  entry: number;
  /** The word that failed there. */
  failed?: string;
  /** The most words to give back. */
  limit: number;
}

export interface StepAnswer {
  /** Words left, by entry. */
  counts: readonly number[];
  /** The best of the words left for the entry in hand. */
  words: readonly { word: string; score: number }[];
  /** How the word that failed did it. */
  cause: StepCause | null;
}

export interface StepCause {
  /** The entry left with no words, the one that crosses it there, and the square they share. The
   * square is -1 when the only word left was in the grid already: `repeated`. */
  dead: number;
  via: number;
  square: number;
  /** The entries it takes, in the order the change reached them, and the words each had and has.
   * The last is the one left with none. Without any one of the others it would not have been. */
  reach: readonly { entry: number; before: number; after: number }[];
  /** The letters `via` could still put in the square, and the ones `dead` needed there. A as bit 0. */
  takes: readonly [number, number] | null;
  /** The words `dead` had until then: how many, and the best of them. */
  last: { count: number; words: readonly string[] } | null;
  repeated: string | null;
}

const LAST_WORDS = 6;

export function explainStep(lex: Lexicon, req: StepRequest): StepAnswer {
  const { themeEntries, minScore } = req;
  const grid = readGrid(req.pattern, req.rebus);
  const P = Problem.of(
    grid.slots,
    themeEntries ? lex.withWords(themeEntries, minScore) : lex,
    {
      minScore,
      excluded: req.excluded,
      crude: req.crude ?? false,
      ...(themeEntries && { standing: new Set(themeEntries) }),
    },
  );
  const idOf = (entry: number, word: string): number => {
    const id = grid.slots[entry] ? indexOf(P.table(entry), word) : -1;
    if (id < 0) throw new Error(`No such word there: ${word}`);
    return id;
  };
  if (P.init()) throw new Error("This grid had no search to explain.");
  for (const { entry, word, out } of req.decided)
    P[out ? "strike" : "set"](entry, idOf(entry, word));
  if (P.propagate(req.decided.map(({ entry }) => entry)))
    throw new Error("No run came this way.");
  const table = P.table(req.entry);
  const counts = grid.slots.map((_, i) => P.count(i));
  return {
    counts,
    words: members(P.dom[req.entry]!)
      .slice(0, req.limit)
      .map((id) => ({ word: wordAt(table, id), score: table.scores[id]! })),
    cause:
      req.failed === undefined
        ? null
        : causeOf(P, grid, counts, req.entry, idOf(req.entry, req.failed)),
  };
}

/** Slots that lost words, and how many each was left. */
type Reached = Map<number, number>;

function causeOf(
  P: Problem,
  grid: ReturnType<typeof readGrid>,
  counts: readonly number[],
  entry: number,
  word: number,
): StepCause {
  /** Put the word in and carry it only through these. `look` runs before it is taken out. */
  const attempt = <T>(
    through: Uint8Array,
    look: (failure: Failure | null, reached: Reached) => T,
  ): T => {
    const mark = P.mark;
    const reached: Reached = new Map();
    P.set(entry, word);
    const failure = P.propagate([entry], {
      through,
      cut: (_, to) => reached.set(to, 0),
    });
    for (const slot of reached.keys()) reached.set(slot, P.count(slot));
    const seen = look(failure, reached);
    P.undo(mark);
    return seen;
  };
  const all = new Uint8Array(P.slots.length).fill(1);
  const [what, touched] = attempt(all, (failure, reached) => [
    failure,
    [...reached.keys()],
  ]);
  if (what === null) throw new Error("That word did not fail there.");
  // Leave out every entry it would have failed without, the last reached first.
  const through = new Uint8Array(P.slots.length);
  for (const slot of touched) through[slot] = 1;
  for (const slot of touched.reverse()) {
    if (slot === what.slot || slot === what.via) continue;
    through[slot] = 0;
    const same = attempt(
      through,
      (f) =>
        f !== null &&
        f.slot === what.slot &&
        f.via === what.via &&
        f.square === what.square,
    );
    if (!same) through[slot] = 1;
  }
  return attempt(through, (failure, reached) => {
    const { slot: dead, via, square, repeated } = failure!;
    const trouble = explain(grid, P, failure!);
    const before = repeated ? null : P.lastCut(dead);
    const between = [...reached].filter(([s]) => s !== dead && s !== entry);
    return {
      dead,
      via,
      square,
      reach: [
        ...between.map(([slot, after]) => ({
          entry: slot,
          before: counts[slot]!,
          after,
        })),
        { entry: dead, before: counts[dead]!, after: 0 },
      ],
      takes: trouble.kind === "crossing" ? trouble.takes : null,
      last: before && {
        count: countBits(before),
        words: members(before)
          .slice(0, LAST_WORDS)
          .map((id) => wordAt(P.table(dead), id)),
      },
      repeated: trouble.kind === "repeated" ? trouble.word : null,
    };
  });
}
