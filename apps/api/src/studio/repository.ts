// The Studio's tables, and the only SQL that touches them (design/studio/ARCHITECTURE.md section 9;
// single writer, INV-7). Every function takes the maker's id and every statement names it, so there
// is no way here to read a puzzle by its id alone (INV-S10). The one exception reads nothing back:
// `deleteOldTrash`, which counts what it removes.
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  notExists,
  sql,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { schema } from "@crossy/db";
import type {
  AccountPuzzle,
  Edition,
  EditionChange,
  Preset,
  PuzzleOpened,
  PuzzleProgress,
  PuzzleVersion,
  StudioDocument,
  VersionKind,
  VersionOpened,
} from "@crossy/protocol/studio";
import type { Db, DbTx } from "../db/client";
import type { Cursor } from "../http/pagination";
import type { ReadyDocument } from "./document";
import type { Dated } from "./thinning";

const { studioEditions, studioPuzzles, studioSnapshots, studioVersions } =
  schema;

/** What a write has to know about the puzzle it is for. */
export interface StoredPuzzle {
  readonly revision: number;
  readonly schemaVersion: number;
  readonly digest: string;
  readonly checkpointAt: Date;
  readonly updatedAt: Date;
  readonly deletedAt: Date | null;
}

const own = (ownerId: string, puzzleId: string): SQL | undefined =>
  and(eq(studioPuzzles.puzzleId, puzzleId), eq(studioPuzzles.ownerId, ownerId));

/** The rows after a page's last one, in a list ordered by an instant and then an id, both falling. */
const beforeCursor = (
  instant: PgColumn,
  id: PgColumn,
  after: Cursor | null,
): SQL | undefined =>
  after === null
    ? undefined
    : sql`(${instant}, ${id}) < (${after.at.toISOString()}::timestamptz, ${after.id}::uuid)`;

/**
 * The puzzle, held until the transaction ends. Every write takes this first, so writes to one puzzle
 * run one after another and each decides on what the last one left.
 */
export async function lockPuzzle(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
): Promise<StoredPuzzle | null> {
  const [row] = await tx
    .select({
      revision: studioPuzzles.revision,
      schemaVersion: studioPuzzles.schemaVersion,
      digest: studioPuzzles.digest,
      checkpointAt: studioPuzzles.checkpointAt,
      updatedAt: studioPuzzles.updatedAt,
      deletedAt: studioPuzzles.deletedAt,
    })
    .from(studioPuzzles)
    .where(own(ownerId, puzzleId))
    .for("update");
  return row ?? null;
}

/** The columns a document fills. */
const columnsOf = (ready: ReadyDocument) => ({
  schemaVersion: ready.schemaVersion,
  document: ready.document,
  documentBytes: ready.bytes,
  digest: ready.digest,
  title: ready.title,
  preset: ready.preset,
  rows: ready.rows,
  cols: ready.cols,
  progress: ready.progress,
  picture: ready.picture,
});

