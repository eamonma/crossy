// Whose each square of a finished board is. The bloom starts from who wrote in it last, which the store already
// knows; who was first right in it, the attribution everything else is painted by (design/post-game/FIRST-CORRECT.md),
// takes an answer from the server. User ids only, never a letter (INV-6).
import type { Bearer } from "../net/authedFetch";
import { authedFetch } from "../net/authedFetch";
import type { EndgameSource } from "./useEndgameData";

/** Cell index to the person whose square it is. One nobody wrote in has no entry. */
export type Owners = ReadonlyMap<number, string>;

/** What the store says of a square's last writer. */
export interface WriterSource {
  writerOf(cell: number): string | null;
}

export function lastWriters(store: WriterSource, cellCount: number): Owners {
  const owners = new Map<number, string>();
  for (let cell = 0; cell < cellCount; cell += 1) {
    const by = store.writerOf(cell);
    if (by !== null) owners.set(cell, by);
  }
  return owners;
}

const TRIES = 3;
const RETRY_MS = 700;

export interface FetchOwnersOptions {
  /** Set once whoever asked is gone: nothing more is asked after the read it is in. */
  readonly signal?: { readonly aborted: boolean };
  /** Injected, so a test steps through the waits without real time. */
  readonly sleep?: (ms: number) => Promise<void>;
}

/**
 * Who was first right in each square: the `owners` of GET /games/{id}/analysis. Asked again for a moment, since a
 * room hears of its finish a beat before the server has written the game down, and until then the route answers
 * 404. Null where it never answers: what is drawn without it stands, and nobody who has just finished is shown an
 * error.
 */
export async function fetchOwners(
  { apiBase, gameId, bearer }: EndgameSource,
  {
    signal,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  }: FetchOwnersOptions = {},
): Promise<Owners | null> {
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    if (attempt > 0) await sleep(RETRY_MS);
    if (signal?.aborted === true) return null;
    const owners = await askOnce(`${apiBase}/games/${gameId}/analysis`, bearer);
    if (owners !== null) return owners;
  }
  return null;
}

/** Through the authedFetch seam, so a stale token gets its one refresh and replay (INV-11). */
async function askOnce(url: string, bearer: Bearer): Promise<Owners | null> {
  try {
    const res = await authedFetch(bearer, url);
    if (!res.ok) return null;
    const { owners } = (await res.json()) as {
      owners?: Record<string, string>;
    };
    return new Map(
      Object.entries(owners ?? {}).map(([cell, by]) => [Number(cell), by]),
    );
  } catch {
    return null;
  }
}
