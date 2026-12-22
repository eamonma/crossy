// Creating, saving, restoring and the trash (PROTOCOL.md section 12c). What a write comes to is decided by two
// pure functions; the rest carries the decision out in one transaction, with the puzzle locked so
// that the decision still holds when it is written.
import type { PuzzleSaved } from "@crossy/protocol/studio";
import type { Db, DbTx } from "../db/client";
import { readDocument } from "./document";
import type { ReadyDocument } from "./document";
import { isRefusal } from "./errors";
import type { Refusal } from "./errors";
import {
  countPuzzles,
  insertPuzzle,
  lockPuzzle,
  openVersion,
  replaceDocument,
  setDeletedAt,
} from "./repository";
import type { StoredPuzzle } from "./repository";
import { keepWhatIsStored } from "./versions";

/** Puzzles an account holds outside the trash. */
export const PUZZLES_MAX = 500;

/** A save this long after the last version kept on the way keeps another first. */
const CHECKPOINT_AFTER_MS = 10 * 60_000;

type Stored = Pick<
  StoredPuzzle,
  "revision" | "schemaVersion" | "digest" | "deletedAt"
>;
type Sent = Pick<ReadyDocument, "schemaVersion" | "digest">;
/** `alreadyApplied`: the document sent is the one stored, so an earlier answer was lost. */
type Decision = "write" | "alreadyApplied" | Refusal;

/**
 * Every save names the revision it started from and is refused if the puzzle has moved on (INV-S6),
 * and an older client never writes over a newer document (INV-S9).
 */
export function decideSave(
  stored: Stored | null,
  revision: number,
  sent: Sent,
): Decision {
  if (stored === null) return { error: "STUDIO_PUZZLE_NOT_FOUND" };
  if (stored.deletedAt !== null) return { error: "PUZZLE_DELETED" };
  if (stored.digest === sent.digest) return "alreadyApplied";
  if (sent.schemaVersion < stored.schemaVersion)
    return { error: "SCHEMA_TOO_OLD" };
  if (stored.revision !== revision)
    return { error: "REVISION_MISMATCH", revision: stored.revision };
  return "write";
}

/** `stored` is the maker's own puzzle under this id. */
export function decideCreate(stored: Stored | null, sent: Sent): Decision {
  if (stored === null) return "write";
  if (stored.deletedAt !== null) return { error: "PUZZLE_DELETED" };
  if (stored.digest === sent.digest) return "alreadyApplied";
  return { error: "REVISION_MISMATCH", revision: stored.revision };
}

const saved = (revision: number, updatedAt: Date): PuzzleSaved => ({
  revision,
  updatedAt: updatedAt.toISOString(),
});
const standing = (stored: StoredPuzzle | null): PuzzleSaved =>
  saved(stored!.revision, stored!.updatedAt);

/** Checked as a puzzle is added. Two at once can pass it together, which does no harm. */
const isFull = async (tx: DbTx, ownerId: string): Promise<boolean> =>
  (await countPuzzles(tx, ownerId)) >= PUZZLES_MAX;
const FULL: Refusal = {
  error: "LIMIT_REACHED",
  limit: "puzzles",
  max: PUZZLES_MAX,
};

export function createPuzzle(
  db: Db,
  ownerId: string,
  puzzleId: string,
  ready: ReadyDocument,
  now: Date,
): Promise<(PuzzleSaved & { created?: true }) | Refusal> {
  return db.transaction(async (tx) => {
    let stored = await lockPuzzle(tx, ownerId, puzzleId);
    if (stored === null) {
      if (await isFull(tx, ownerId)) return FULL;
      if (await insertPuzzle(tx, ownerId, puzzleId, ready, now))
        return { ...saved(1, now), created: true };
      // Taken: by this maker a moment ago, or by someone else.
      stored = await lockPuzzle(tx, ownerId, puzzleId);
      if (stored === null) return { error: "PUZZLE_EXISTS" };
    }
    const decision = decideCreate(stored, ready);
    return typeof decision === "string" ? standing(stored) : decision;
  });
}

export function savePuzzle(
  db: Db,
  ownerId: string,
  puzzleId: string,
  revision: number,
  ready: ReadyDocument,
  keepPrevious: "clash" | undefined,
  now: Date,
): Promise<PuzzleSaved | Refusal> {
  return db.transaction(async (tx) => {
    const stored = await lockPuzzle(tx, ownerId, puzzleId);
    const decision = decideSave(stored, revision, ready);
    if (decision === "alreadyApplied") return standing(stored);
    if (decision !== "write") return decision;
    const sinceKept = now.getTime() - stored!.checkpointAt.getTime();
    const kind =
      keepPrevious ??
      (sinceKept > CHECKPOINT_AFTER_MS ? "automatic" : undefined);
    if (kind !== undefined)
      await keepWhatIsStored(tx, ownerId, puzzleId, kind, now);
    const kept = kind !== undefined;
    return saved(
      await replaceDocument(tx, ownerId, puzzleId, ready, kept, now),
      now,
    );
  });
}

/** Save a version again, as a new revision. What it replaces is kept, so nothing is lost by it. */
export function restoreVersion(
  db: Db,
  ownerId: string,
  puzzleId: string,
  revision: number,
  versionId: string,
  now: Date,
): Promise<PuzzleSaved | Refusal> {
  return db.transaction(async (tx) => {
    const stored = await lockPuzzle(tx, ownerId, puzzleId);
    if (stored === null) return { error: "STUDIO_PUZZLE_NOT_FOUND" };
    if (stored.deletedAt !== null) return { error: "PUZZLE_DELETED" };
    const version = await openVersion(tx, ownerId, puzzleId, versionId);
    if (version === null) return { error: "VERSION_NOT_FOUND" };
    const ready = readDocument(version.document, { upgraded: true });
    if (isRefusal(ready)) return ready;
    const decision = decideSave(stored, revision, ready);
    if (decision === "alreadyApplied") return standing(stored);
    if (decision !== "write") return decision;
    await keepWhatIsStored(tx, ownerId, puzzleId, "restore", now);
    return saved(
      await replaceDocument(tx, ownerId, puzzleId, ready, true, now),
      now,
    );
  });
}

export function deletePuzzle(
  db: Db,
  ownerId: string,
  puzzleId: string,
  now: Date,
): Promise<Refusal | null> {
  return db.transaction(async (tx) => {
    const stored = await lockPuzzle(tx, ownerId, puzzleId);
    if (stored === null) return { error: "STUDIO_PUZZLE_NOT_FOUND" };
    if (stored.deletedAt === null)
      await setDeletedAt(tx, ownerId, puzzleId, now);
    return null;
  });
}

export function undeletePuzzle(
  db: Db,
  ownerId: string,
  puzzleId: string,
): Promise<PuzzleSaved | Refusal> {
  return db.transaction(async (tx) => {
    const stored = await lockPuzzle(tx, ownerId, puzzleId);
    if (stored === null) return { error: "STUDIO_PUZZLE_NOT_FOUND" };
    if (stored.deletedAt !== null) {
      if (await isFull(tx, ownerId)) return FULL;
      await setDeletedAt(tx, ownerId, puzzleId, null);
    }
    return standing(stored);
  });
}
