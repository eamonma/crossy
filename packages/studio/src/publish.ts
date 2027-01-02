// From a maker's puzzle to the one people solve (ARCHITECTURE.md, section 5.1; INV-S12). The only
// place a maker's letters become a solution. It says what a room is given and nothing of who may
// publish or where it is stored.
import { fromFill } from "@crossy/protocol/studio";
import type { CluePart, StudioDocument } from "@crossy/protocol/studio";
import type { Clue, ServerPuzzle, Solution } from "@crossy/protocol";
import type { Strip } from "@crossy/protocol/boards";
import { check, warnings } from "./check";
import type { Problem, Warning } from "./check";
import { countOf, shownClue, withNumbers } from "./clue";
import type { NumberOf, TextPart } from "./clue";
import { derive, numberAt } from "./derive";
import type { PuzzleView } from "./derive";
import { stripOf } from "./look/strip";

/** What an accepted upload hands to the puzzle library, and nothing more. */
export interface CompiledPuzzle {
  readonly puzzle: ServerPuzzle;
  readonly features: {
    readonly rebus: boolean;
    readonly circles: boolean;
    readonly shadedCircles: boolean;
  };
  readonly title: string | null;
  readonly author: string | null;
  /** How its maker dressed it, for whoever cuts it in two and holds it to the limits. All of it, so it says how the
   * puzzle ends: it is never stored or sent as it is (INV-6). Absent for a plain puzzle. */
  readonly look?: Strip;
}

export interface PublishProblems {
  /** Any of these stops it. */
  readonly errors: readonly Problem[];
  readonly warnings: readonly Warning[];
}

/** The puzzle has errors. The message names their codes only (INV-S11). */
export class NotPublishable extends Error {
  override readonly name = "NotPublishable";
  constructor(readonly problems: readonly Problem[]) {
    super(`not publishable: ${problems.map(({ code }) => code).join(", ")}`);
  }
}

export function publishProblems(
  document: StudioDocument,
  view: PuzzleView = derive(document),
): PublishProblems {
  return { errors: check(document, view), warnings: warnings(document, view) };
}

/**
 * The puzzle as a room plays it. Throws `NotPublishable` when `check` finds an error, so a
 * suggested letter or an unaccepted clue cannot get past a caller that did not ask.
 *
 * Every field of the result is named here and nothing is spread into it, so what this does not
 * read cannot be published: notes, candidates no entry shows, where a clue came from, settings, and
 * fields a later version adds. Of the document it reads the grid's size and squares, the title, the
 * byline, the copyright line and the note to solvers, the shown clue's text, and, with counts on, the answer as written or its count. And the look, as shapes: what
 * the maker calls a thing is not in it.
 */
export function compile(
  document: StudioDocument,
  view: PuzzleView = derive(document),
): CompiledPuzzle {
  const problems = check(document, view);
  if (problems.length > 0) throw new NotPublishable(problems);

  const { rows, cols, squares } = document.grid;
  const blocks: number[] = [];
  const circles: number[] = [];
  const shadedCircles: number[] = [];
  const solution = squares.map((square, i): Solution | null => {
    if (square.kind !== "open") {
      blocks.push(i);
      return null;
    }
    if (square.circle) circles.push(i);
    if (square.shade !== undefined) shadedCircles.push(i);
    // `check` found no empty square.
    return fromFill(square.fill!) as Solution;
  });

  const numberOf: NumberOf = (place) => numberAt(view.slices, place);
  const cluesFor = (dir: "across" | "down"): Clue[] =>
    view.entries
      .filter((entry) => entry.dir === dir)
      .map((entry) => {
        // `check` found every entry filled, with a clue.
        const record = document.answers[entry.letters!]!;
        const count = document.rules.enumerations ? countOf(record) : undefined;
        const { text, runs } = clueToPrint(
          shownClue(record)!.parts,
          numberOf,
          count,
        );
        return {
          number: entry.number,
          text,
          cellIndices: entry.squares,
          ...(runs !== undefined && { runs }),
        };
      });

  const note = noteOf(document.meta.blurb ?? "");
  const copyright = oneLine(document.meta.copyright ?? "");
  return {
    puzzle: {
      rows,
      cols,
      blocks,
      circles,
      ...(shadedCircles.length > 0 && { shadedCircles }),
      clues: { across: cluesFor("across"), down: cluesFor("down") },
      ...(note !== "" && { note }),
      ...(copyright !== "" && { copyright }),
      solution,
    },
    features: {
      rebus: solution.some((letters) => letters !== null && letters.length > 1),
      circles: circles.length > 0,
      shadedCircles: shadedCircles.length > 0,
    },
    title: lineOf(document.meta.title),
    author: lineOf(document.meta.byline),
    ...(document.look !== undefined && {
      look: stripOf(document.look, document.grid),
    }),
  };
}

const lineOf = (line: string): string | null => line.trim() || null;

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
/** The note as PROTOCOL.md section 12 has one: its own lines, with one empty line between them at most. */
const noteOf = (text: string): string =>
  text
    .split(/\r\n?|\n/)
    .map(oneLine)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** A clue's text and runs, by the run laws of PROTOCOL.md section 12. */
function clueToPrint(
  parts: readonly CluePart[],
  numberOf: NumberOf,
  count: string | undefined,
): Pick<Clue, "text" | "runs"> {
  const runs = tidy(withNumbers(parts, numberOf));
  const text = textOf(runs);
  // A clue brought in from elsewhere may end with its count already.
  if (count !== undefined && !text.endsWith(`(${count})`))
    return printed(tidy([...runs, { t: ` (${count})` }]));
  return printed(runs);
}

const textOf = (runs: readonly TextPart[]): string =>
  runs.map(({ t }) => t).join("");

/** Law 2: a clue with no style has no runs. */
const printed = (runs: readonly TextPart[]): Pick<Clue, "text" | "runs"> => ({
  text: textOf(runs),
  ...(runs.some(({ s }) => s !== undefined) && { runs }),
});

/**
 * Laws 3, 5, 6 and 10: any run of spaces is one space in the style of its first, none is at either
 * end, and neighbours with one style are joined.
 */
function tidy(parts: readonly TextPart[]): TextPart[] {
  const out: TextPart[] = [];
  let spaced = true;
  for (const { t: raw, s } of parts) {
    const joined = raw.replace(/\s+/g, " ");
    const t: string = spaced ? joined.replace(/^ /, "") : joined;
    if (t === "") continue;
    spaced = t.endsWith(" ");
    const last = out.at(-1);
    if (last !== undefined && (last.s ?? []).join() === (s ?? []).join())
      out[out.length - 1] = { ...last, t: last.t + t };
    else out.push(s === undefined ? { t } : { t, s });
  }
  // A space at the end is dropped, and its run too when it held nothing else.
  const end = out.at(-1);
  if (end === undefined || !spaced) return out;
  const trimmed = end.t.slice(0, -1);
  return [
    ...out.slice(0, -1),
    ...(trimmed === "" ? [] : [{ ...end, t: trimmed }]),
  ];
}
