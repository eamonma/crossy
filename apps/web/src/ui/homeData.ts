// Data and formatting for the signed-in home (GET /games, GET /puzzles, POST /games). These
// endpoints are additive and cursor-paginated (limit/before); the home reads the newest page of rooms,
// and as many more as somebody asks for.
// Kept apart from the view so the pure formatters (relative time, the untitled room name,
// feature labels) stay trivially testable and the fetch shapes live in one place.
//
// The home shows one "Your games" list, newest first. It reports completion (completedAt) but no
// full lifecycle status enum: the API reads the session-owned completed_at under a read grant
// (see apps/api games/routes.ts), and "done" is the one lifecycle fact the sidebar needs. Each
// row also carries the puzzle's `mask`, its black-square silhouette (PROTOCOL section 12), the
// face the home renders per room and per upload.
import type { Mask } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { noteEnding } from "../domain/ending";
import type { Bearer } from "../net/authedFetch";
import { authedFetch } from "../net/authedFetch";

/** The caller's role in a game (PROTOCOL roles). */
export type Role = "host" | "solver" | "spectator";

/**
 * One member on a GET /games row (PROTOCOL section 12): display identity only. `name` is the
 * resolved display name the live roster shows, never null on the wire (a nameless mirror reads
 * "Someone" server-side, the same section 4 fallback). `avatarUrl` is the same opaque
 * nullable field the participant carries (PROTOCOL section 4): render the image when present,
 * fall back to the initial when null. `role` is the member's seat, so the standing solvers-only
 * display filters apply; a guest seats spectator and there is no guest flag on the wire.
 */
export interface GameMember {
  userId: string;
  name: string;
  avatarUrl: string | null;
  role: Role;
}

/**
 * One row of GET /games. The list arrives most-recently-active first within the page; completedAt
 * marks a finished game, lastActivityAt is the newest board event (null when no one has played).
 */
export interface GameSummary {
  gameId: string;
  name: string | null;
  role: Role;
  createdAt: string;
  createdBy: string;
  memberCount: number;
  /**
   * The full membership as display identity, join-ordered (first joiner first; PROTOCOL section
   * 12), so the home can render identity-true avatar stacks without a second fetch. Additive
   * (section 14): an older server omits it, so read through membersOf(), which folds absent to
   * empty rather than leaking undefined into a render.
   */
  members?: GameMember[];
  /**
   * The game's invite code, under exactly the game view's member-only rule (PROTOCOL section
   * 12): the list is member-scoped, so every row's reader is a member and the code travels no
   * wider than GET /games/{id} already sends it. Additive (section 14): an older server omits
   * it, which reads as none.
   */
  inviteCode?: string;
  /**
   * When the game completed (ISO), or null while ongoing (also null for an abandoned game, which
   * never completed). Read from the session-owned game_state, never a solution (INV-6-safe).
   */
  completedAt: string | null;
  /**
   * When a host ended the game (ISO), or null unless it was abandoned. The twin terminal timestamp
   * to completedAt and mutually exclusive with it (a terminal game is completed or ended, never
   * both): a non-null value shelves the room as ended rather than leaving it in the live shelf.
   * Read from the session-owned game_state, a bare timestamp, never a solution (INV-6-safe).
   */
  abandonedAt: string | null;
  /**
   * The game's last activity: the newest board event's timestamp (ISO), or null when no one has
   * played yet. `MAX(cell_events.at)` read server-side under a SELECT-only grant, never a cell
   * value or a solution (INV-6-safe). The list is ordered by this field, most recent first.
   */
  lastActivityAt: string | null;
  /** The crew this room is of, for someone in that crew (PROTOCOL.md section 12d). Absent from an
   * older server. */
  crew?: { crewId: string; name: string | null } | null;
  /** `title` is the puzzle's display title (never solution content), null when it has none. */
  puzzle: {
    puzzleId: string;
    rows: number;
    cols: number;
    title: string | null;
    /** The black-square silhouette, row strings of `#`/`.`, pattern only (PROTOCOL section 12). */
    mask: Mask;
  };
}

/** True when a game has finished (a non-null completion timestamp); the sidebar marks these. */
export function isCompleted(g: GameSummary): boolean {
  return g.completedAt !== null;
}

