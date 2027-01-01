// Every puzzle the reader has, read a page at a time, and for New game what has become of each and the
// order somebody would want them in. GET /puzzles sends 50, or up to 100 when asked, and pages by `createdAt`
// (PROTOCOL.md section 12), so a long library is read to its end here.
import { Copy } from "@crossy/copy/web";
import { puzzleName } from "../crews/words";
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";
import { geometry, relativeTime } from "../ui/homeData";
import type { GameSummary, PuzzleSummary } from "../ui/homeData";

/** The most either list sends at once. */
export const PAGE = 100;

async function onePage<T>(
  apiBase: string,
  bearer: Bearer,
  path: "puzzles" | "games",
  before: string | null,
): Promise<T> {
  const cursor = before === null ? "" : `&before=${encodeURIComponent(before)}`;
  const answer = await authedFetch(
    bearer,
    `${apiBase}/${path}?limit=${PAGE}${cursor}`,
  );
  if (!answer.ok) throw new Error(`GET /${path} ${answer.status}`);
  return (await answer.json()) as T;
}

/** The newest puzzles, up to a page of them. */
export const newestPuzzles = async (
  apiBase: string,
  bearer: Bearer,
  before: string | null = null,
): Promise<PuzzleSummary[]> =>
  (
    await onePage<{ puzzles?: PuzzleSummary[] }>(
      apiBase,
      bearer,
      "puzzles",
      before,
    )
  ).puzzles ?? [];

/** Every puzzle, newest first, a page at a time. `onPage` answers whether to go on. */
export async function eachPuzzlePage(
  apiBase: string,
  bearer: Bearer,
  onPage: (page: readonly PuzzleSummary[]) => boolean,
  before: string | null = null,
): Promise<void> {
  for (let from = before; ;) {
    const page = await newestPuzzles(apiBase, bearer, from);
    if (!onPage(page) || page.length < PAGE) return;
    from = page.at(-1)!.createdAt;
  }
}

/** Every room the reader has been in, by the cursor the server gives for the next page. */
export async function everyGame(
  apiBase: string,
  bearer: Bearer,
): Promise<GameSummary[]> {
  const all: GameSummary[] = [];
  for (let from: string | null = null; ;) {
    const page: { games?: GameSummary[]; nextBefore?: string | null } =
      await onePage(apiBase, bearer, "games", from);
    all.push(...(page.games ?? []));
    from = page.nextBefore ?? null;
    if (from === null) return all;
  }
}

/** Nobody has started a game with the puzzle, somebody is solving it, or it is solved. */
export type Played = "not" | "live" | "solved";

export interface Item {
  readonly puzzle: PuzzleSummary;
  readonly title: string;
  readonly played: Played;
  /** "In progress", "Solved 2 days ago", or nothing. */
  readonly note: string | null;
}

const RANK: Record<Played, number> = { not: 0, live: 1, solved: 2 };

/** Not started first, then in progress, then solved; within each, as the server sends them. */
export function inOrder(
  puzzles: readonly PuzzleSummary[],
  games: readonly GameSummary[],
): Item[] {
  const live = new Set<string>();
  const solved = new Map<string, string>();
  for (const { puzzle, completedAt, abandonedAt } of games)
    if (completedAt !== null) {
      const last = solved.get(puzzle.puzzleId);
      if (last === undefined || last < completedAt)
        solved.set(puzzle.puzzleId, completedAt);
    } else if (abandonedAt === null) live.add(puzzle.puzzleId);
  return puzzles
    .map((puzzle): Item => {
      const at = solved.get(puzzle.puzzleId);
      const played = live.has(puzzle.puzzleId)
        ? "live"
        : at !== undefined
          ? "solved"
          : "not";
      return {
        puzzle,
        title: puzzleName(puzzle),
        played,
        note:
          played === "live"
            ? Copy.create.played.live
            : played === "solved"
              ? Copy.create.played.solvedAgo({ ago: relativeTime(at!) })
              : null,
      };
    })
    .sort((a, b) => RANK[a.played] - RANK[b.played]);
}

export const sizeOf = (puzzle: PuzzleSummary): string =>
  geometry(puzzle.cols, puzzle.rows);

/** Size and author. A puzzle with no title is called by its size, which is then not said twice. */
export function factsOf(puzzle: PuzzleSummary): string {
  const author = puzzle.author?.trim() ?? "";
  const named = (puzzle.title?.trim() ?? "") !== "";
  return [
    ...(named || author === "" ? [sizeOf(puzzle)] : []),
    ...(author === "" ? [] : [author]),
  ].join(" · ");
}

/** As somebody types it: no accents, no apostrophes, no capitals. */
const plain = (words: string): string =>
  words.normalize("NFD").replace(/[̀-ͯ'’]/g, "").toLowerCase();

/** The puzzles whose title, author or size has these words in it. */
export function matching(items: readonly Item[], words: string): Item[] {
  const asked = plain(words.trim());
  if (asked === "") return [...items];
  return items.filter(({ title, puzzle: { author, cols, rows } }) =>
    [
      title,
      author ?? "",
      ...["x", " x ", " × ", " by "].map((by) => `${cols}${by}${rows}`),
    ].some((said) => plain(said).includes(asked)),
  );
}
