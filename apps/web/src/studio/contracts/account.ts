// Puzzles kept in the maker's account as well as on the device (ARCHITECTURE.md, section 4.3).
// Syncing asks an `AccountPort` and an `AccountStorage`, both written here in the Studio's own
// terms: nothing in this file knows of a route, a status code or a database.
import type { StudioDocument } from "./document";
import type { PuzzleRepository, PuzzleSummary } from "./repository";

/** A document as the account has it, and the account's save counter for it. */
export interface Held {
  readonly revision: number;
  readonly document: StudioDocument;
}

/** Any call can meet these. A call whose answer never comes is `offline`: it may have landed. */
export type NoAnswer =
  | { readonly status: "offline"; readonly retryAfterMs?: number }
  | { readonly status: "notSignedIn" };
/** Why the account will not take a document. Sending the same one again would not help. */
export type Refusal = "tooLarge" | "tooMany" | "other";

export interface RefusedByAccount {
  readonly status: "refused";
  readonly reason: Refusal;
}

export type AccountSaveAnswer =
  | { readonly status: "saved"; readonly revision: number }
  /** Another save landed first. Nothing was written. */
  | { readonly status: "changedElsewhere" }
  /** In the account's trash. Nothing was written. */
  | { readonly status: "deleted" }
  /** The account has no such puzzle, not even in its trash. */
  | { readonly status: "gone" }
  /** This page and the account disagree about the format: a newer page is needed. */
  | { readonly status: "tooNew" }
  | RefusedByAccount
  | NoAnswer;
export type AccountOpenAnswer =
  /** The document is as it was saved: bring it to today's shape before use. */
  | ({ readonly status: "opened"; readonly savedAt: number } & Held)
  /** Still at the revision the caller named. */
  | { readonly status: "unchanged" }
  | { readonly status: "deleted" }
  | { readonly status: "gone" }
  | NoAnswer;
export type AccountListAnswer =
  | { readonly status: "listed"; readonly puzzles: readonly ListedPuzzle[] }
  | NoAnswer;

/** A puzzle as the account lists it. */
export type ListedPuzzle = PuzzleSummary & { readonly revision: number };

/**
 * One maker's puzzles in their account. Every call answers, in a bounded time, and never throws.
 * Sending a document the account already holds answers `saved`, so any call can be repeated.
 */
export interface AccountPort {
  /** Every puzzle, or every one in the trash. */
  list(which: "kept" | "deleted"): Promise<AccountListAnswer>;
  /** `known`: the revision the caller has, if any. */
  open(id: string, known: number | null): Promise<AccountOpenAnswer>;
  /** The id is the device's, so a puzzle can start offline. Never answers `gone`. */
  create(id: string, document: StudioDocument): Promise<AccountSaveAnswer>;
  /** `keepPrevious`: keep the document this one replaces as a version, in the same step. */
  save(
    id: string,
    document: StudioDocument,
    from: number,
    keepPrevious: boolean,
  ): Promise<AccountSaveAnswer>;
  remove(
    id: string,
  ): Promise<{ readonly status: "removed" | "gone" } | NoAnswer>;
  /** Refused by an account that is full. */
  restore(
    id: string,
  ): Promise<
    { readonly status: "restored" | "gone" } | RefusedByAccount | NoAnswer
  >;
}

/** Two sets of changes to one document. A clash is when they touch the same entry (INV-S7). */
export type Merge = (
  base: StudioDocument,
  mine: StudioDocument,
  theirs: StudioDocument,
) =>
  | { readonly status: "merged"; readonly document: StudioDocument }
  | { readonly status: "clash" };

/** A document sent and not answered yet. */
export interface Sent {
  readonly document: StudioDocument;
  /** The revision it replaces. Null: it is the puzzle's first save. */
  readonly from: number | null;
  readonly keepPrevious: boolean;
}
/** What the device remembers about a puzzle's account copy, so a page can end at any moment. */
export interface SyncRecord {
  /** The last document the account confirmed. Null: none yet. */
  readonly base: Held | null;
  readonly sent: Sent | null;
}

/** Where the open puzzle stands with the account. */
export type SyncStatus =
  /** Never put in the account, though this maker's new puzzles go there. */
  | { readonly status: "here" }
  | { readonly status: "saved" }
  | { readonly status: "saving" }
  /** There are changes the account does not have. They are on the device, and go by themselves. */
  | { readonly status: "offline" }
  | { readonly status: "notSignedIn" }
  /** Deleted in the account, from another device. This device keeps its copy. */
  | { readonly status: "deleted" }
  /** It was in the account and is not any more. This device keeps its copy for
   * the same maker, and never puts it back by itself: they may have deleted the account. */
  | { readonly status: "gone" }
  | { readonly status: "tooNew" }
  | { readonly status: "refused"; readonly reason: Refusal };