/**
 * True when a host ended the game (a non-null abandonment timestamp). Terminal like a solved game
 * but distinct from it: an ended room gathers into its own trailing shelf, never the live shelf and
 * never the "Solved" one. Mutually exclusive with isCompleted (a terminal game is one or the other).
 */
export function isAbandoned(g: GameSummary): boolean {
  return g.abandonedAt !== null;
}

/** The room's state as the code the catalog's selects take (rooms.card.label, rooms.sidebar.row):
 * solved, ended, or live for any other. The two terminal states are mutually exclusive. */
export function roomState(g: GameSummary): "solved" | "ended" | "live" {
  if (isCompleted(g)) return "solved";
  if (isAbandoned(g)) return "ended";
  return "live";
}

/**
 * A row's member stack, absent-tolerant (PROTOCOL section 14): an older server omits `members`,
 * which reads as empty. Every consumer goes through here so the fallback lives once.
 */
export function membersOf(g: GameSummary): GameMember[] {
  return g.members ?? [];
}

/**
 * The timestamp a game row is "about": its last activity when someone has played, else its
 * creation time. This is the time the row shows ("active X ago" vs "started X ago") and the key it
 * sorts on, so a played game reads by when it was last touched and an unplayed one by when it was
 * made.
 */
export function lastTouched(g: GameSummary): string {
  return g.lastActivityAt ?? g.createdAt;
}

/**
 * Order rooms by when they were last touched, most recent first, matching the server's within-page
 * order (PROTOCOL section 12). The sort key is COALESCE(lastActivityAt, createdAt), the same key
 * lastTouched() already returns for display: creating a room is its first activity, so a freshly
 * created unplayed game sorts by its createdAt (at the top of a fresh page), not below every played
 * game. Ties on the coalesced key fall back to createdAt, then gameId, so the order is total and
 * stable. The server already sends the page in this order; sorting again on the client keeps
 * rendering correct even if pages are ever merged, and it never fights the server since the rule is
 * the same. Pure and non-mutating (returns a new array).
 */
export function sortByActivity(games: readonly GameSummary[]): GameSummary[] {
  return [...games].sort((a, b) => {
    // COALESCE(lastActivityAt, createdAt), the same key lastTouched() reads for display.
    const keyDelta = Date.parse(lastTouched(b)) - Date.parse(lastTouched(a));
    if (keyDelta !== 0) return keyDelta; // more recently touched first
    const createdDelta = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (createdDelta !== 0) return createdDelta;
    return a.gameId < b.gameId ? 1 : a.gameId > b.gameId ? -1 : 0;
  });
}

/**
 * Split rooms into the three shelves the home and the sidebar render (Home.tsx GamesList, AppShell
 * RecentGames): live rooms lead, then solved rooms, then host-ended rooms, each gathered trailing.
 * A game is classified by its terminal timestamps, which are mutually exclusive (PROTOCOL §12):
 * completedAt puts it in `solved`, abandonedAt in `ended`, neither in `live`. The partition
 * PRESERVES the input order within each group and never re-sorts, so a caller's activity order
 * carries through. When a group is empty the caller draws no header for it, so an all-live shelf
 * carries no trailing sections. The iOS twin is RoomCardModel.shelved. Pure and non-mutating.
 */
export function partitionRooms(games: readonly GameSummary[]): {
  live: GameSummary[];
  solved: GameSummary[];
  ended: GameSummary[];
} {
  const live: GameSummary[] = [];
  const solved: GameSummary[] = [];
  const ended: GameSummary[] = [];
  for (const g of games) {
    if (isCompleted(g)) solved.push(g);
    else if (isAbandoned(g)) ended.push(g);
    else live.push(g);
  }
  return { live, solved, ended };
}

export function sidebarShelves(games: readonly GameSummary[], now: Date) {
  const shelves = homeShelves(games, now, 3);
  const latest = shelves.recent[0]?.completedAt;
  const reveal =
    latest && now.getTime() - Date.parse(latest) < 86400000 ? latest : null;
  return { ...shelves, reveal };
}

/** Reserve the default disclosures and any rows revealed by a fresh solve. */
export function recentsRestingRows(
  games: readonly GameSummary[],
  now = new Date(),
): number {
  const { live, recent, archive, ended, reveal } = sidebarShelves(games, now);
  const headers = [recent, archive, ended].filter(
    (group) => group.length,
  ).length;
  return live.length + headers + (reveal ? recent.length : 0);
}

