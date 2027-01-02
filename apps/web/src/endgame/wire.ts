// The endgame's reads (design/post-game/ENDGAME.md section 7; PROTOCOL.md section 12):
// GET /games/{id}/keystrokes, the play log with every letter anyone typed, and
// GET /games/{id}/picks, the few moments worth a sentence, letter-free; and the owners
// out of GET /games/{id}/analysis, where there is no log to take them from. The server decides what
// is told; this module only asks, checks the shape of the answer and names the state that
// follows (section 3). The response types are declared here because the web app may not import
// @crossy/endgame (the `endgame-only-in-api` boundary): a device that imports the picker has
// left the contract.
//
// INV-6: every `value` below was typed by a member and broadcast when it was typed; no field is
// read from a solution. The keystrokes are served only to people who were members when the game
// completed, so a 403 there is an ordinary answer (a later joiner), never an error.
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";
import type { Owners } from "./owners";
import { readTitles } from "./titles/reader";
import type { WireTitle } from "./titles/reader";
import { readPersonalities } from "./personalities/reader";
import type { WirePersonality } from "./personalities/reader";

export interface ClueRef {
  readonly number: number;
  readonly direction: "across" | "down";
}

/** One keystroke: a letter (or rebus string) written to a square, or an erasure. Its index in
 * `events` is its identity. */
export interface Keystroke {
  readonly cell: number;
  readonly userId: string;
  /** What was typed; null for an erasure. */
  readonly value: string | null;
  /** The solve clock: active seconds from the first keystroke. Non-decreasing along the log. */
  readonly atSeconds: number;
  readonly correct: boolean;
  /** The square's first correct entry. Its `userId` owns the square. */
  readonly first: boolean;
}

/** The keystroke that finished one or two words, and the words. Sent, never derived. */
export interface FinishedRow {
  readonly event: number;
  readonly clues: readonly ClueRef[];
}

/**
 * One recorded reaction on the replay's clock (PROTOCOL.md section 12; DESIGN.md D34). It plays
 * after keystroke `afterEvent` (-1: before the first) when the clock reaches `atSeconds`; after
 * the last keystroke it is the curtain call. `count` is the stickers it stands for, at least 1.
 */
export interface WireReaction {
  readonly afterEvent: number;
  readonly atSeconds: number;
  readonly userId: string;
  readonly emoji: string;
  readonly cell: number;
  readonly count: number;
}

export interface KeystrokesResponse {
  /** The solve length: the last keystroke's time. */
  readonly durationSeconds: number;
  readonly events: readonly Keystroke[];
  readonly rows: readonly FinishedRow[];
  /** The room's recorded reactions, in playing order. Absent for a room with none. */
  readonly reactions?: readonly WireReaction[];
}

/** A sentence's typed value: an object with exactly one member, named for its type. Typed as
 * unknown members here because a newer server may send a type this build has never heard of,
 * and the pick is then unsaid whole (sentences.ts). */
export type WireValue = Readonly<Record<string, unknown>>;

export interface WireSentence {
  /** A message under `endgame.pick` in the copy catalog. */
  readonly key: string;
  readonly args: Readonly<Record<string, WireValue | unknown>>;
}

export interface WirePick {
  /** Information for drawing and accessibility. Never used to choose words. */
  readonly slot: string;
  readonly kind: string;
  /** Where the pick's row sits on the solve clock. */
  readonly atSeconds: number;
  /** Where its lead-in starts. */
  readonly playFromSeconds: number;
  /** The squares to light; the first is the one to look at. Empty for a vote. */
  readonly cells: readonly number[];
  readonly sentences: readonly WireSentence[];
  /** Picker version 3 (ENDGAME.md section 5.8), additive: present only on a beat, a one-line
   * moment that never stops or slows the play. Absent, a pick is a full moment, as every pick
   * was before. A tier this build does not know reads as full. */
  readonly tier?: "beat";
  /** The pick's one-line short form, when the server sent one it can read. Its sentences already
   * say it for a beat; it is kept for a surface with room for one line. */
  readonly short?: WireSentence;
}

/** A beat: told in one line at its own moment, for that line's reading time, never told live. */
export const isBeat = (pick: WirePick): boolean => pick.tier === "beat";

/** One route's answer. `forbidden` is the server's 403; `absent` is everything else that is not
 * a usable body: a 404, an older server, a failed fetch, a shape this build cannot read. */
export type RouteResult<T> =
  | { readonly status: "ok"; readonly data: T }
  | { readonly status: "forbidden" }
  | { readonly status: "absent" };

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isIndex = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 0;
const isSeconds = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x) && x >= 0;

function readClue(x: unknown): ClueRef | null {
  if (!isObject(x) || !isIndex(x["number"])) return null;
  const direction = x["direction"];
  if (direction !== "across" && direction !== "down") return null;
  return { number: x["number"], direction };
}

/** The keystrokes body, or null when it is not the contract's shape. Whole or nothing: a log
 * with one unreadable keystroke cannot be played in order. */