/** False when the id is taken, by anyone. */
export async function insertPuzzle(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  ready: ReadyDocument,
  now: Date,
): Promise<boolean> {
  const added = await tx
    .insert(studioPuzzles)
    .values({
      puzzleId,
      ownerId,
      revision: 1,
      ...columnsOf(ready),
      checkpointAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning({ puzzleId: studioPuzzles.puzzleId });
  return added.length > 0;
}

/**
 * Put a document in place of the one stored, as the next revision. `kept` says that what it replaces
 * was just kept as a version. Lock the puzzle first.
 */
export async function replaceDocument(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  ready: ReadyDocument,
  kept: boolean,
  now: Date,
): Promise<number> {
  const [row] = await tx
    .update(studioPuzzles)
    .set({
      ...columnsOf(ready),
      revision: sql`${studioPuzzles.revision} + 1`,
      updatedAt: now,
      ...(kept && { checkpointAt: now }),
    })
    .where(own(ownerId, puzzleId))
    .returning({ revision: studioPuzzles.revision });
  return row!.revision;
}

/**
 * Keep what is stored now as a version. The document is copied inside the database, and content this
 * puzzle has a copy of already is not copied again. Lock the puzzle first.
 */
export async function keepVersion(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  kept: { kind: VersionKind; name?: string; at: Date },
): Promise<string> {
  const at = sql`${kept.at.toISOString()}::timestamptz`;
  await tx.execute(sql`
    insert into ${studioSnapshots}
      (puzzle_id, owner_id, schema_version, document, digest, progress, created_at)
    select puzzle_id, owner_id, schema_version, document, digest, progress, ${at}
      from ${studioPuzzles} where ${own(ownerId, puzzleId)}
    on conflict (puzzle_id, digest) do nothing`);
  const { rows } = await tx.execute<{ version_id: string }>(sql`
    insert into ${studioVersions}
      (puzzle_id, owner_id, snapshot_id, kind, name, revision, created_at)
    select ${studioPuzzles.puzzleId}, ${studioPuzzles.ownerId}, ${studioSnapshots.snapshotId},
           ${kept.kind}, ${kept.name ?? null}, ${studioPuzzles.revision}, ${at}
      from ${studioPuzzles}
      join ${studioSnapshots} on ${studioSnapshots.puzzleId} = ${studioPuzzles.puzzleId}
                             and ${studioSnapshots.digest} = ${studioPuzzles.digest}
     where ${own(ownerId, puzzleId)}
    returning version_id`);
  return rows[0]!.version_id;
}

const ownVersions = (ownerId: string, puzzleId: string): SQL | undefined =>
  and(
    eq(studioVersions.puzzleId, puzzleId),
    eq(studioVersions.ownerId, ownerId),
  );

const oneVersion = (
  ownerId: string,
  puzzleId: string,
  versionId: string,
): SQL | undefined =>
  and(ownVersions(ownerId, puzzleId), eq(studioVersions.versionId, versionId));

/** Delete versions of a puzzle, and the snapshots nothing points at any more. */
export async function deleteVersions(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  versionIds: readonly string[],
): Promise<void> {
  if (versionIds.length === 0) return;
  await tx
    .delete(studioVersions)
    .where(
      and(
        ownVersions(ownerId, puzzleId),
        inArray(studioVersions.versionId, [...versionIds]),
      ),
    );
  await tx.delete(studioSnapshots).where(
    and(
      eq(studioSnapshots.puzzleId, puzzleId),
      eq(studioSnapshots.ownerId, ownerId),
      notExists(
        tx
          .select({ one: sql`1` })
          .from(studioVersions)
          .where(eq(studioVersions.snapshotId, studioSnapshots.snapshotId)),
      ),
    ),
  );
}

/** The puzzle's versions of some kinds, newest first: their ids and when they were made. */
export function datedVersions(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  kinds: readonly VersionKind[],
): Promise<Dated[]> {
  return tx
    .select({
      id: studioVersions.versionId,
      createdAt: studioVersions.createdAt,
    })
    .from(studioVersions)
    .where(
      and(
        ownVersions(ownerId, puzzleId),
        inArray(studioVersions.kind, [...kinds]),
      ),
    )
    .orderBy(desc(studioVersions.createdAt), desc(studioVersions.versionId));
}

const versionColumns = {
  id: studioVersions.versionId,
  kind: studioVersions.kind,
  name: studioVersions.name,
  revision: studioVersions.revision,
  createdAt: studioVersions.createdAt,
  progress: studioSnapshots.progress,
};
const asVersion = (row: {
  id: string;
  kind: string;
  name: string | null;
  revision: number;
  createdAt: Date;
  progress: unknown;
}): PuzzleVersion => ({
  id: row.id,
  kind: row.kind as VersionKind,
  name: row.name,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  progress: row.progress as PuzzleProgress,
});
const itsSnapshot = eq(studioSnapshots.snapshotId, studioVersions.snapshotId);

/** A page of a puzzle's versions, newest first, and where the next one starts. */
export async function listVersions(
  db: Db,
  ownerId: string,
  puzzleId: string,
  page: { limit: number; after: Cursor | null },
): Promise<{ versions: PuzzleVersion[]; next: Cursor | null }> {
  const { limit, after } = page;
  const rows = await db
    .select(versionColumns)
    .from(studioVersions)
    .innerJoin(studioSnapshots, itsSnapshot)
    .where(
      and(
        ownVersions(ownerId, puzzleId),
        beforeCursor(studioVersions.createdAt, studioVersions.versionId, after),
      ),
    )
    .orderBy(desc(studioVersions.createdAt), desc(studioVersions.versionId))
    .limit(limit + 1);
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  return {
    versions: shown.map(asVersion),
    next:
      rows.length > limit && last !== undefined
        ? { at: last.createdAt, id: last.id }
        : null,
  };
}

/** One version, without its document. */
export async function readVersion(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  versionId: string,
): Promise<PuzzleVersion | null> {
  const [row] = await tx
    .select(versionColumns)
    .from(studioVersions)
    .innerJoin(studioSnapshots, itsSnapshot)
    .where(oneVersion(ownerId, puzzleId, versionId));
  return row === undefined ? null : asVersion(row);
}

export async function openVersion(
  db: Db | DbTx,
  ownerId: string,
  puzzleId: string,
  versionId: string,
): Promise<VersionOpened | null> {
  const [row] = await db
    .select({ ...versionColumns, document: studioSnapshots.document })
    .from(studioVersions)
    .innerJoin(studioSnapshots, itsSnapshot)
    .where(oneVersion(ownerId, puzzleId, versionId));
  return row === undefined
    ? null
    : { ...asVersion(row), document: row.document as StudioDocument };
}

/** The version that already has this name and this content. */
export async function findNamed(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  name: string,
  digest: string,
): Promise<PuzzleVersion | null> {
  const [row] = await tx
    .select(versionColumns)
    .from(studioVersions)
    .innerJoin(studioSnapshots, itsSnapshot)
    .where(
      and(
        ownVersions(ownerId, puzzleId),
        eq(studioVersions.name, name),
        eq(studioSnapshots.digest, digest),
      ),
    )
    .limit(1);
  return row === undefined ? null : asVersion(row);
}

/** A version with a name is a named one. */
export async function setVersionName(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  versionId: string,
  name: string,
): Promise<void> {
  await tx
    .update(studioVersions)
    .set({ kind: "named", name })
    .where(oneVersion(ownerId, puzzleId, versionId));
}

/** Into the trash at an instant, or out of it with null. */
export async function setDeletedAt(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  deletedAt: Date | null,
): Promise<void> {
  await tx
    .update(studioPuzzles)
    .set({ deletedAt })
    .where(own(ownerId, puzzleId));
}

/** How many puzzles the maker has outside the trash. */
export async function countPuzzles(tx: DbTx, ownerId: string): Promise<number> {
  const [row] = await tx
    .select({ held: count() })
    .from(studioPuzzles)
    .where(
      and(eq(studioPuzzles.ownerId, ownerId), isNull(studioPuzzles.deletedAt)),
    );
  return row!.held;
}

/** Where the puzzle stands, without its document. */
export async function readStanding(
  db: Db,
  ownerId: string,
  puzzleId: string,
): Promise<{ revision: number; deletedAt: Date | null } | null> {
  const [row] = await db
    .select({
      revision: studioPuzzles.revision,
      deletedAt: studioPuzzles.deletedAt,
    })
    .from(studioPuzzles)
    .where(own(ownerId, puzzleId));
  return row ?? null;
}

export async function readPuzzle(
  db: Db | DbTx,
  ownerId: string,
  puzzleId: string,
): Promise<PuzzleOpened | null> {
  const [row] = await db
    .select({
      revision: studioPuzzles.revision,
      document: studioPuzzles.document,
      createdAt: studioPuzzles.createdAt,
      updatedAt: studioPuzzles.updatedAt,
    })
    .from(studioPuzzles)
    .where(and(own(ownerId, puzzleId), isNull(studioPuzzles.deletedAt)));
  if (row === undefined) return null;
  return {
    id: puzzleId,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    document: row.document as StudioDocument,
  };
}

/** A page of the maker's puzzles, or of their trash, and where the next one starts. */
export async function listPuzzles(
  db: Db,
  ownerId: string,
  page: { trash: boolean; limit: number; after: Cursor | null },
): Promise<{ puzzles: AccountPuzzle[]; next: Cursor | null }> {
  const { trash, limit, after } = page;
  const order = trash ? studioPuzzles.deletedAt : studioPuzzles.updatedAt;
  const rows = await db
    .select({
      id: studioPuzzles.puzzleId,
      title: studioPuzzles.title,
      rows: studioPuzzles.rows,
      cols: studioPuzzles.cols,
      preset: studioPuzzles.preset,
      progress: studioPuzzles.progress,
      picture: studioPuzzles.picture,
      revision: studioPuzzles.revision,
      // Written out, because the query builder leaves a column's table off here, and inside these
      // `puzzle_id` alone would be the edition's own.
      editions: sql<number>`(select count(*)::int from studio_editions e
        where e.owner_id = studio_puzzles.owner_id and e.puzzle_id = studio_puzzles.puzzle_id)`,
      published: sql<boolean>`coalesce((select e.withdrawn_at is null from studio_editions e
        where e.owner_id = studio_puzzles.owner_id and e.puzzle_id = studio_puzzles.puzzle_id
        order by e.number desc limit 1), false)`,
      createdAt: studioPuzzles.createdAt,
      updatedAt: studioPuzzles.updatedAt,
      deletedAt: studioPuzzles.deletedAt,
    })
    .from(studioPuzzles)
    .where(
      and(
        eq(studioPuzzles.ownerId, ownerId),
        trash
          ? isNotNull(studioPuzzles.deletedAt)
          : isNull(studioPuzzles.deletedAt),
        beforeCursor(order, studioPuzzles.puzzleId, after),
      ),
    )
    .orderBy(desc(order), desc(studioPuzzles.puzzleId))
    .limit(limit + 1);
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  return {
    puzzles: shown.map(({ picture, deletedAt, ...row }) => ({
      ...row,
      preset: row.preset as Preset,
      progress: row.progress as PuzzleProgress,
      picture: Array.from({ length: row.rows }, (_, r) =>
        picture.slice(r * row.cols, (r + 1) * row.cols),
      ),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      ...(deletedAt !== null && { deletedAt: deletedAt.toISOString() }),
    })),
    next:
      rows.length > limit && last !== undefined
        ? { at: (trash ? last.deletedAt : last.updatedAt)!, id: last.id }
        : null,
  };
}

/** One of the maker's publishes or withdrawals at a time, until the transaction ends. */
export async function lockPublishing(tx: DbTx, ownerId: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`studio_publishing:${ownerId}`}, 0))`,
  );
}

const ownEditions = (ownerId: string, puzzleId: string): SQL | undefined =>
  and(
    eq(studioEditions.ownerId, ownerId),
    eq(studioEditions.puzzleId, puzzleId),
  );
const editionColumns = {
  number: studioEditions.number,
  puzzleId: studioEditions.catalogPuzzleId,
  change: studioEditions.change,
  revision: studioEditions.revision,
  publishedAt: studioEditions.publishedAt,
  withdrawnAt: studioEditions.withdrawnAt,
};
const asEdition = (row: {
  number: number;
  puzzleId: string;
  change: string;
  revision: number;
  publishedAt: Date;
  withdrawnAt: Date | null;
}): Edition => ({
  number: row.number,
  puzzleId: row.puzzleId,
  change: row.change as EditionChange,
  revision: row.revision,
  publishedAt: row.publishedAt.toISOString(),
  withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
});

/** A puzzle's editions, latest first, whether or not the puzzle is still there. */
export async function listEditions(
  db: Db | DbTx,
  ownerId: string,
  puzzleId: string,
  most?: number,
): Promise<Edition[]> {
  const query = db
    .select(editionColumns)
    .from(studioEditions)
    .where(ownEditions(ownerId, puzzleId))
    .orderBy(desc(studioEditions.number));
  const rows = await (most === undefined ? query : query.limit(most));
  return rows.map(asEdition);
}

export const latestEdition = async (
  db: Db | DbTx,
  ownerId: string,
  puzzleId: string,
): Promise<Edition | null> =>
  (await listEditions(db, ownerId, puzzleId, 1))[0] ?? null;

export async function readEdition(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  number: number,
): Promise<Edition | null> {
  const [row] = await tx
    .select(editionColumns)
    .from(studioEditions)
    .where(
      and(ownEditions(ownerId, puzzleId), eq(studioEditions.number, number)),
    );
  return row === undefined ? null : asEdition(row);
}

/** The edition the maker's request with this key made, and the Studio puzzle it is of. */
export async function editionByKey(
  tx: DbTx,
  ownerId: string,
  key: string,
): Promise<{ studioPuzzleId: string; edition: Edition } | null> {
  const [row] = await tx
    .select({ studioPuzzleId: studioEditions.puzzleId, ...editionColumns })
    .from(studioEditions)
    .where(
      and(
        eq(studioEditions.ownerId, ownerId),
        eq(studioEditions.idempotencyKey, key),
      ),
    );
  return row === undefined
    ? null
    : { studioPuzzleId: row.studioPuzzleId, edition: asEdition(row) };
}

export async function insertEdition(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  key: string,
  edition: Edition,
): Promise<void> {
  await tx.insert(studioEditions).values({
    ownerId,
    puzzleId,
    number: edition.number,
    catalogPuzzleId: edition.puzzleId,
    change: edition.change,
    revision: edition.revision,
    idempotencyKey: key,
    publishedAt: new Date(edition.publishedAt),
  });
}

export async function setWithdrawnAt(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  number: number,
  at: Date,
): Promise<void> {
  await tx
    .update(studioEditions)
    .set({ withdrawnAt: at })
    .where(
      and(ownEditions(ownerId, puzzleId), eq(studioEditions.number, number)),
    );
}

/** Whether a puzzle in the library is the latest edition, not withdrawn, of any Studio puzzle. */
export async function isLatestOfAny(
  tx: DbTx,
  ownerId: string,
  libraryPuzzleId: string,
): Promise<boolean> {
  const { rows } = await tx.execute(sql`
    select 1 from studio_editions e
     where e.owner_id = ${ownerId} and e.catalog_puzzle_id = ${libraryPuzzleId}
       and e.withdrawn_at is null
       and not exists (
         select 1 from studio_editions later
          where later.owner_id = e.owner_id and later.puzzle_id = e.puzzle_id
            and later.number > e.number)
     limit 1`);
  return rows.length > 0;
}

/** Every puzzle in the library that an edition of the maker's points at. */
export async function publishedPuzzleIds(
  tx: DbTx,
  ownerId: string,
): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ puzzleId: studioEditions.catalogPuzzleId })
    .from(studioEditions)
    .where(eq(studioEditions.ownerId, ownerId));
  return rows.map((row) => row.puzzleId);
}

/** Everything the maker has in the Studio, inside the deletion of their account. */
export async function deleteEverythingOf(
  tx: DbTx,
  ownerId: string,
): Promise<void> {
  await tx.delete(studioEditions).where(eq(studioEditions.ownerId, ownerId));
  // Snapshots and versions go with their puzzle.
  await tx.delete(studioPuzzles).where(eq(studioPuzzles.ownerId, ownerId));
}

/**
 * Delete up to `most` puzzles, whoever made them, that went into the trash at `before` or earlier.
 * How many went. A row another instance is deleting, or its maker is taking out, is passed over.
 */
export async function deleteOldTrash(
  db: Db,
  before: Date,
  most: number,
): Promise<number> {
  const gone = await db.execute(sql`
    delete from ${studioPuzzles} where ${studioPuzzles.puzzleId} = any(array(
      select puzzle_id from ${studioPuzzles}
       where deleted_at <= ${before.toISOString()}::timestamptz
       limit ${most} for update skip locked))`);
  return gone.rowCount ?? 0;
}