/** Detected puzzle features, the flags GET /puzzles returns (no solution content). */
export interface PuzzleFeatures {
  rebus?: boolean;
  circles?: boolean;
  shadedCircles?: boolean;
}

/** One row of GET /puzzles: the caller's own uploads. `title`/`author` are the display
 * metadata ingestion parses (null when the document carried none), never solution content. */
export interface PuzzleSummary {
  puzzleId: string;
  createdAt: string;
  rows: number;
  cols: number;
  features: PuzzleFeatures | null;
  title: string | null;
  author: string | null;
  /** The black-square silhouette, row strings of `#`/`.`, pattern only (PROTOCOL section 12). */
  mask: Mask;
}

// The REST bearer and the authenticated-fetch seam live in the transport layer
// (net/authedFetch): the bearer resolves the token per call (never a string frozen at
// mount, which outlives its own expiry and rides a dead bearer into a 401), and the seam
// recovers from a 401 with one refresh-and-retry. Re-exported here so the WebSocket path
// and other callers keep importing the TokenSource shape from one place.
export type { Bearer, TokenSource } from "../net/authedFetch";

/** How many rooms one read answers with (PROTOCOL.md section 12, the default `limit`). */
export const ROOMS_PAGE = 50;

/** The caller's newest rooms. `asked` is how many were wanted, and `more` whether there are older ones. */
export interface Rooms {
  readonly games: GameSummary[];
  readonly asked: number;
  readonly more: boolean;
}

/** Read the newest `asked` rooms, a page at a time. The server says where the next page starts: rooms are
 * paged by when they were made and shown by when they were played. */
export async function fetchGames(
  apiBase: string,
  bearer: Bearer,
  asked: number = ROOMS_PAGE,
): Promise<Rooms> {
  const games: GameSummary[] = [];
  let before: string | null = null;
  do {
    const from: string =
      before === null ? "" : `?before=${encodeURIComponent(before)}`;
    const res = await authedFetch(bearer, `${apiBase}/games${from}`);
    if (!res.ok) throw new Error(`GET /games ${res.status}`);
    const body = (await res.json()) as {
      games?: GameSummary[];
      nextBefore?: string | null;
    };
    for (const game of body.games ?? []) noteEnding(game.gameId, game);
    games.push(...(body.games ?? []));
    before = body.nextBefore ?? null;
  } while (before !== null && games.length < asked);
  return { games, asked, more: before !== null };
}

export async function fetchPuzzles(
  apiBase: string,
  bearer: Bearer,
): Promise<PuzzleSummary[]> {
  const res = await authedFetch(bearer, `${apiBase}/puzzles`);
  if (!res.ok) throw new Error(`GET /puzzles ${res.status}`);
  const body = (await res.json()) as { puzzles?: PuzzleSummary[] };
  return body.puzzles ?? [];
}

/**
 * Delete the caller's own account (DELETE /account, DESIGN.md §8): the API tombstones the mirror
 * row (display name and avatar scrubbed, the opaque id kept so past contributions replay), hands
 * off or ends every hosted game, and removes the vendor identity. Never throws: the outcome is
 * typed so the caller shows the matching inline line rather than a silent failure. "unauthorized"
 * covers a signed-out bearer and a 401 that survived authedFetch's one refresh (INV-11: the
 * session is never torn down from here); "network" is a transport failure; anything else is
 * "unknown". A failure can follow a partial deletion (the tombstone commits first), which a retry
 * completes, so the caller never claims nothing changed.
 */
export type DeleteAccountResult =
  { ok: true } | { ok: false; reason: "unauthorized" | "network" | "unknown" };

export async function deleteAccount(
  apiBase: string,
  bearer: Bearer,
): Promise<DeleteAccountResult> {
  if ((await bearer.getToken()) === null)
    return { ok: false, reason: "unauthorized" };
  let res: Response;
  try {
    res = await authedFetch(bearer, `${apiBase}/account`, {
      method: "DELETE",
    });
  } catch {
    return { ok: false, reason: "network" };
  }
  if (res.ok) return { ok: true };
  if (res.status === 401) return { ok: false, reason: "unauthorized" };
  return { ok: false, reason: "unknown" };
}

