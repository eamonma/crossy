// What people may read of a puzzle being made (INV-6): the columns of `slop_jobs` that the API has a grant
// on, worked out from the maker's work and from nothing else. The steps have held each line and each
// pattern to the rules already. This holds them again, at the one place where they leave.
import { spell } from "@crossy/definitions";
import { linePasses } from "@crossy/protocol";
import type { SlopLine, SlopSize } from "@crossy/protocol";
import type { Step, Work } from "@crossy/slop";

/** `slop_jobs.state` while a puzzle is being made, in the order people see them. */
export const STATES = ["words", "grid", "clues", "checks"] as const;
export type State = (typeof STATES)[number];

const OF_STEP: Readonly<Record<Step, State>> = {
  words: "words",
  grid: "grid",
  pick: "grid",
  clues: "clues",
  checks: "checks",
  choose: "checks",
  compile: "checks",
};

/** Never back to an earlier one: that a clue was sent back is not for anyone to see. */
export const stateAt = (step: Step, before: State): State =>
  STATES[Math.max(STATES.indexOf(before), STATES.indexOf(OF_STEP[step]))]!;

export interface Shown {
  readonly checked: boolean;
  readonly names_someone: boolean;
  readonly title: string | null;
  readonly idea: string | null;
  readonly turned: string | null;
  /** The pattern that is settled. */
  readonly mask: readonly string[] | null;
}

/** A name, and each part of it long enough to be somebody. */
const partsOf = (name: string): string[] => [
  spell(name),
  ...name
    .split(/\s+/)
    .map(spell)
    .filter((part) => part.length > 3),
];

export function shownOf(work: Work, size: SlopSize): Shown {
  const { reading, board } = work;
  const checked = reading?.verdict === "make" || reading?.verdict === "turn";
  if (reading === null || !checked)
    return {
      checked: false,
      names_someone: false,
      title: null,
      idea: null,
      turned: null,
      mask: null,
    };
  const answers = [
    ...reading.words.map((word) => word.letters),
    ...reading.names.flatMap(partsOf),
    // A line of ordinary words has some answer of three letters in it by accident.
    ...(board?.entries ?? [])
      .map((entry) => entry.letters)
      .filter((letters) => letters.length > 3),
  ];
  const line = (as: SlopLine, text: string | null): string | null =>
    text !== null && linePasses(as, text, answers) ? text : null;
  return {
    checked,
    names_someone: reading.names.length > 0,
    title: line("title", reading.title),
    idea: line("idea", reading.idea),
    turned: line("turned", reading.turned),
    mask: board === null ? null : patternOf(board.rows, size),
  };
}

/** The black squares of some rows and nothing else, or null for rows that are no pattern of this size. */
export function patternOf(
  rows: readonly string[],
  size: SlopSize,
): readonly string[] | null {
  const isSquare =
    rows.length === size && rows.every((row) => row.length === size);
  return isSquare ? rows.map((row) => row.replace(/[^#]/g, ".")) : null;
}
