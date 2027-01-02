// What a puzzle file says, whichever kind of file it is. Every reader gives this and every writer takes it,
// so a format's bytes are known to its own two modules and to nobody else. It is not a puzzle a room plays
// nor one in the Studio: whoever asks makes theirs from it, by rules of their own.
import type { LeftOut, OtherKind } from "@crossy/protocol";

declare const answerBrand: unique symbol;
/**
 * What goes in a square, as the file writes it. In TypeScript it is opaque, as a maker's letters are in the
 * Studio: it cannot be given to a field a solver reads (INV-6). The boundary rules say who may open one.
 */
export type FileAnswer = { readonly [answerBrand]: true };
export const toAnswer = (letters: string): FileAnswer =>
  letters as unknown as FileAnswer;
export const fromAnswer = (answer: FileAnswer): string =>
  answer as unknown as string;

export interface FileOpenSquare {
  readonly kind: "open";
  /** The square is right with each of these. The file's own comes first. None: nobody has filled it. */
  readonly answers: readonly FileAnswer[];
  readonly circle?: true;
  /** A colour as the file says it, in upper case, or `highlight` for one the file leaves open. */
  readonly shade?: string;
  /** The answer is shown from the start. */
  readonly given?: true;
  /** A bar between this square and the one to its right. */
  readonly barRight?: true;
  readonly barBelow?: true;
}
/** A `void` is not part of the grid at all. */
export type FileSquare =
  FileOpenSquare | { readonly kind: "block" } | { readonly kind: "void" };

/** Fields of a file as the file has them. A stranger's data: it is carried, and never shown or run. */
export type Fields = Readonly<Record<string, unknown>>;
/** What one program said for itself. */
export interface FileExtension {
  readonly value: unknown;
  /** The file's fields that it goes with, by name with commas between. Once one of them is another, it is no longer
   * true. `*` is any of them. */
  readonly goesWith: string;
}
/** What a file has that nothing in `PuzzleFile` holds, for whoever writes the same kind of file again. */
export interface FileKept {
  /** The file's own fields. */
  readonly fields: Fields;
  /** By square: `cell`, what its square of the grid says, and `solution`, what its square of the answers does. */
  readonly squares: ReadonlyMap<number, Fields>;
  /** What the two lists of clues are called, where that is not Across and Down. */
  readonly headings: { readonly across?: string; readonly down?: string };
}

/** One entry of the grid, and what the file says of it. */
export interface FileEntry {
  readonly number: number;
  /** Its squares, first to last. */
  readonly squares: readonly number[];
  /** With the markup a clue may have (clueRuns.ts). */
  readonly clue: string;
  /** The length of the answer, as the file has it: "3,5". */
  readonly enumeration?: string;
  /** The answer as people write it: "ice cream". */
  readonly answer?: FileAnswer;
  /** Plain text, for whoever has solved the puzzle. It says the answer, so it is one (INV-6). */
  readonly explanation?: FileAnswer;
  /** What else the file says of the clue. */
  readonly kept?: Fields;
}

export interface PuzzleFile {
  readonly rows: number;
  readonly cols: number;
  /** Row by row. */
  readonly squares: readonly FileSquare[];
  /** Every entry of the grid, in its order. The numbers are the grid's own, never the file's. */
  readonly across: readonly FileEntry[];
  readonly down: readonly FileEntry[];
  /** The lengths of answers are to be printed with the clues. */
  readonly showsEnumerations: boolean;
  /** Plain text, all of these. Null where the file says nothing. */
  readonly title: string | null;
  readonly author: string | null;
  readonly copyright: string | null;
  /** What the maker wrote to whoever solves the puzzle. */
  readonly note: string | null;
  readonly publisher: string | null;
  readonly editor: string | null;
  /** `YYYY-MM-DD`. */
  readonly date: string | null;
  /** What the file has that nothing above holds, by its name for whoever adds a puzzle. */
  readonly beyond: ReadonlySet<LeftOut>;
  /** The same as it was, from a kind of file that it can be written back to. */
  readonly kept?: FileKept;
  /** What programs say for themselves, in fields named in a domain of their own: `com.example:notes`. */
  readonly extensions?: Readonly<Record<string, FileExtension>>;
}

/** Why a file is not read. Each is an error of PROTOCOL.md section 12 too. */
export type FileRefusalCode =
  | "VALIDATION"
  | "FILE_TOO_BIG"
  | "FILE_DAMAGED"
  | "PUZZLE_LOCKED"
  | "DIAGRAMLESS"
  | "BARRED_GRID"
  | "NOT_A_CROSSWORD"
  | "OVERSIZE_GRID"
  | "DEGENERATE_GRID"
  | "SOLUTION_MISSING"
  | "AMBIGUOUS_SOLUTION"
  | "REBUS_TOO_LONG"
  | "UNSOLVABLE_CELL"
  | "CLUES_MISMATCH";

/** The message is for whoever keeps the software, and never has anything of the file in it (INV-6). */
export interface FileRefusal {
  readonly ok: false;
  readonly code: FileRefusalCode;
  readonly message: string;
  readonly facts?: {
    /** The whole clues there are in a file cut short among them. */
    readonly clues?: number;
    /** What the file holds in place of a crossword. */
    readonly kind?: OtherKind;
  };
}
export type FileRead =
  { readonly ok: true; readonly file: PuzzleFile } | FileRefusal;

/** What whoever asks has room for. A file that needs more is refused by name. */
export interface Room {
  /** The most rows or columns. It bounds everything that is done square by square. */
  readonly maxSide: number;
  /** Bars between squares, where a grid has them in place of black squares. */
  readonly bars: boolean;
  /** Squares without an answer, where some have one. */
  readonly emptySquares: boolean;
  /** Their own word on the squares, asked once every square is read and before any clue is. */
  readonly refuses: (squares: readonly FileSquare[]) => FileRefusal | null;
}

export const refusal = (
  code: FileRefusalCode,
  message: string,
  facts?: FileRefusal["facts"],
): FileRefusal => ({
  ok: false,
  code,
  message,
  ...(facts !== undefined && { facts }),
});
