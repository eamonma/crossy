// The Studio's routes on the core API (PROTOCOL.md section 12c): what each takes and answers.
// Times are ISO 8601 strings. Only the maker who owns a puzzle is ever sent any of this (INV-S10).
import type { Preset, StudioDocument } from "./document";

// Saving

/** `PUT /studio/puzzles/{id}`: a create with `If-None-Match: *`, a save with `If-Match`. */
export interface PutPuzzleRequest {
  document: StudioDocument;
  /** A save only: keep the copy this one replaces, as a version of kind `clash`. */
  keepPrevious?: "clash";
}

/** What a create, a save, a restore and an undelete answer: where the puzzle now stands. */
export interface PuzzleSaved {
  /** The save counter. The next save names it, as `If-Match: "r{revision}"`. */
  revision: number;
  updatedAt: string;
}

// Reading

/** `GET /studio/puzzles/{id}`. */
export interface PuzzleOpened extends PuzzleSaved {
  id: string;
  createdAt: string;
  /** The document as it was saved. The reader brings an older one up to date. */
  document: StudioDocument;
}

/** How far along a puzzle is. Counts alone, no letters. */
export interface PuzzleProgress {
  /** Squares that take a letter, and how many have one. */
  squares: number;
  filled: number;
  /** Entries in the grid, and how many have a clue. */
  entries: number;
  clued: number;
}

/** One puzzle in `GET /studio/puzzles`. */
export interface AccountPuzzle {
  id: string;
  /** Empty when the maker has not named it. */
  title: string;
  rows: number;
  cols: number;
  preset: Preset;
  progress: PuzzleProgress;
  /** The small picture, a string for each row: `#` a block, `_` a void, `o` a square with a letter
   * and `.` one without. */
  picture: string[];
  revision: number;
  createdAt: string;
  updatedAt: string;
  /** Only in the trash's list. */
  deletedAt?: string;
}

/** `GET /studio/puzzles`, or the trash with `?trash=1`. */
export interface PuzzleList {
  puzzles: AccountPuzzle[];
  /** Pass it as `cursor` for the next page. Null on the last. */
  next: string | null;
}

// Versions

/**
 * Why a version was kept: `automatic` as the maker worked, `named` by them, `clash` when two
 * devices clashed, `restore` just before a restore.
 */
export type VersionKind = "automatic" | "named" | "clash" | "restore";

/** One version in `GET /studio/puzzles/{id}/versions`. */
export interface PuzzleVersion {
  id: string;
  kind: VersionKind;
  /** The maker's name for it, or null. */
  name: string | null;
  /** The revision the puzzle was at. */
  revision: number;
  createdAt: string;
  progress: PuzzleProgress;
}

/** `GET /studio/puzzles/{id}/versions`, newest first. */
export interface VersionList {
  versions: PuzzleVersion[];
  next: string | null;
}

/** `GET /studio/puzzles/{id}/versions/{versionId}`. */
export interface VersionOpened extends PuzzleVersion {
  document: StudioDocument;
}

/** `POST /studio/puzzles/{id}/versions`: name what is saved at `revision`. */
export interface NameVersionRequest {
  name: string;
  revision: number;
}

/** `PATCH /studio/puzzles/{id}/versions/{versionId}`. */
export interface RenameVersionRequest {
  name: string;
}

/** `POST /studio/puzzles/{id}/restore`, with `If-Match`. */
export interface RestoreRequest {
  versionId: string;
}

// Errors

/** The codes these routes add to section 12's. */
export type StudioErrorCode =
  | "STUDIO_PUZZLE_NOT_FOUND"
  | "PUZZLE_EXISTS"
  | "PUZZLE_DELETED"
  | "REVISION_MISMATCH"
  | "PRECONDITION_REQUIRED"
  | "DOCUMENT_INVALID"
  | "DOCUMENT_TOO_LARGE"
  | "SCHEMA_TOO_OLD"
  | "SCHEMA_UNKNOWN"
  | "VERSION_NOT_FOUND"
  | "LIMIT_REACHED";

/** An error's body. The fields after `message` come only with the code they are named under. */
export interface StudioErrorBody {
  error: StudioErrorCode;
  message: string;
  /** `REVISION_MISMATCH`: where the puzzle stands. */
  revision?: number;
  /**
   * `DOCUMENT_INVALID`: the rules broken and where, at most 50. An address can hold an answer's
   * letters, so it is for the maker's screen and never for a log (INV-S11).
   */
  problems?: { rule: string; at: string }[];
  /** `LIMIT_REACHED`: which limit, and how many it allows. */
  limit?: "puzzles" | "versions";
  max?: number;
}
