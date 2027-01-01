// Publishing a puzzle, and taking an edition back (PROTOCOL.md section 12c, "Publishing"). What may
// be published and what a room is given are packages/studio's; the library is the puzzles module's.
// This decides which edition a request makes and what the library then shows.
//
// Every write here first takes a lock on the maker's publishing, because two of their puzzles can
// share one in the library, and whether it is still wanted is a question about both.
import type {
  Edition,
  EditionChange,
  PublishError,
  Published,
  StudioDocument,
} from "@crossy/protocol/studio";
import { compile, publishProblems } from "@crossy/studio";
import type { CompiledPuzzle, Problem } from "@crossy/studio";
import type { Db, DbTx } from "../db/client";
import { dressPuzzle } from "../pictures/dressing";
import {
  addToLibrary,
  clearBylines,
  retireFromLibrary,
  sameButForClues,
} from "../puzzles/library";
import { openStored } from "./document";
import { isRefusal } from "./errors";
import type { Refusal } from "./errors";
import {
  deleteEverythingOf,
  editionByKey,
  insertEdition,
  isLatestOfAny,
  keepVersion,
  latestEdition,
  lockPublishing,
  lockPuzzle,
  publishedPuzzleIds,
  readEdition,
  readPuzzle,
  setWithdrawnAt,
} from "./repository";

/**
 * A document with text any column takes: no NUL, and no half of a surrogate pair, which the library's
 * jsonb refuses. Done before the checks, so a clue that was nothing else counts as missing.
 */
const printable = (document: StudioDocument): StudioDocument =>
  JSON.parse(JSON.stringify(document), (_key, value: unknown) =>
    typeof value === "string"
      ? value.replaceAll("\0", "").replace(/\p{Surrogate}/gu, "�")
      : value,
  ) as StudioDocument;

/** A problem as it is sent: a code and places, none of the letters some problems carry. */
const asError = ({ code, squares, entries }: Problem): PublishError => ({
  code,
  ...(squares !== undefined && { squares }),
  ...(entries !== undefined && { entries }),
});

/**
 * The puzzle as the library keeps it: dressed, where its maker dressed it, with what everybody is sent apart from how
 * it ends (INV-6). `check` has held the look to the same limits but for one: what is drawn while people solve can take
 * more to write down than the strip it is cut from.
 */
function dressed({
  look,
  ...plain
}: CompiledPuzzle): Omit<CompiledPuzzle, "look"> | readonly PublishError[] {
  if (look === undefined) return plain;
  const made = dressPuzzle(plain.puzzle, look);
  if (made.ok) return { ...plain, puzzle: made.puzzle };
  const { refused } = made;
  if (refused.includes("squares") || refused.includes("unreadable"))
    throw new Error(`a compiled look was refused: ${refused.join()}`);
  return [{ code: refused.includes("ms") ? "LOOK_TOO_LONG" : "LOOK_TOO_MUCH" }];
}

export interface PublishRequested {
  readonly puzzleId: string;
  readonly revision: number;
  /** The device's, one for each press of Publish. */
  readonly key: string;
}

