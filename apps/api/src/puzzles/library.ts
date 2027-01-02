// A maker's library: the `puzzles` table, which this module alone writes (INV-7). An upload and an
// edition from the Studio (PROTOCOL.md sections 12 and 12c) come in by one door, with one set of
// domain checks and one digest, so the same content is one row however it arrived.
//
// A row can be retired: out of `GET /puzzles`, and no new game starts on it. Only a row that came
// from the Studio ever is. `source.kind` says which it is, and an upload of the same content makes a
// Studio row the maker's upload from then on.
//
// A puzzle Slop made (PROTOCOL.md section 12e) is a source of its own. `made_by` says so, and neither
// that label nor its byline is changed by an upload or a publish that finds the row.
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { schema } from "@crossy/db";
import type { ServerPuzzle } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { puzzleDigest } from "./digest";
import { checkDimensions, checkSolutionGrid } from "./ingest";
import type { IngestErrorCode, PuzzleFeatures } from "./ingest";
import { NOTHING_PRINTED } from "./printed";
import type { Printed } from "./printed";

const { puzzles } = schema;

/** A puzzle ready to be solved, and how the library shows it. */
export interface LibraryPuzzle {
  readonly puzzle: ServerPuzzle;
  readonly features: PuzzleFeatures;
  /** Display metadata, kept in columns of its own and never in `data`. */
  readonly title: string | null;
  readonly author: string | null;
  /** What it was printed with. One made here was not printed anywhere, and has none. */
  readonly printed?: Printed;
}

export type LibrarySource =
  | { readonly kind: "upload"; readonly format: string }
  | { readonly kind: "studio" }
  | { readonly kind: "slop" };

/** The author of a puzzle Slop made, before whoever it was made for. */
export const SLOP_AUTHOR = "Slop";

export type LibraryResult =
  | { readonly ok: true; readonly puzzleId: string; readonly added: boolean }
  | {
      readonly ok: false;
      readonly code: IngestErrorCode;
      readonly message: string;
    };

const own = (ownerId: string, puzzleId: string): SQL | undefined =>
  and(eq(puzzles.puzzleId, puzzleId), eq(puzzles.createdBy, ownerId));
const fromTheStudio = sql`${puzzles.source} ->> 'kind' = 'studio'`;
const asPrinted = ({ date, number, publisher, editor }: Printed) => ({
  printedOn: date,
  printedNumber: number,
  publisher,
  editor,
});

/**
 * Put a puzzle in an account's library, or find the row that holds the same content
 * (DESIGN.md D23), and have it there to play either way. The digest is a solution oracle and is
 * never returned (INV-6).
 *
 * `ON CONFLICT (created_by, content_digest) DO NOTHING` makes this idempotent and atomic when two
 * requests race: the one that loses inserts no row and finds the winner's. `where` is the partial
 * unique index's predicate (migration 0010).
 */
