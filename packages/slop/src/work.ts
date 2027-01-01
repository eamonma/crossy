// What a puzzle being made is, between one step and the next (design/slop/ARCHITECTURE.md section 2). All
// of it is plain data, so a service can save it after each step and another can carry on. It holds answers
// and clues, and never leaves the maker (INV-6).
import type {
  BoardMeasure,
  Got,
  LevelFault,
  SlopLevel,
  SlopSize,
} from "@crossy/protocol";
import type { StudioDocument } from "@crossy/protocol/studio";

export interface Asked {
  readonly words: string;
  readonly size: SlopSize;
  readonly level: SlopLevel;
}

export const STEPS = [
  "words",
  "grid",
  "pick",
  "clues",
  "checks",
  "choose",
  "compile",
] as const;
export type Step = (typeof STEPS)[number];

/** Why there is no puzzle. A code and nothing more, since it can reach a log (INV-S11). */
export type Because =
  | "nothingInTheWords"
  | "tooFewWords"
  | "noTitle"
  | "noGrid"
  | "noBoardWorthClues"
  | "entryWithNoClue"
  | "notOfTheLevel"
  | "doesNotCompile"
  | "modelRefused"
  | "modelUnreachable"
  | "outOfTime"
  | "overBudget";

export interface Failure {
  readonly why: "noCrossword" | "unfinished";
  readonly at: Step;
  readonly because: Because;
}

export interface ThemeWord {
  /** As people write it: "ice cream". */
  readonly written: string;
  readonly letters: string;
}

/** What the words step made of what was typed. */
export interface Reading {
  /** Null when the reply said nothing that could be read. */
  readonly verdict: "make" | "turn" | "refuse" | "nothing" | null;
  /** People in the words the public does not know, or anyone at all whom the words made fun of. */
  readonly names: readonly string[];
  readonly title: string | null;
  readonly idea: string | null;
  readonly turned: string | null;
  readonly words: readonly ThemeWord[];
  /** What would not do, said to the model on a second round. */
  readonly leftOut: readonly string[];
}

export interface FoundGrid {
  readonly rows: readonly string[];
  readonly theme: readonly ThemeWord[];
  readonly value: number;
}

export interface Entry {
  /** Its number and direction: "12A". */
  readonly id: string;
  readonly letters: string;
  /** Row by row from 0, first letter first. */
  readonly cells: readonly number[];
  /** The entry that crosses at each square. */
  readonly crosses: readonly string[];
  /** As people write it, when that is known or guessed. */
  readonly written: string | null;
  readonly guess: boolean;
  /** What the dictionaries say, in one line. */
  readonly means: string;
  /** How many ordinary meanings it has. One with several can be clued to mislead. */
  readonly turns: number;
  readonly theme: boolean;
  /** It is a name and no ordinary word. */
  readonly name: boolean;
  /** It is a name a good many solvers would not know. */
  readonly fewKnow: boolean;
}

export interface Board {
  readonly rows: readonly string[];
  readonly theme: readonly ThemeWord[];
  readonly entries: readonly Entry[];
}

/** What an entry is for on its board, set before anyone writes. */
export type Job = "WAY IN" | "STEADY" | "STRETCH" | "JOKE" | "TOUGH";

/** A board and what each of its entries is for. */
export interface Planned {
  readonly board: Board;
  readonly jobs: Readonly<Record<string, Job>>;
}

export interface Choice {
  readonly key: string;
  readonly id: string;
  readonly text: string;
  /** Its place among its writer's own choices, from 0. */
  readonly rank: number;
  /** What is wrong with it. Null until the checks have read it. */
  readonly faults: readonly string[] | null;
  /** Small things code noticed that a person would let pass. */
  readonly doubts: number;
  readonly got: Got | null;
}

export interface SentBack {
  readonly id: string;
  /** What was wrong with each clue it had, or that its job was not done. */
  readonly why: readonly string[];
}

/** How an ending is made, once the puzzle is done (design/slop/ARCHITECTURE.md section 2a). */
export const ENDING_STEPS = ["ideas", "stage", "again"] as const;
export type EndingStep = (typeof ENDING_STEPS)[number];

/** What one model call is for. */
export type Task =
  "words" | "pick" | "write" | "fix" | "verify" | "cold" | "half" | EndingStep;

/** One model call, with no text in it. */
export interface CallRecord {
  readonly step: Step | EndingStep;
  readonly task: Task;
  readonly model: "main" | "small";
  readonly tokensIn: number;
  readonly tokensCached: number;
  readonly tokensOut: number;
  readonly usd: number;
  readonly ms: number;
  readonly ended: "done" | "refused" | "dropped";
}

export interface Work {
  readonly next: Step | "done" | "failed" | "refused";
  readonly failure: Failure | null;
  readonly reading: Reading | null;
  readonly wordRounds: number;
  /** What the last search could not do, said to the model on a second round of words. */
  readonly missing: string | null;
  readonly searches: number;
  /** Answers no later grid may hold. */
  readonly unwanted: readonly string[];
  readonly grids: readonly FoundGrid[];
  readonly picks: number;
  /** A board good enough to print, held while better grids are looked for. Nobody is shown it. */
  readonly held?: Planned | null;
  /** Grids of the last pick that no level would take, by why: two little known names cross, or an answer
   * is crude. Counts and no words, so they can be logged. */
  readonly passedOver?: { readonly crossing: number; readonly crude: number };
  readonly board: Board | null;
  readonly jobs: Readonly<Record<string, Job>>;
  readonly choices: readonly Choice[];
  readonly sentBack: readonly SentBack[];
  readonly rewrites: number;
  /** The key of the choice printed for each entry. */
  readonly picked: Readonly<Record<string, string>>;
  readonly measure: BoardMeasure | null;
  readonly levelFaults: Readonly<
    Record<SlopLevel, readonly LevelFault[]>
  > | null;
  readonly document: StudioDocument | null;
  readonly calls: readonly CallRecord[];
  /** How long each step has run, each time it ran. */
  readonly clock: readonly { readonly step: Step; readonly ms: number }[];
}

export const NEW_WORK: Work = {
  next: "words",
  failure: null,
  reading: null,
  wordRounds: 0,
  missing: null,
  searches: 0,
  unwanted: [],
  grids: [],
  picks: 0,
  board: null,
  jobs: {},
  choices: [],
  sentBack: [],
  rewrites: 0,
  picked: {},
  measure: null,
  levelFaults: null,
  document: null,
  calls: [],
  clock: [],
};

export const spent = (work: Work): number =>
  work.calls.reduce((sum, call) => sum + call.usd, 0);
export const ran = (work: Work): number =>
  work.clock.reduce((sum, { ms }) => sum + ms, 0);