export function publishPuzzle(
  db: Db,
  ownerId: string,
  { puzzleId, revision, key }: PublishRequested,
  now: Date,
): Promise<Published | Refusal> {
  return db.transaction(async (tx) => {
    await lockPublishing(tx, ownerId);
    const stored = await lockPuzzle(tx, ownerId, puzzleId);
    if (stored === null) return { error: "STUDIO_PUZZLE_NOT_FOUND" };
    if (stored.deletedAt !== null) return { error: "PUZZLE_DELETED" };
    const made = await editionByKey(tx, ownerId, key);
    if (made !== null)
      return made.studioPuzzleId === puzzleId &&
        made.edition.revision === revision
        ? { edition: made.edition }
        : { error: "IDEMPOTENCY_KEY_REUSED" };
    if (stored.revision !== revision)
      return { error: "REVISION_MISMATCH", revision: stored.revision };

    const opened = await readPuzzle(tx, ownerId, puzzleId);
    const latestSchema = openStored(opened!.document);
    if (isRefusal(latestSchema)) return latestSchema;
    const document = printable(latestSchema);
    const { errors } = publishProblems(document);
    if (errors.length > 0)
      return { error: "NOT_PUBLISHABLE", errors: errors.map(asError) };
    const ready = dressed(compile(document));
    if (!("puzzle" in ready))
      return { error: "NOT_PUBLISHABLE", errors: [...ready] };
    const added = await addToLibrary(tx, ownerId, ready, { kind: "studio" });
    if (!added.ok) {
      // The one domain check that can still say no: a grid of black squares.
      if (added.code === "DEGENERATE_GRID")
        return { error: "NOT_PUBLISHABLE", errors: [{ code: added.code }] };
      throw new Error(`the library refused a compiled puzzle: ${added.code}`);
    }

    const before = await latestEdition(tx, ownerId, puzzleId);
    const same = before?.puzzleId === added.puzzleId;
    if (before !== null && same && before.withdrawnAt === null)
      return { edition: before, unchanged: true };

    await keepVersion(tx, ownerId, puzzleId, { kind: "edition", at: now });
    const edition: Edition = {
      number: (before?.number ?? 0) + 1,
      puzzleId: added.puzzleId,
      change: await changeFrom(tx, ownerId, before, added.puzzleId),
      revision,
      publishedAt: now.toISOString(),
      withdrawnAt: null,
    };
    await insertEdition(tx, ownerId, puzzleId, key, edition);
    if (before !== null && !same)
      await retireIfUnwanted(tx, ownerId, before.puzzleId, now);
    return { edition };
  });
}

async function changeFrom(
  tx: DbTx,
  ownerId: string,
  before: Edition | null,
  puzzleId: string,
): Promise<EditionChange> {
  if (before === null) return "first";
  if (before.puzzleId === puzzleId) return "none";
  return (await sameButForClues(tx, ownerId, before.puzzleId, puzzleId))
    ? "clues"
    : "grid";
}

/** A puzzle stays in the library while it is the latest edition of any of the maker's puzzles. */
async function retireIfUnwanted(
  tx: DbTx,
  ownerId: string,
  libraryPuzzleId: string,
  now: Date,
): Promise<void> {
  if (!(await isLatestOfAny(tx, ownerId, libraryPuzzleId)))
    await retireFromLibrary(tx, ownerId, libraryPuzzleId, now);
}

/** Needs the edition and not the puzzle it came from, which may be in the trash or gone. */
export function withdrawEdition(
  db: Db,
  ownerId: string,
  puzzleId: string,
  number: number,
  now: Date,
): Promise<Published | Refusal> {
  return db.transaction(async (tx) => {
    await lockPublishing(tx, ownerId);
    const edition = await readEdition(tx, ownerId, puzzleId, number);
    if (edition === null) return { error: "EDITION_NOT_FOUND" };
    if (edition.withdrawnAt !== null) return { edition };
    await setWithdrawnAt(tx, ownerId, puzzleId, number, now);
    await retireIfUnwanted(tx, ownerId, edition.puzzleId, now);
    return { edition: { ...edition, withdrawnAt: now.toISOString() } };
  });
}

/**
 * What the deletion of an account does to the maker's work, inside its transaction. Everything in the
 * Studio goes. What was published stays playable, since friends may be in the middle of it, without
 * the maker's byline. That rule is here and nowhere else.
 */
export async function deleteMakersWork(
  tx: DbTx,
  ownerId: string,
): Promise<void> {
  await lockPublishing(tx, ownerId);
  await clearBylines(tx, ownerId, await publishedPuzzleIds(tx, ownerId));
  await deleteEverythingOf(tx, ownerId);
}