export async function addToLibrary(
  db: Db | DbTx,
  ownerId: string,
  { puzzle, features, title, author, printed = NOTHING_PRINTED }: LibraryPuzzle,
  source: LibrarySource,
): Promise<LibraryResult> {
  const refused =
    checkDimensions(puzzle.rows, puzzle.cols) ??
    checkSolutionGrid(puzzle.solution);
  if (refused !== null && !refused.ok) return refused;

  const contentDigest = puzzleDigest(puzzle);
  const [inserted] = await db
    .insert(puzzles)
    .values({
      data: puzzle,
      features,
      source,
      createdBy: ownerId,
      title,
      author,
      contentDigest,
      ...asPrinted(printed),
      ...(source.kind === "slop" && { madeBy: "slop" }),
    })
    .onConflictDoNothing({
      target: [puzzles.createdBy, puzzles.contentDigest],
      where: sql`content_digest IS NOT NULL`,
    })
    .returning({ puzzleId: puzzles.puzzleId });
  if (inserted !== undefined)
    return { ok: true, puzzleId: inserted.puzzleId, added: true };

  // Read the id and never `data`. The row is the caller's own, so finding it tells them nothing
  // about another account.
  const [existing] = await db
    .select({ puzzleId: puzzles.puzzleId })
    .from(puzzles)
    .where(
      and(
        eq(puzzles.createdBy, ownerId),
        eq(puzzles.contentDigest, contentDigest),
      ),
    )
    .limit(1);
  const { puzzleId } = existing!;
  if (source.kind === "upload") {
    // An upload found again is left as it is, but it was added now: somebody who has just added a puzzle
    // looks for it at the top of the list.
    await db
      .update(puzzles)
      .set({ createdAt: sql`now()` })
      .where(own(ownerId, puzzleId));
    // A Studio row becomes the maker's upload.
    await db
      .update(puzzles)
      .set({ source, retiredAt: null })
      .where(and(own(ownerId, puzzleId), fromTheStudio));
    // But for what it was printed with, when nothing of that is there. The row is this account's alone, so
    // no copy writes on another's. All four are one document's or none are, so a reprint's date is never
    // put beside the first one's editor. A puzzle Slop made was not printed, whatever a file says.
    if (Object.values(printed).some((value) => value !== null))
      await db
        .update(puzzles)
        .set(asPrinted(printed))
        .where(
          and(
            own(ownerId, puzzleId),
            isNull(puzzles.madeBy),
            isNull(puzzles.printedOn),
            isNull(puzzles.printedNumber),
            isNull(puzzles.publisher),
            isNull(puzzles.editor),
          ),
        );
    // The same for what is in `data` and not in the digest, each set taken whole or not at all: the maker's
    // note and the copyright line are one document's, and so are the other ways its squares are right
    // (PROTOCOL.md section 10), the pictures on its board and what it ends with (section 12). A game has a copy of its own, and is not changed.
    const { note, copyright, either, art, ending } = puzzle;
    for (const found of [{ note, copyright }, { either }, { art }, { ending }])
      if (Object.values(found).some((value) => value !== undefined))
        await db
          .update(puzzles)
          .set({
            data: sql`${puzzles.data} || ${JSON.stringify(found)}::jsonb`,
          })
          .where(
            and(
              own(ownerId, puzzleId),
              isNull(puzzles.madeBy),
              ...Object.keys(found).map(
                (field) => sql`not jsonb_exists(${puzzles.data}, ${field})`,
              ),
            ),
          );
  } else if (source.kind === "slop")
    // Slop made what they have already. It is theirs as it is, and there to be played.
    await db
      .update(puzzles)
      .set({ retiredAt: null })
      .where(own(ownerId, puzzleId));
  // An edition brings what the digest leaves out up to date: the title, the lines printed with the puzzle, the
  // styling of clues and the look.
  // The byline of a puzzle Slop made is not the maker's to change.
  else
    await db
      .update(puzzles)
      .set({
        data: puzzle,
        features,
        title,
        author: sql`case when ${puzzles.madeBy} is null then ${author} else ${puzzles.author} end`,
        retiredAt: null,
      })
      .where(own(ownerId, puzzleId));
  return { ok: true, puzzleId, added: false };
}

/** Take a puzzle out of the library, unless the maker uploaded it. Games in play go on. */
export async function retireFromLibrary(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  now: Date,
): Promise<void> {
  await tx
    .update(puzzles)
    .set({ retiredAt: now })
    .where(
      and(own(ownerId, puzzleId), fromTheStudio, isNull(puzzles.retiredAt)),
    );
}

/** Whether two of the account's puzzles differ in their words alone, whatever each wears. Compared in the database, so
 * neither solution is read out. */
export async function sameButForClues(
  tx: DbTx,
  ownerId: string,
  puzzleId: string,
  otherId: string,
): Promise<boolean> {
  const { rows } = await tx.execute<{ grids: number }>(sql`
    select count(distinct data - array['clues', 'note', 'copyright', 'art', 'ending'])::int as grids from puzzles
     where created_by = ${ownerId} and puzzle_id in (${puzzleId}, ${otherId})`);
  return rows[0]!.grids === 1;
}

/** Take whoever they were made for off every puzzle Slop made for an account. */
export async function forgetAsker(tx: DbTx, ownerId: string): Promise<void> {
  await tx
    .update(puzzles)
    .set({ author: SLOP_AUTHOR })
    .where(and(eq(puzzles.createdBy, ownerId), eq(puzzles.madeBy, "slop")));
}

/** Take the byline off some of the account's puzzles, but for one that says Slop made it. */
export async function clearBylines(
  tx: DbTx,
  ownerId: string,
  puzzleIds: readonly string[],
): Promise<void> {
  if (puzzleIds.length === 0) return;
  await tx
    .update(puzzles)
    .set({ author: null })
    .where(
      and(
        eq(puzzles.createdBy, ownerId),
        inArray(puzzles.puzzleId, [...puzzleIds]),
        isNull(puzzles.madeBy),
      ),
    );
}
