// A puzzle's versions (PROTOCOL.md section 12c, "Versions"; design/studio/ARCHITECTURE.md section
// 4.4). Every write here locks the puzzle first, so versions are added, thinned and deleted one
// transaction at a time and no snapshot goes while a version is being pointed at it.
import type { PuzzleVersion } from "@crossy/protocol/studio";
import type { Db, DbTx } from "../db/client";
import type { Refusal } from "./errors";
import {
  datedVersions,
  deleteVersions,
  findNamed,
  keepVersion,
  lockPuzzle,
  readVersion,
  setVersionName,
} from "./repository";
import type { StoredPuzzle } from "./repository";
import { thinned } from "./thinning";

const NAMED_MAX = 200;
/** The oldest clash version makes room for a new one: a save that settles a clash is never refused. */
const CLASHES_MAX = 200;
const FULL: Refusal = {
  error: "LIMIT_REACHED",
  limit: "versions",
  max: NAMED_MAX,
};

/** Keep the stored document as a version before something replaces it, and thin what has aged. */
export async function keepWhatIsStored(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  kind: "automatic" | "clash" | "restore",
  now: Date,
): Promise<void> {
  await keepVersion(tx, ownerId, puzzleId, { kind, at: now });
  const of = (...kinds: ("automatic" | "clash" | "restore")[]) =>
    datedVersions(tx, ownerId, puzzleId, kinds);
  const drop =
    kind === "clash"
      ? (await of("clash")).slice(CLASHES_MAX).map(({ id }) => id)
      : thinned(await of("automatic", "restore"), now);
  await deleteVersions(tx, ownerId, puzzleId, drop);
}

/** Lock the puzzle for a write to its versions, which needs it out of the trash. */
async function inPuzzle<T>(
  db: Db,
  ownerId: string,
  puzzleId: string,
  write: (tx: DbTx, stored: StoredPuzzle) => Promise<T | Refusal>,
): Promise<T | Refusal> {
  return db.transaction(async (tx) => {
    const stored = await lockPuzzle(tx, ownerId, puzzleId);
    if (stored === null) return { error: "STUDIO_PUZZLE_NOT_FOUND" };
    if (stored.deletedAt !== null) return { error: "PUZZLE_DELETED" };
    return write(tx, stored);
  });
}

const isFull = async (
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
): Promise<boolean> =>
  (await datedVersions(tx, ownerId, puzzleId, ["named"])).length >= NAMED_MAX;

/** Name what is saved now. `added` is false when this name and content were a version already. */
export function nameVersion(
  db: Db,
  ownerId: string,
  puzzleId: string,
  revision: number,
  name: string,
  now: Date,
): Promise<{ version: PuzzleVersion; added: boolean } | Refusal> {
  return inPuzzle(db, ownerId, puzzleId, async (tx, stored) => {
    if (stored.revision !== revision)
      return { error: "REVISION_MISMATCH", revision: stored.revision };
    const same = await findNamed(tx, ownerId, puzzleId, name, stored.digest);
    if (same !== null) return { version: same, added: false };
    if (await isFull(tx, ownerId, puzzleId)) return FULL;
    const kept = { kind: "named", name, at: now } as const;
    const id = await keepVersion(tx, ownerId, puzzleId, kept);
    const version = await readVersion(tx, ownerId, puzzleId, id);
    return { version: version!, added: true };
  });
}

/** Name a version, which makes it a named one. An edition's stays as it was published. */
export function renameVersion(
  db: Db,
  ownerId: string,
  puzzleId: string,
  versionId: string,
  name: string,
): Promise<PuzzleVersion | Refusal> {
  return inPuzzle(db, ownerId, puzzleId, async (tx) => {
    const version = await readVersion(tx, ownerId, puzzleId, versionId);
    if (version === null) return { error: "VERSION_NOT_FOUND" };
    if (version.kind === "edition") return { error: "VERSION_PUBLISHED" };
    if (version.kind !== "named" && (await isFull(tx, ownerId, puzzleId)))
      return FULL;
    await setVersionName(tx, ownerId, puzzleId, versionId, name);
    return { ...version, kind: "named", name };
  });
}

export function deleteVersion(
  db: Db,
  ownerId: string,
  puzzleId: string,
  versionId: string,
): Promise<{ deleted: true } | Refusal> {
  return inPuzzle(db, ownerId, puzzleId, async (tx) => {
    const version = await readVersion(tx, ownerId, puzzleId, versionId);
    if (version === null) return { error: "VERSION_NOT_FOUND" };
    if (version.kind === "edition") return { error: "VERSION_PUBLISHED" };
    await deleteVersions(tx, ownerId, puzzleId, [versionId]);
    return { deleted: true };
  });
}
