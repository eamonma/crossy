// The play intent's mechanics (D22: the extension ingests, the web app plays). After an ingest
// the extension opens `/puzzles?play=<puzzleId>`; the puzzles panel consumes that intent once,
// preselects the named puzzle for room creation, and strips the param so a refresh does not
// re-fire it. Everything here is pure: resolution reads what has come of the library and
// never calls the server, so landing on the URL can never mint a game. The panel's New game opens
// the New game page with the puzzle chosen, and the one POST /games stays behind Start game there.
import type { PuzzleSummary } from "./homeData";
import type { Puzzles } from "../newGame/usePuzzles";

/**
 * What the panel shows for a pending intent. `none` is the plain library (no intent). `pending`
 * defers to the panel's own loading and error words until every page of the library has been read.
 * `found` preselects the puzzle. `unknown` is an id this account does not have (foreign, deleted,
 * or a stale link): a calm inline message, never a blank screen.
 */
export type PlayIntentResolution =
  | { kind: "none" }
  | { kind: "pending" }
  | { kind: "found"; puzzle: PuzzleSummary }
  | { kind: "unknown" };

/** Resolve the intent against what has been read of the library. Pure: no fetch, no navigation, no creation. */
export function resolvePlayIntent(
  intent: string | null,
  { puzzles, rest }: Pick<Puzzles, "puzzles" | "rest">,
): PlayIntentResolution {
  if (intent === null) return { kind: "none" };
  const puzzle = puzzles.find((p) => p.puzzleId === intent);
  if (puzzle !== undefined) return { kind: "found", puzzle };
  return { kind: rest === "done" ? "unknown" : "pending" };
}

/**
 * The search string with the consumed `play` param removed (every other param kept), or null
 * when there is nothing to strip. The panel replaceStates the result once on mount, so the
 * intent lives in component state from then on and a refresh or a shared address does not
 * reopen the flow. Null on a clean URL keeps the consumption idempotent (StrictMode double
 * effects, plain library visits).
 */
export function strippedPlaySearch(search: string): string | null {
  const params = new URLSearchParams(search);
  if (params.get("play") === null) return null;
  params.delete("play");
  const rest = params.toString();
  return rest === "" ? "" : `?${rest}`;
}
