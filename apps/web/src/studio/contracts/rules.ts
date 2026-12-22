// The document's rules as the Studio's screens call them (ARCHITECTURE.md, section 10). The real
// ones are `@crossy/studio`; `fakes/rules.ts` stands in until it lands. Pure throughout: no clock,
// no randomness, no storage.
import type { Command } from "./commands";
import type { Preset, StudioDocument, Symmetry } from "./document";
import type { Problem, PuzzleView, Warning } from "./views";

export interface NewPuzzleOptions {
  rows: number;
  cols: number;
  preset: Preset;
  /** Overrides the preset's own. */
  symmetry?: Symmetry;
  title?: string;
  byline?: string;
  /** Answers as written: "ice cream". */
  themeEntries?: readonly string[];
}

/** One address in the document and its value on each side, as canonical JSON. Absent: not there. */
export interface Change {
  readonly path: string;
  readonly before?: string;
  readonly after?: string;
}

export interface DocumentRules {
  createDocument(options: NewPuzzleOptions): StudioDocument;
  /** The same document back when the command changes nothing. */
  apply(document: StudioDocument, command: Command): StudioDocument;
  /** What changed, by address. This is what an undo step stores. */
  diff(before: StudioDocument, after: StudioDocument): Change[];
  /** Put changes in, or take them back out. Throws if the document is not where they began. */
  patch(
    document: StudioDocument,
    changes: readonly Change[],
    back?: boolean,
  ): StudioDocument;
  /** `previous` lets a slice keep its identity when its content did not change. */
  derive(document: StudioDocument, previous?: PuzzleView): PuzzleView;
  /** What stops the puzzle being published. */
  check(document: StudioDocument): Problem[];
  warnings(document: StudioDocument): Warning[];
  /** An older saved document in today's shape. Throws SchemaTooNew for one from a newer Crossy. */
  migrate(json: unknown): StudioDocument;
}

/** The saved puzzle needs a newer version of Crossy than this page. */
export class SchemaTooNew extends Error {
  override readonly name = "SchemaTooNew";
}
