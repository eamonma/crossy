// Every change a puzzle can take (ARCHITECTURE.md, section 4.1). One command is one undo step.
// Commands are plain data, and ids and times arrive on them, so applying one is pure. Squares are
// indexes, row by row from 0.
import type {
  AnswerRecord,
  AutofillRun,
  AutofillSettings,
  Clue,
  CluePart,
  Letters,
  Look,
  Meta,
  Place,
  Rules,
} from "@crossy/protocol/studio";

type Squares = { readonly squares: readonly number[] };

/** Changes to the grid. None of them can change an answer or a clue (INV-S2). */
export type GridCommand =
  /** Letters the maker put in: one value a square, more than one letter for a rebus. */
  | ({ type: "fill"; values: readonly string[] } & Squares)
  | ({ type: "clear" } & Squares)
  /** Make suggestions the maker's: letters and black squares. */
  | ({ type: "accept" } & Squares)
  | ({ type: "lock" | "unlock" } & Squares)
  /** Black squares, with their partners under the puzzle's symmetry unless they are to go `alone`. These
   * are the maker's own acts: one added over a suggestion is the maker's, and one taken out goes
   * whoever put it there. */
  | ({ type: "addBlock" | "removeBlock"; alone?: boolean } & Squares)
  | ({ type: "setVoid" | "setCircle" | "setGiven"; on: boolean } & Squares)
  | ({ type: "setShade"; shade: string | null } & Squares)
  | {
      type: "setBar";
      square: number;
      side: "barRight" | "barBelow";
      on: boolean;
    }
  /** Squares come and go at the right and the bottom. */
  | { type: "resize"; rows: number; cols: number }
  /**
   * What the Studio puts in, all of it as suggestions and in one step. It cannot change what is the
   * maker's: their letters and black squares, those that are held (`GridSlices.suggestedBlocks`), and
   * locks (INV-S16).
   */
  | ({
      type: "suggest";
      values: readonly string[];
      /** What found the letters. It is recorded, and letters without one are not taken. */
      run?: AutofillRun;
      /** Black squares, each with its partners or not at all. Left out, as an autofill does: no black
       * square is put in or taken out. */
      blocks?: readonly number[];
      /** Squares whose earlier suggestions come out first. */
      replacing?: readonly number[];
    } & Squares);

type AnswerField =
  "answer" | "enumeration" | "explanation" | "note" | "required" | "revealer";

/**
 * Changes to answers and their clues, by the answer's letters. `at` is the entry the maker was on,
 * so the answer can be offered there later.
 */
export type AnswerCommand =
  | {
      type: "addClue";
      letters: Letters;
      clue: Pick<Clue, "id" | "parts" | "source" | "from" | "difficulty">;
      at?: Place;
    }
  | {
      type: "editClue";
      letters: Letters;
      clueId: string;
      parts?: readonly CluePart[];
      difficulty?: 1 | 2 | 3 | null;
      ignoredWarnings?: readonly string[];
      at?: Place;
    }
  | { type: "acceptClue"; letters: Letters; clueId: string }
  /** The clue must be accepted and have text. Null: back to a draft. */
  | { type: "setFinalClue"; letters: Letters; clueId: string | null }
  | { type: "removeClue"; letters: Letters; clueId: string }
  /** Put a clue at a place in the maker's order, from 0. */
  | { type: "moveClue"; letters: Letters; clueId: string; to: number }
  /** What the maker says about an answer. Null or "" takes a field out. */
  | {
      type: "setAnswer";
      letters: Letters;
      fields: {
        [K in AnswerField]?: NonNullable<AnswerRecord[K]> | null;
      };
      at?: Place;
    }
  /** Delete everything written about an answer. */
  | { type: "removeAnswer"; letters: Letters }
  /** The answer as written; the letters follow from it. */
  | { type: "addThemeEntry"; answer: string; required?: boolean }
  | { type: "removeThemeEntry"; letters: Letters };

/** Changes to the puzzle's settings. */
export type PuzzleCommand =
  | { type: "exclude" | "allow"; word: string }
  | {
      type: "setAutofill";
      settings: Partial<Pick<AutofillSettings, "minScore" | "wordLists">>;
    }
  | { type: "setRule"; rules: Partial<Rules> }
  /** "" takes an optional line out. A byline or a copyright line that changes is the maker's own from then on. */
  | {
      type: "setMeta";
      meta: Partial<Omit<Meta, "bylineFrom" | "copyrightFrom">>;
    }
  /** The names that came in with a file are the maker's, alone or with others. */
  | { type: "ownNames" }
  /** How the puzzle is dressed, whole: `look/edit.ts` has every change a maker can make to one. Null, or a look with
   * nothing in it: a plain puzzle. What changed is told by its addresses, so this is no larger a step than it is. */
  | { type: "setLook"; look: Look | null }
  /** "" takes the notes out. */
  | { type: "setNotes"; notes: string };

export type Command = GridCommand | AnswerCommand | PuzzleCommand;