export interface SyncNotice {
  readonly status: SyncStatus;
  /** Clashes since the puzzle was opened. The other copy of each is kept as a version. */
  readonly clashes: number;
  /** The account has some copy of the puzzle, this one or an earlier one. */
  readonly there: boolean;
  /** What the account holds, while that is everything there is here. */
  readonly held: Held | null;
}

/** The open puzzle's account copy, as the page has it. */
export interface AccountCopy {
  /** The account has some copy of the puzzle, this one or an earlier one. */
  there(): boolean;
  /** What the account holds, while that is everything there is here. */
  held(): Held | null;
  /** Null: nothing is in the way, though it may not be saved yet. */
  hurdle(): Hurdle | null;
  /** Clashes since the puzzle was opened. */
  clashes(): number;
  /** Told when any of these may say something else. */
  subscribe(listener: () => void): () => void;
  /** Save now. */
  save(): void;
  /** See what the account has now. */
  look(): void;
}

/** Why the account does not hold what is here, and waiting will not mend it. */
export type Hurdle =
  /** Whoever is here keeps no puzzles in an account, or another tab is editing this one. */
  | "noAccount"
  /** The puzzle is on this device only. */
  | "here"
  | "gone"
  | "deleted"
  | "offline"
  | "signIn"
  | "newer"
  | "refused"
  /** Two devices clashed while it was being saved. Which copy is meant is for the maker to say. */
  | "clash";

/** What the device's list keeps beside each puzzle that belongs to an account. */
export interface AccountMark {
  readonly owner: string;
  /** The account's revision, once it has one. */
  readonly revision: number | null;
  /** The device's revision that the account has. Another number, or null, is work to send. */
  readonly saved: number | null;
  /** The account has it in the trash. */
  readonly deleted: boolean;
  /** The account no longer has it. It is still its owner's, and only they see it here. */
  readonly gone?: true;
  /** People could start a room on it, when this device last heard. */
  readonly published?: true;
}
export type DevicePuzzle = PuzzleSummary & {
  /** The device's own save counter. */
  readonly revision: number;
  /** Absent: this puzzle is on this device only. */
  readonly account?: AccountMark;
};

/** The device's storage, as syncing uses it. */
export interface AccountStorage {
  /** Every puzzle on the device, whoever's it is, deleted ones too. */
  rows(): Promise<DevicePuzzle[]>;
  /** Whose the puzzle is and what is remembered. Null when it is nobody's. */
  record(id: string): Promise<{
    readonly owner: string;
    readonly gone: boolean;
    readonly record: SyncRecord;
  } | null>;
  /** A new puzzle that is this account's from the moment it is on the device. Its id. */
  createFor(document: StudioDocument, owner: string): Promise<string>;
  /** The puzzle belongs to this account from now on, and goes there. One that belongs to another
   * stays with it. */
  give(id: string, owner: string): Promise<void>;
  /**
   * Remember where the puzzle stands. Refused (false) when the device's copy is no longer at
   * `at`: another tab has saved since, and what it remembers is newer.
   */
  keep(
    id: string,
    at: number,
    record: SyncRecord,
    allSaved: boolean,
  ): Promise<boolean>;
  /** Put a puzzle from the account on the device, unless it is there. */
  put(
    id: string,
    owner: string,
    held: Held,
    times: { readonly createdAt: number; readonly savedAt: number },
  ): Promise<void>;
  /** The account's trash has it, or no longer does. With `follow`, the same goes for the copy here:
   * deleted at that time, or not deleted. */
  accountDeleted(
    id: string,
    deleted: boolean,
    follow?: { readonly deletedAt?: number },
  ): Promise<void>;
  /** Remember whether people can start a room on it. */
  accountPublished(id: string, published: boolean): Promise<void>;
  /** The account no longer has the puzzle. It keeps its owner. */
  forgetAccount(id: string): Promise<void>;
}
export type DeviceRepository = PuzzleRepository & AccountStorage;

/** Who is signed in, as far as the Studio cares. */
export interface MakerSession {
  /** Null: nobody, or a guest. */
  readonly account: string | null;
  /** May put a new puzzle in the account. Reading and saving the ones there never asks this. */
  readonly mayStart: boolean;
  /** Nothing may be sent for this account: it is being deleted. Its puzzles still show here. */
  readonly paused?: true;
}
export interface SessionSource {
  read(): MakerSession;
  /** Told when any of it changes. */
  subscribe(listener: () => void): () => void;
}
export type { Moment } from "../../net/moments";
