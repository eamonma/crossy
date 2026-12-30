// The kept copies of a puzzle (ARCHITECTURE.md, section 4.4), in the Studio's words.
import type { Hurdle, NoAnswer } from "./account";
import type { StudioDocument, VersionKind } from "@crossy/protocol/studio";
import type { NotThere } from "./publishing";

export interface Version {
  readonly id: string;
  /** Why it was kept: as the maker worked, by name, when two devices clashed, just before another
   * version was used, or as it was published. */
  readonly kind: VersionKind;
  readonly name: string | null;
  readonly revision: number;
  readonly keptAt: number;
  /** Entries in the grid, and how many have a clue. */
  readonly entries: number;
  readonly clued: number;
  /** Squares that take a letter, and how many have one. */
  readonly squares: number;
  readonly filled: number;
}

export type VersionsAnswer =
  | {
      readonly status: "listed";
      readonly versions: readonly Version[];
      /** For the next page. Null on the last. */
      readonly next: string | null;
    }
  | NotThere
  | NoAnswer;
export type VersionAnswer =
  /** The document is as it was kept: bring it to today's shape before use. */
  | { readonly status: "opened"; readonly document: StudioDocument }
  | { readonly status: "none" }
  | NotThere
  | NoAnswer;
export type NameAnswer =
  | { readonly status: "named"; readonly version: Version }
  | { readonly status: "movedOn" }
  /** The puzzle has as many named versions as it can. */
  | { readonly status: "tooMany" }
  | NotThere
  | NoAnswer;
export type RenameAnswer =
  | { readonly status: "renamed"; readonly version: Version }
  | { readonly status: "none" }
  | NotThere
  | NoAnswer;
export type RemoveAnswer =
  /** It is not kept any more, whoever deleted it. */
  { readonly status: "removed" } | NotThere | NoAnswer;
export type UseAnswer =
  /** The puzzle is at this revision now: the one named, when it was that version already. */
  | { readonly status: "used"; readonly revision: number }
  | { readonly status: "movedOn" }
  | { readonly status: "none" }
  | NotThere
  | NoAnswer;

/** For whoever is signed in. Every call answers, in a bounded time, never throws, and can be asked
 * again after a lost answer. */
export interface VersionsPort {
  /** Newest first. */
  list(id: string, after: string | null): Promise<VersionsAnswer>;
  open(id: string, versionId: string): Promise<VersionAnswer>;
  /** Keep what the account holds at `revision`, under a name. */
  name(id: string, revision: number, name: string): Promise<NameAnswer>;
  /** For a named version. */
  rename(id: string, versionId: string, name: string): Promise<RenameAnswer>;
  /** Delete a named version for good. */
  remove(id: string, versionId: string): Promise<RemoveAnswer>;
  /** Make a version the puzzle again. What it replaces, at `from`, is kept as a version. */
  use(id: string, versionId: string, from: number): Promise<UseAnswer>;
}

// The versions of the open puzzle

/** Why the last thing asked for did not happen. */
export type VersionStop =
  | Hurdle
  /** Another device saved the puzzle first. */
  | "movedOn"
  /** The puzzle has as many named versions as it can. */
  | "tooMany"
  /** That version is not kept any more. */
  | "none";

export interface ChosenVersion {
  readonly version: Version;
  /** Null: on its way. */
  readonly document: StudioDocument | null;
  /** It cannot be read: made by a newer page, or damaged. */
  readonly unreadable: boolean;
}
export interface VersionsState {
  /** Newest first. Null: not known yet. */
  readonly versions: readonly Version[] | null;
  /** There are older ones, for `more`. */
  readonly older: boolean;
  readonly chosen: ChosenVersion | null;
  /** Changing: a named version is being renamed or deleted. */
  readonly busy: "naming" | "using" | "changing" | null;
  /** The version just named, until something else is done. */
  readonly named: Version | null;
  readonly stop: VersionStop | null;
  /** Something is waiting for an answer, and why it has none. */
  readonly trouble: "offline" | "notSignedIn" | null;
}

export interface Versions {
  read(): VersionsState;
  subscribe(listener: () => void): () => void;
  /** Ask for the newest again: the list is on screen. */
  refresh(): Promise<void>;
  more(): Promise<void>;
  /** Look at one, or at none. */
  choose(version: Version | null): Promise<void>;
  /** Look at the copy that lost when two devices last clashed. */
  chooseClash(): Promise<void>;
  /** Make the chosen version the puzzle. What it replaces is kept as a version. */
  use(): Promise<void>;
  /** Keep what is here now, under a name. */
  name(name: string): Promise<void>;
  /** Give a named version another name. */
  rename(version: Version, name: string): Promise<void>;
  /** Delete a named version for good. */
  remove(version: Version): Promise<void>;
  wake(): void;
  close(): void;
}
