// Finding the cells-words puzzle request the page already made.
//
// The document is not in the DOM: the page fetches it from another domain, one URL per date.
// D21 lets the extension repeat that request only because this document made it first, so the
// URL is never built here, from a date or from anything else. It is read from the document's
// own resource timing entries, and no matching entry means no request.
//
// The game runs in a frame on the page's own host, under a path outside the page's
// (/games-static/, seen live 2026-12-28), so the manifest matches both. The script runs in
// every matching frame and trusts only what its own document requested.

const PUZZLE_HOST = "games-service-prod.site.aws.wapo.pub";
const PUZZLE_PATH = /^\/crossword\/levels\/daily\/\d{4}\/\d{2}\/\d{2}$/;

/** The game's own document: normally a frame, but it can be opened as a page. */
export const GAME_PATH = "/games-static/games-crossword/";

/** True for a page the cells-words script runs in (manifest matches). */
export function isGamesPage(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.origin === "https://www.washingtonpost.com" &&
    (parsed.pathname.startsWith("/games/") ||
      parsed.pathname.startsWith(GAME_PATH))
  );
}

/** The two fields of a PerformanceResourceTiming read here. */
export interface RequestEntry {
  readonly name: string;
  readonly startTime: number;
}

/** True when `url` is the page's dated puzzle request: https, that exact host, that path. */
export function isPuzzleRequest(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  // `host` carries a non-default port, so another port does not match.
  if (parsed.host !== PUZZLE_HOST) return false;
  if (parsed.username !== "" || parsed.password !== "") return false;
  return PUZZLE_PATH.test(parsed.pathname);
}

/** One repeat the extension sent, on the document's clock. */
export interface RepeatWindow {
  readonly name: string;
  /** When the page's own request started, the one repeated. A coarse clock can tie it with
   *  `from`, and it is never excused. */
  readonly page: number;
  /** The repeat started between these two. */
  readonly from: number;
  readonly until: number;
}

/**
 * The puzzle request that started last, or null when the document made none. The extension's
 * own repeats land in the same timing. Counted, a repeat of one date could outrank the page's
 * request for the next, so each excuses the first entry for its address that started in its
 * window, and only that one: the page may come back to the date.
 */
export function latestPuzzleRequest(
  entries: readonly RequestEntry[],
  repeats: readonly RepeatWindow[] = [],
): RequestEntry | null {
  const ours = new Set<RequestEntry>();
  for (const { name, page, from, until } of repeats) {
    let first: RequestEntry | null = null;
    for (const entry of entries) {
      if (entry.name !== name || ours.has(entry)) continue;
      if (entry.startTime <= page) continue;
      if (entry.startTime < from || entry.startTime > until) continue;
      if (first === null || entry.startTime < first.startTime) first = entry;
    }
    if (first !== null) ours.add(first);
  }
  let latest: RequestEntry | null = null;
  for (const entry of entries) {
    if (ours.has(entry) || !isPuzzleRequest(entry.name)) continue;
    if (latest === null || entry.startTime >= latest.startTime) {
      latest = { name: entry.name, startTime: entry.startTime };
    }
  }
  return latest;
}
