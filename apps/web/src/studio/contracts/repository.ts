// Where puzzles are kept. The version in use keeps them on this device; one that keeps them on a
// server would answer the same calls. Every save names the revision it started from (INV-S6).
import type { StudioDocument } from "@crossy/protocol/studio";
import type { SaveFailure } from "@crossy/studio-desk";

/** Why an account will not take a puzzle. Sending the same one again would not help. */
export type Refusal = "tooLarge" | "tooMany" | "other";

export interface PuzzleSummary {
  readonly id: string;
  /** Empty when the maker has not named it. */
  readonly title: string;
  readonly rows: number;
  readonly cols: number;
  /** Black squares, for the small picture. */
  readonly blocks: readonly number[];
  /** Squares with a letter, for the same picture, and how many could have one. */
  readonly filled: readonly number[];
  readonly openSquares: number;
  readonly createdAt: number;
  readonly savedAt: number;
  /** When it was deleted. It can be restored for 30 days after. */
  readonly deletedAt?: number;
  /** On this device only, and the maker can save it to their account. */
  readonly canSaveToAccount?: true;
  /** Published, and a room can be started on it. As the account last said, so it may be missing. */
  readonly published?: true;
  /** It was in this maker's account and is not any more. */
  readonly goneFromAccount?: true;
  /** The account would not take what is here, and why. As this page last heard. */
  readonly refused?: Refusal;
}

export interface StoredPuzzle {
  readonly id: string;
  readonly document: StudioDocument;
  /** The save counter. */
  readonly revision: number;
  readonly savedAt: number;
  /** Undo and redo, as the store wrote them. A device keeps them; a server need not. */
  readonly history?: unknown;
}

export type SaveResult =
  | { readonly status: "saved"; readonly revision: number; readonly at: number }
  /** Another save landed first. Nothing was written; `current` is what is there. */
  | { readonly status: "changedElsewhere"; readonly current: StoredPuzzle }
  | { readonly status: "failed"; readonly reason: SaveFailure };

/** Thrown by any call but `save` when the storage itself will not answer. */
export class StorageFailed extends Error {
  override readonly name = "StorageFailed";
  constructor(readonly reason: "full" | "unavailable") {
    super(`puzzle storage ${reason}`);
  }
}

/** Thrown when a puzzle is in the account and not on this device, and the account cannot be asked. */
export class AccountUnreachable extends Error {
  override readonly name = "AccountUnreachable";
}

/** Thrown when a puzzle that is only in the account cannot be restored: the account has as many as it
 * takes. */
export class AccountFull extends Error {
  override readonly name = "AccountFull";
}

export interface PuzzleRepository {
  /** Newest first, without deleted ones. */
  list(): Promise<PuzzleSummary[]>;
  /** Deleted in the last 30 days, most recent first. */
  listDeleted(): Promise<PuzzleSummary[]>;
  /** Null when there is no such puzzle, or it is deleted. */
  open(id: string): Promise<StoredPuzzle | null>;
  /** It is deleted, and can still be restored. */
  isDeleted(id: string): Promise<boolean>;
  /** The document may be mid-edit; it is stored whole. Without a history, the one kept stays. */
  save(
    id: string,
    document: StudioDocument,
    baseRevision: number,
    history?: unknown,
  ): Promise<SaveResult>;
  /** The new puzzle's id. `copyOf`: the puzzle it was made from, whose owner it keeps. */
  create(document: StudioDocument, copyOf?: string): Promise<string>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  /** Called when a puzzle is created, saved, deleted or restored, here or in another tab. */
  subscribe(listener: () => void): () => void;
}