export function readKeystrokes(body: unknown): KeystrokesResponse | null {
  if (!isObject(body) || !isSeconds(body["durationSeconds"])) return null;
  if (!Array.isArray(body["events"]) || !Array.isArray(body["rows"]))
    return null;
  const events: Keystroke[] = [];
  let clock = 0;
  for (const raw of body["events"] as unknown[]) {
    if (!isObject(raw)) return null;
    const { cell, userId, value, atSeconds, correct, first } = raw;
    if (!isIndex(cell) || typeof userId !== "string") return null;
    if (value !== null && typeof value !== "string") return null;
    // The clock never steps back (ENDGAME.md section 4), and play relies on it.
    if (!isSeconds(atSeconds) || atSeconds < clock) return null;
    if (typeof correct !== "boolean" || typeof first !== "boolean") return null;
    clock = atSeconds;
    events.push({ cell, userId, value, atSeconds, correct, first });
  }
  const rows: FinishedRow[] = [];
  for (const raw of body["rows"] as unknown[]) {
    if (!isObject(raw) || !isIndex(raw["event"])) return null;
    if (raw["event"] >= events.length || !Array.isArray(raw["clues"]))
      return null;
    const clues: ClueRef[] = [];
    for (const c of raw["clues"] as unknown[]) {
      const clue = readClue(c);
      if (clue === null) return null;
      clues.push(clue);
    }
    rows.push({ event: raw["event"], clues });
  }
  const reactions = readReactions(body["reactions"], events.length);
  return {
    durationSeconds: body["durationSeconds"],
    events,
    rows,
    ...(reactions === null ? {} : { reactions }),
  };
}

/** The reactions, one by one: one this build cannot read is dropped and the rest stand, since a
 * reaction is decoration on the play and never costs it. Null when the body carries no list. */
function readReactions(x: unknown, count: number): WireReaction[] | null {
  if (!Array.isArray(x)) return null;
  const out: WireReaction[] = [];
  for (const raw of x as unknown[]) {
    if (!isObject(raw)) continue;
    const { afterEvent, atSeconds, userId, emoji, cell } = raw;
    const n = raw["count"];
    if (typeof afterEvent !== "number" || !Number.isInteger(afterEvent))
      continue;
    if (afterEvent < -1 || afterEvent >= count) continue;
    if (!isSeconds(atSeconds) || typeof userId !== "string") continue;
    if (typeof emoji !== "string" || emoji.length === 0 || !isIndex(cell))
      continue;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) continue;
    out.push({ afterEvent, atSeconds, userId, emoji, cell, count: n });
  }
  return out;
}

/** A pick's sentences, or none when any of them is not a sentence's shape. A pick is said whole
 * or not at all, so one unreadable sentence leaves the pick with nothing to say. */
function readSentences(sentences: unknown): WireSentence[] {
  if (!Array.isArray(sentences)) return [];
  const read: WireSentence[] = [];
  for (const s of sentences as unknown[]) {
    if (!isObject(s) || typeof s["key"] !== "string" || !isObject(s["args"]))
      return [];
    read.push({ key: s["key"], args: s["args"] });
  }
  return read;
}

function readPick(raw: unknown): WirePick | null {
  if (!isObject(raw)) return null;
  const { slot, kind, atSeconds, playFromSeconds, cells, sentences, tier } =
    raw;
  const [short] = readSentences([raw["short"]]);
  if (typeof slot !== "string" || typeof kind !== "string") return null;
  if (!isSeconds(atSeconds) || !isSeconds(playFromSeconds)) return null;
  if (!Array.isArray(cells) || !cells.every(isIndex)) return null;
  return {
    slot,
    kind,
    atSeconds,
    playFromSeconds,
    cells: cells as number[],
    sentences: readSentences(sentences),
    ...(tier === "beat" ? { tier } : {}),
    ...(short === undefined ? {} : { short }),
  };
}

/** The picks, in the order sent, or null when the body carries no list. A pick this build
 * cannot read is dropped and the rest stand: a pick is dropped whole, never a game's picks.
 * Sentences it cannot read do not drop a pick: it keeps its row, unsaid (sentences.ts
 * `playPicks`), since every pick the server sent has a row (vectors/endgame/log-rows.json). */
export function readPicks(body: unknown): WirePick[] | null {
  if (!isObject(body) || !Array.isArray(body["picks"])) return null;
  const picks: WirePick[] = [];
  for (const raw of body["picks"] as unknown[]) {
    const pick = readPick(raw);
    if (pick !== null) picks.push(pick);
  }
  return picks;
}

/** The picks route's body as this build reads it: the picks, and the room's titles (ENDGAME.md
 * section 5.9), none for a room stored before them, and what everyone was like (PERSONALITIES.md). */
export interface PicksBody {
  readonly picks: readonly WirePick[];
  readonly titles: readonly WireTitle[];
  readonly personalities: readonly WirePersonality[];
}

/** The picks, the titles and the personalities, or null when the body carries no picks list. A
 * title or a person this build cannot read is dropped alone and never costs a pick. */
export function readPicksBody(body: unknown): PicksBody | null {
  const picks = readPicks(body);
  return picks === null
    ? null
    : {
        picks,
        titles: readTitles(body),
        personalities: readPersonalities(body),
      };
}

