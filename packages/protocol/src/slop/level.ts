// Whether a finished board is as hard as it was asked to be (PROTOCOL.md section 12e, "How hard"),
// pinned by vectors/slop/level.json. The numbers are in levels.ts. A count of hard clues is not enough:
// four that hold one another's letters are far harder than four apart, so what is measured is a shape.
import type { Mask } from "../puzzle";
import { entriesOf } from "./grid";
import { LEVELS } from "./levels";
import { SLOP_LEVELS } from "./wire";
import type { SlopLevel, SlopSize } from "./wire";

/**
 * How a small model did with a clue: `once`, right from the clue and the length alone; `letters`, right
 * once half the letters were in; `hard`, not even then.
 */
export type Got = "once" | "letters" | "hard";

export interface MeasuredBoard {
  readonly mask: Mask;
  /** One for each entry, by its number and direction: "12A". */
  readonly got: ReadonlyMap<string, Got>;
  /** Answers that are names a good many solvers would not know. */
  readonly names: ReadonlySet<string>;
}

export interface BoardMeasure {
  readonly clues: number;
  readonly once: number;
  readonly hard: number;
  /** The most hard clues joined to one another through squares they share. */
  readonly joined: number;
  /** Clues got at once in whichever part of the board has fewest. */
  readonly fewestWaysIn: number;
}

/** Why a board is not of a level. */
export type LevelFault =
  | "tooFewAtOnce"
  | "tooManyAtOnce"
  | "tooFewHard"
  | "tooManyHard"
  | "tooFewJoined"
  | "tooManyJoined"
  | "tooFewWaysIn"
  | "namesCross";

/** A 9 by 9 has four parts and a 15 by 15 has nine. */
const PARTS: Readonly<Record<SlopSize, number>> = { 9: 2, 15: 3 };

interface Read extends BoardMeasure {
  readonly namesCross: boolean;
}

function read(board: MeasuredBoard, size: SlopSize): Read {
  const entries = entriesOf(board.mask);
  const got = entries.map(({ id }) => {
    const one = board.got.get(id);
    if (one === undefined) throw new Error(`no measure for ${id}`);
    return one;
  });
  const at = new Map<number, number[]>();
  entries.forEach(({ cells }, i) => {
    for (const cell of cells) at.set(cell, [...(at.get(cell) ?? []), i]);
  });
  const crossings = entries.map(({ cells }, i) =>
    cells.flatMap((cell) => at.get(cell)!.filter((other) => other !== i)),
  );

  const seen = new Set<number>();
  let joined = 0;
  entries.forEach((_, first) => {
    if (got[first] !== "hard" || seen.has(first)) return;
    const knot = [first];
    seen.add(first);
    for (const i of knot)
      for (const other of crossings[i]!)
        if (got[other] === "hard" && !seen.has(other)) {
          seen.add(other);
          knot.push(other);
        }
    joined = Math.max(joined, knot.length);
  });

  // An entry is in the part that holds its middle square.
  const parts = PARTS[size];
  const waysIn = new Array<number>(parts * parts).fill(0);
  const partOf = (n: number): number => Math.floor((n * parts) / size);
  entries.forEach(({ cells }, i) => {
    if (got[i] !== "once") return;
    const middle = cells[Math.floor(cells.length / 2)]!;
    const part =
      partOf(Math.floor(middle / size)) * parts + partOf(middle % size);
    waysIn[part]! += 1;
  });

  const named = (i: number): boolean => board.names.has(entries[i]!.id);
  return {
    clues: entries.length,
    once: got.filter((g) => g === "once").length,
    hard: got.filter((g) => g === "hard").length,
    joined,
    fewestWaysIn: Math.min(...waysIn),
    namesCross: entries.some((_, i) => named(i) && crossings[i]!.some(named)),
  };
}

export function measureBoard(
  board: MeasuredBoard,
  size: SlopSize,
): BoardMeasure {
  const { clues, once, hard, joined, fewestWaysIn } = read(board, size);
  return { clues, once, hard, joined, fewestWaysIn };
}

/** What keeps a board from each level. A level with an empty list takes the board. */
export function levelFaults(
  board: MeasuredBoard,
  size: SlopSize,
): Record<SlopLevel, LevelFault[]> {
  const r = read(board, size);
  const faults = (level: SlopLevel): LevelFault[] => {
    const limits = LEVELS[level][size];
    // Whole numbers on both sides, so no two ports can round differently.
    const least = (count: number, hundredths: number): boolean =>
      count * 100 >= hundredths * r.clues;
    const most = (count: number, hundredths: number): boolean =>
      count * 100 <= hundredths * r.clues;
    const out: LevelFault[] = [];
    if (!least(r.once, limits.once[0])) out.push("tooFewAtOnce");
    if (!most(r.once, limits.once[1])) out.push("tooManyAtOnce");
    if (!least(r.hard, limits.hard[0])) out.push("tooFewHard");
    if (!most(r.hard, limits.hard[1])) out.push("tooManyHard");
    if (r.joined < limits.joined[0]) out.push("tooFewJoined");
    if (r.joined > limits.joined[1]) out.push("tooManyJoined");
    if (r.fewestWaysIn < limits.waysIn) out.push("tooFewWaysIn");
    if (r.namesCross) out.push("namesCross");
    return out;
  };
  return Object.fromEntries(
    SLOP_LEVELS.map((level) => [level, faults(level)]),
  ) as Record<SlopLevel, LevelFault[]>;
}