/** The board geometry as the system writes it, cols by rows (common.geometry). */
export function geometry(cols: number, rows: number): string {
  return Copy.common.geometry({ cols, rows });
}

/**
 * A game's display name: the host's room name first, then the puzzle's own title (the API
 * returns it since the title/author persistence landed), then the geometry fallback
 * (common.untitledRoom) so a row is never blank and never reads as a machine id.
 */
export function gameTitle(g: GameSummary): string {
  const named = g.name?.trim();
  if (named !== undefined && named !== "") return named;
  const puzzleName = g.puzzle.title?.trim();
  if (puzzleName !== undefined && puzzleName !== "") return puzzleName;
  return Copy.common.untitledRoom({ cols: g.puzzle.cols, rows: g.puzzle.rows });
}

/** A puzzle row's display name: its parsed title, or puzzles.untitled (on web a quiet word, since
 * geometry and upload date already have their own columns). */
export function puzzleTitle(p: PuzzleSummary): string {
  const named = p.title?.trim();
  return named !== undefined && named !== ""
    ? named
    : Copy.puzzles.untitled({ cols: p.cols, rows: p.rows });
}

/** Feature chips for a puzzle row, in a fixed order; empty when the puzzle has none. */
export function featureLabels(features: PuzzleFeatures | null): string[] {
  if (features === null) return [];
  const labels: string[] = [];
  if (features.rebus) labels.push(Copy.puzzles.feature.rebus);
  if (features.circles) labels.push(Copy.puzzles.feature.circles);
  if (features.shadedCircles) labels.push(Copy.puzzles.feature.shaded);
  return labels;
}

/**
 * A quiet relative time, calm and unabbreviated (common.time.ago: "2 days ago", "just now"). One
 * largest unit, rounded, no compound phrases. Future timestamps clamp to just now (a clock skew
 * should never read as "in 3 hours" on a list of past events). Every reachable count is at least
 * 1, so the catalog's plural picks its one form exactly where a count of 1 used to.
 */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const ago = Copy.common.time.ago;
  const seconds = Math.round((now.getTime() - then) / 1000);
  if (seconds < 45) return ago.justNow;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return ago.minutes({ minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return ago.hours({ hours });
  const days = Math.round(hours / 24);
  if (days < 7) return ago.days({ days });
  const weeks = Math.round(days / 7);
  if (weeks < 5) return ago.weeks({ weeks });
  const months = Math.round(days / 30);
  if (months < 12) return ago.months({ months });
  return ago.years({ years: Math.round(days / 365) });
}

/**
 * The sidebar's compact relative time (rooms.sidebar.age: "now", "5m", "3h", "2d", "4w", "7mo",
 * "2y"): one largest unit, floored, mono numerals, narrow enough that a recent-room row keeps its
 * whole name. Same clamp rule as relativeTime: a future timestamp reads now, never a negative.
 */
export function compactTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const age = Copy.rooms.sidebar.age;
  const seconds = Math.round((now.getTime() - then) / 1000);
  if (seconds < 60) return age.now;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return age.minutes({ minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return age.hours({ hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return age.days({ days });
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return age.weeks({ weeks });
  const months = Math.floor(days / 30);
  if (months < 12) return age.months({ months });
  return age.years({ years: Math.floor(days / 365) });
}

/** Keep every finish reachable, including recent solves beyond the visible card limit. */
export function homeShelves(
  games: readonly GameSummary[],
  now: Date,
  limit: number,
) {
  const { live, solved, ended } = partitionRooms(sortByActivity(games));
  const completed = (game: GameSummary) =>
    Date.parse(game.completedAt ?? "") || 0;
  solved.sort((a, b) => completed(b) - completed(a));
  const cutoff = now.getTime() - 7 * 86400000;
  const recent = solved.slice(0, limit).filter((g) => completed(g) >= cutoff);
  return { live, recent, archive: solved.slice(recent.length), ended };
}

/** A live room you are alone in is still waiting for its people, whether or not you have started it. */
export function canCopyInvite(game: GameSummary) {
  return (
    roomState(game) === "live" && game.memberCount === 1 && !!game.inviteCode
  );
}