export interface FetchOptions {
  /** Injected in tests. Defaults to the authenticated seam (one 401 refresh and retry, INV-11). */
  readonly fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly signal?: { readonly aborted: boolean };
}

/** How long to wait before each time a read is asked for again. */
const RETRY_WAITS_MS: readonly number[] = [700, 1400, 2800];

/** Whether asking again may be answered differently. A 404 may: a client can see `completed` over
 * the socket a beat before the session flushes `completed_at`, and both routes answer 404 until it
 * lands. So may a server error. */
const mayPass = (status: number): boolean => status === 404 || status >= 500;

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((done) => setTimeout(done, ms));

async function read<T>(
  url: string,
  bearer: Bearer,
  parse: (body: unknown) => T | null,
  options: FetchOptions,
): Promise<RouteResult<T>> {
  const send =
    options.fetch ??
    ((input: string, init?: RequestInit) => authedFetch(bearer, input, init));
  const sleep = options.sleep ?? defaultSleep;
  for (let attempt = 0; attempt <= RETRY_WAITS_MS.length; attempt += 1) {
    if (attempt > 0) await sleep(RETRY_WAITS_MS[attempt - 1]!);
    if (options.signal?.aborted === true) break;
    try {
      const res = await send(url);
      if (res.status === 403) return { status: "forbidden" };
      if (res.ok) {
        const data = parse(await res.json());
        return data === null ? { status: "absent" } : { status: "ok", data };
      }
      if (!mayPass(res.status)) return { status: "absent" };
    } catch {
      // Nobody answered, or only part of the answer came: ask again. When the tries run out no
      // notice is shown, as for every read that fails (ENDGAME.md section 3).
    }
  }
  return { status: "absent" };
}

const path = (apiBase: string, gameId: string, leaf: string): string =>
  `${apiBase}/games/${encodeURIComponent(gameId)}/${leaf}`;

export function fetchKeystrokes(
  apiBase: string,
  gameId: string,
  bearer: Bearer,
  options: FetchOptions = {},
): Promise<RouteResult<KeystrokesResponse>> {
  return read(
    path(apiBase, gameId, "keystrokes"),
    bearer,
    readKeystrokes,
    options,
  );
}

export function fetchPicks(
  apiBase: string,
  gameId: string,
  bearer: Bearer,
  options: FetchOptions = {},
): Promise<RouteResult<PicksBody>> {
  return read(path(apiBase, gameId, "picks"), bearer, readPicksBody, options);
}

/** Who was first right in each square, from the route the phones read too: all this page takes of it. */
function readOwners(body: unknown): Owners | null {
  if (!isObject(body) || !isObject(body["owners"])) return null;
  const owners = new Map<number, string>();
  for (const [cell, by] of Object.entries(body["owners"]))
    if (typeof by === "string") owners.set(Number(cell), by);
  return owners;
}

export function fetchOwners(
  apiBase: string,
  gameId: string,
  bearer: Bearer,
  options: FetchOptions = {},
): Promise<RouteResult<Owners>> {
  return read(path(apiBase, gameId, "analysis"), bearer, readOwners, options);
}

/** What the surface has to work with (ENDGAME.md section 3). */
export type EndgameData =
  | { readonly kind: "loading" }
  /** The play: the board, the log and the word detail. */
  | {
      readonly kind: "play";
      readonly keystrokes: KeystrokesResponse;
      readonly picks: readonly WirePick[];
      /** The room's titles, in playing order; absent or empty for a room with none. */
      readonly titles?: readonly WireTitle[];
      /** What everyone was like, by first square; absent or empty for a room with none. */
      readonly personalities?: readonly WirePersonality[];
    }
  /** The picks as a list on the finished board. No play and no word detail, because the
   * keystrokes are not this person's to see, or did not arrive. */
  | {
      readonly kind: "list";
      readonly picks: readonly WirePick[];
      readonly titles?: readonly WireTitle[];
      readonly personalities?: readonly WirePersonality[];
    }
  /** Neither route answered: the finished board at rest, no play control, no notice. */
  | { readonly kind: "rest" };

/**
 * The state the two answers add up to. It waits for both, so the bay never shows one form and
 * then another. The keystrokes decide whether there is a play; the picks only add rows to it,
 * so a play without picks still runs every word row, and nothing stands in for the missing
 * sentences.
 */
export function endgameData(
  keystrokes: RouteResult<KeystrokesResponse> | null,
  picks: RouteResult<PicksBody> | null,
): EndgameData {
  if (keystrokes === null || picks === null) return { kind: "loading" };
  if (keystrokes.status === "ok")
    return {
      kind: "play",
      keystrokes: keystrokes.data,
      picks: picks.status === "ok" ? picks.data.picks : [],
      titles: picks.status === "ok" ? picks.data.titles : [],
      personalities: picks.status === "ok" ? picks.data.personalities : [],
    };
  if (picks.status === "ok")
    return {
      kind: "list",
      picks: picks.data.picks,
      titles: picks.data.titles,
      personalities: picks.data.personalities,
    };
  return { kind: "rest" };
}
