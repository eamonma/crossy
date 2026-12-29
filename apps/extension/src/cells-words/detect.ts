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

/** The puzzle request that started last, or null when the document made none. */
export function latestPuzzleRequest(
  entries: readonly RequestEntry[],
): RequestEntry | null {
  let latest: RequestEntry | null = null;
  for (const entry of entries) {
    if (!isPuzzleRequest(entry.name)) continue;
    if (latest === null || entry.startTime >= latest.startTime) {
      latest = { name: entry.name, startTime: entry.startTime };
    }
  }
  return latest;
}
