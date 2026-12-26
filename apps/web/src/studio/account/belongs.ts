// Which puzzles a maker sees, and what a puzzle's row on the device says is left to do for it. Pure.
import type {
  ListedPuzzle,
  DevicePuzzle,
  MakerSession,
  PuzzleSummary,
} from "../contracts";

/** A new puzzle goes to the account by itself. */
export const allInAccount = (
  who: MakerSession,
): who is MakerSession & { readonly account: string } =>
  who.account !== null && who.mayStart;

export const isMine = (row: DevicePuzzle, account: string | null): boolean =>
  account !== null && row.account?.owner === account;

/** What the account has to be told about a puzzle that is not open. */
export function workFor(
  row: DevicePuzzle,
  who: MakerSession,
): "save" | "remove" | "restore" | null {
  const { account, deletedAt, revision } = row;
  if (account === undefined || account.gone || !isMine(row, who.account))
    return null;
  if (deletedAt !== undefined) return account.deleted ? null : "remove";
  if (account.deleted) return "restore";
  if (account.saved === revision) return null;
  return account.revision !== null || who.mayStart ? "save" : null;
}

/**
 * Another device deleted this puzzle or brought it back, so the copy here goes the same way: the
 * time it was deleted, or none. Null: no news, or the maker has done something here since that the
 * account has not heard yet, and that comes first.
 */
export function trashNews(
  row: DevicePuzzle,
  kept: readonly ListedPuzzle[],
  deleted: readonly ListedPuzzle[],
): { readonly deletedAt?: number } | null {
  const { account, deletedAt, id, revision } = row;
  if (account === undefined || account.deleted !== (deletedAt !== undefined))
    return null;
  if (account.deleted) return kept.some((p) => p.id === id) ? {} : null;
  const there = deleted.find((p) => p.id === id);
  if (there?.deletedAt === undefined || account.saved !== revision) return null;
  return { deletedAt: there.deletedAt };
}

/** What one maker's list shows: what is here and theirs or nobody's, and what is only there. */
export function listWith(
  here: readonly PuzzleSummary[],
  rows: readonly DevicePuzzle[],
  there: readonly ListedPuzzle[],
  who: MakerSession,
): PuzzleSummary[] {
  const rowOf = new Map(rows.map((row) => [row.id, row]));
  const listed = new Map(there.map((puzzle) => [puzzle.id, puzzle]));
  const plain = (puzzle: ListedPuzzle): PuzzleSummary => {
    const summary = { ...puzzle };
    delete (summary as { revision?: number }).revision;
    return summary;
  };
  const shown = here.flatMap((summary): PuzzleSummary[] => {
    const row = rowOf.get(summary.id);
    if (row === undefined) return [];
    if (row.account !== undefined && !isMine(row, who.account)) return [];
    if (row.account === undefined || row.account.gone)
      return [
        {
          ...summary,
          ...(allInAccount(who) && { canSaveToAccount: true }),
          ...(row.account?.gone && { goneFromAccount: true }),
        },
      ];
    // Another device has saved it since, and nothing here is waiting to be sent.
    const newer = listed.get(row.id);
    return newer !== undefined &&
      row.account.saved === row.revision &&
      newer.revision > (row.account.revision ?? 0)
      ? [plain(newer)]
      : [
          {
            ...summary,
            // Until the account has listed it, what this device last heard.
            ...((newer ?? row.account).published && { published: true }),
          },
        ];
  });
  const latest = (p: PuzzleSummary): number => p.deletedAt ?? p.savedAt;
  return [
    ...shown,
    ...there.filter((puzzle) => !rowOf.has(puzzle.id)).map(plain),
  ].sort((a, b) => latest(b) - latest(a));
}
